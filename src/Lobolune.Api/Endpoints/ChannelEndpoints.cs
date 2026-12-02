using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Lobolune.Api.Auth;
using Lobolune.Api.Channels;
using Lobolune.Core.Domain;
using Lobolune.Infrastructure;
using Lobolune.Infrastructure.Channels.WhatsApp;
using Lobolune.Infrastructure.Persistence;
using Lobolune.Infrastructure.Tenancy;

namespace Lobolune.Api.Endpoints;

public static partial class ChannelEndpoints
{
    public const string WhatsAppWebhookPath = "/channels/whatsapp/webhook";

    /// <summary>Conexión de WhatsApp de cada empresa, desde su panel (administradores).</summary>
    public static RouteGroupBuilder MapChannelAdminEndpoints(this RouteGroupBuilder scoped)
    {
        scoped.MapGet("/channels/whatsapp", async (Guid tenantId, AppDbContext db, IOptions<PlatformOptions> platform, CancellationToken ct) =>
            ToDto(await db.ChannelConnections.AsNoTracking()
                .FirstOrDefaultAsync(c => c.TenantId == tenantId && c.Channel == ChannelNames.WhatsApp, ct), platform.Value))
            .RequireTenantAdmin();

        scoped.MapPut("/channels/whatsapp", async (
            Guid tenantId,
            SaveWhatsAppRequest request,
            AppDbContext db,
            IOptions<PlatformOptions> platform,
            CancellationToken ct) =>
        {
            var phoneNumberId = request.PhoneNumberId?.Trim() ?? "";
            if (!PhoneNumberIdFormat().IsMatch(phoneNumberId))
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["phoneNumberId"] = ["El identificador del número (Phone number ID) son solo dígitos. Está en Meta, en WhatsApp > Configuración de la API."],
                });
            }

            var taken = await db.ChannelConnections.AnyAsync(
                c => c.Channel == ChannelNames.WhatsApp && c.ExternalId == phoneNumberId && c.TenantId != tenantId, ct);
            if (taken)
            {
                return Results.Conflict(new { error = "Ese número de WhatsApp ya está conectado a otra empresa." });
            }

            var connection = await db.ChannelConnections.FirstOrDefaultAsync(
                c => c.TenantId == tenantId && c.Channel == ChannelNames.WhatsApp, ct);
            if (connection is null)
            {
                connection = new ChannelConnection
                {
                    TenantId = tenantId,
                    Channel = ChannelNames.WhatsApp,
                    ExternalId = phoneNumberId,
                    VerifyToken = ApiKeys.RandomToken(18),
                };
                db.ChannelConnections.Add(connection);
            }

            connection.ExternalId = phoneNumberId;
            connection.DisplayName = string.IsNullOrWhiteSpace(request.DisplayPhone) ? null : request.DisplayPhone.Trim();
            connection.IsActive = request.IsActive;
            if (!string.IsNullOrWhiteSpace(request.AccessToken))
            {
                connection.AccessToken = request.AccessToken.Trim();
            }

            if (!string.IsNullOrWhiteSpace(request.AppSecret))
            {
                connection.AppSecret = request.AppSecret.Trim();
            }

            await db.SaveChangesAsync(ct);
            return Results.Ok(ToDto(connection, platform.Value));
        }).RequireTenantAdmin();

        scoped.MapDelete("/channels/whatsapp", async (Guid tenantId, AppDbContext db, CancellationToken ct) =>
        {
            await db.ChannelConnections.Where(c => c.TenantId == tenantId && c.Channel == ChannelNames.WhatsApp).ExecuteDeleteAsync(ct);
            return Results.NoContent();
        }).RequireTenantAdmin();

        return scoped;
    }

    /// <summary>
    /// Webhook de la WhatsApp Cloud API. Una sola URL para todas las empresas: cada mensaje se enruta
    /// por el phone_number_id del número que lo recibió.
    /// </summary>
    public static IEndpointRouteBuilder MapWhatsAppWebhook(this IEndpointRouteBuilder app)
    {
        // Verificación de la URL al configurarla en Meta.
        app.MapGet(WhatsAppWebhookPath, async (HttpRequest request, AppDbContext db, IOptions<WhatsAppOptions> options, CancellationToken ct) =>
        {
            var mode = request.Query["hub.mode"].ToString();
            var token = request.Query["hub.verify_token"].ToString();
            var challenge = request.Query["hub.challenge"].ToString();

            var valid = mode == "subscribe" && token.Length > 0
                && (token == options.Value.VerifyToken
                    || await db.ChannelConnections.AnyAsync(c => c.Channel == ChannelNames.WhatsApp && c.VerifyToken == token, ct));

            return valid ? Results.Text(challenge, "text/plain") : Results.StatusCode(StatusCodes.Status403Forbidden);
        });

        app.MapPost(WhatsAppWebhookPath, async (
            HttpRequest request,
            AppDbContext db,
            InboundMessageQueue queue,
            IOptions<WhatsAppOptions> options,
            ILogger<InboundMessageQueue> logger,
            CancellationToken ct) =>
        {
            using var buffer = new MemoryStream();
            await request.Body.CopyToAsync(buffer, ct);
            var body = buffer.ToArray();
            var signature = request.Headers["X-Hub-Signature-256"].ToString();

            IReadOnlyList<WhatsAppInbound> inbound;
            try
            {
                inbound = WhatsAppWebhook.Parse(System.Text.Encoding.UTF8.GetString(body));
            }
            catch (Exception ex) when (ex is System.Text.Json.JsonException or KeyNotFoundException or InvalidOperationException)
            {
                logger.LogWarning("Webhook de WhatsApp con formato inesperado: {Error}", ex.Message);
                return Results.BadRequest();
            }

            if (inbound.Count == 0)
            {
                // Estados (entregado, leído, fallido) y otros eventos: por ahora solo se confirman.
                return Results.Ok();
            }

            var phoneIds = inbound.Select(m => m.PhoneNumberId).Distinct().ToList();
            var connections = await db.ChannelConnections.AsNoTracking()
                .Where(c => c.Channel == ChannelNames.WhatsApp && c.IsActive && phoneIds.Contains(c.ExternalId))
                .ToDictionaryAsync(c => c.ExternalId, ct);

            var platformSecret = options.Value.AppSecret;
            var signedByPlatform = !string.IsNullOrEmpty(platformSecret) && WhatsAppWebhook.IsSignatureValid(body, signature, platformSecret);
            var accepted = 0;

            foreach (var message in inbound)
            {
                if (!connections.TryGetValue(message.PhoneNumberId, out var connection))
                {
                    logger.LogWarning("Mensaje de WhatsApp para un número sin conectar ({PhoneNumberId}).", message.PhoneNumberId);
                    continue;
                }

                var signed = signedByPlatform
                    || (!string.IsNullOrEmpty(connection.AppSecret) && WhatsAppWebhook.IsSignatureValid(body, signature, connection.AppSecret));
                if (!signed)
                {
                    logger.LogWarning("Firma inválida en el webhook de WhatsApp para el tenant {Tenant}.", connection.TenantId);
                    continue;
                }

                await queue.EnqueueAsync(new InboundMessage(
                    connection.TenantId,
                    ChannelNames.WhatsApp,
                    message.From,
                    message.ContactName,
                    message.MessageId,
                    message.Text,
                    message.Type), ct);
                accepted++;
            }

            // Si nada venía firmado correctamente, se rechaza: Meta siempre firma.
            return accepted == 0 && !signedByPlatform && connections.Count > 0 ? Results.Unauthorized() : Results.Ok();
        });

        return app;
    }

    private static WhatsAppConnectionDto ToDto(ChannelConnection? c, PlatformOptions platform)
    {
        var webhookUrl = $"{platform.PublicBaseUrl.TrimEnd('/')}{WhatsAppWebhookPath}";
        return c is null
            ? new WhatsAppConnectionDto(false, null, null, false, false, false, webhookUrl, null)
            : new WhatsAppConnectionDto(
                true,
                c.ExternalId,
                c.DisplayName,
                !string.IsNullOrEmpty(c.AccessToken),
                !string.IsNullOrEmpty(c.AppSecret),
                c.IsActive,
                webhookUrl,
                c.VerifyToken);
    }

    [GeneratedRegex(@"^\d{5,30}$")]
    private static partial Regex PhoneNumberIdFormat();
}
