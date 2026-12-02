using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Lobolune.Core.Abstractions;
using Lobolune.Core.Domain;
using Lobolune.Infrastructure.Persistence;

namespace Lobolune.Infrastructure.Channels.WhatsApp;

/// <summary>Envía mensajes de texto con la WhatsApp Cloud API, usando la conexión de la empresa.</summary>
public sealed class WhatsAppSender(
    AppDbContext db,
    IHttpClientFactory httpClientFactory,
    IOptions<WhatsAppOptions> options,
    ILogger<WhatsAppSender> logger) : IChannelSender
{
    public const string ClientName = "whatsapp";

    /// <summary>WhatsApp acepta hasta 4096 caracteres por mensaje de texto.</summary>
    private const int MaxChunk = 4000;

    public string Channel => ChannelNames.WhatsApp;

    public async Task<ChannelDelivery> SendAsync(Conversation conversation, string text, CancellationToken cancellationToken)
    {
        var connection = await db.ChannelConnections.AsNoTracking().FirstOrDefaultAsync(
            c => c.TenantId == conversation.TenantId && c.Channel == ChannelNames.WhatsApp,
            cancellationToken);

        if (connection is null || !connection.IsActive || string.IsNullOrEmpty(connection.AccessToken))
        {
            return new ChannelDelivery(false, Error: "WhatsApp no está conectado o le falta el token de acceso.");
        }

        if (string.IsNullOrEmpty(conversation.ExternalUserId))
        {
            return new ChannelDelivery(false, Error: "La conversación no tiene el número del cliente.");
        }

        string? lastId = null;
        foreach (var chunk in Split(text))
        {
            var result = await SendTextAsync(connection, conversation.ExternalUserId, chunk, cancellationToken);
            if (!result.Sent)
            {
                return result;
            }

            lastId = result.ExternalMessageId;
        }

        return new ChannelDelivery(true, lastId);
    }

    private async Task<ChannelDelivery> SendTextAsync(ChannelConnection connection, string to, string text, CancellationToken ct)
    {
        var url = $"{options.Value.GraphBaseUrl.TrimEnd('/')}/{Uri.EscapeDataString(connection.ExternalId)}/messages";
        using var request = new HttpRequestMessage(HttpMethod.Post, url)
        {
            Content = JsonContent.Create(new
            {
                messaging_product = "whatsapp",
                recipient_type = "individual",
                to,
                type = "text",
                text = new { preview_url = false, body = text },
            }),
        };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", connection.AccessToken);

        try
        {
            using var response = await httpClientFactory.CreateClient(ClientName).SendAsync(request, ct);
            using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync(ct));

            if (response.IsSuccessStatusCode
                && body.RootElement.TryGetProperty("messages", out var messages)
                && messages.GetArrayLength() > 0)
            {
                return new ChannelDelivery(true, messages[0].GetProperty("id").GetString());
            }

            var error = body.RootElement.TryGetProperty("error", out var e) ? e : default;
            var code = error.ValueKind == JsonValueKind.Object && error.TryGetProperty("code", out var c) ? c.GetInt32() : 0;
            var detail = error.ValueKind == JsonValueKind.Object && error.TryGetProperty("message", out var m) ? m.GetString() : null;
            logger.LogWarning("WhatsApp rechazó el mensaje para el tenant {Tenant}: HTTP {Status} código {Code} {Detail}",
                connection.TenantId, (int)response.StatusCode, code, detail);

            return new ChannelDelivery(false, Error: Describe(code, detail));
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogError(ex, "Falló el envío por WhatsApp para el tenant {Tenant}", connection.TenantId);
            return new ChannelDelivery(false, Error: "No se pudo conectar con WhatsApp.");
        }
    }

    private static string Describe(int code, string? detail) => code switch
    {
        // Fuera de la ventana de 24 horas desde el último mensaje del cliente: solo se permiten plantillas.
        131047 => "Pasaron más de 24 horas desde el último mensaje del cliente. WhatsApp solo permite responder con una plantilla aprobada.",
        190 => "El token de acceso de WhatsApp venció o no es válido. Actualízalo en Integración.",
        131026 => "El número no puede recibir mensajes de WhatsApp.",
        _ => $"WhatsApp no aceptó el mensaje{(detail is null ? "." : $": {detail}")}",
    };

    private static IEnumerable<string> Split(string text)
    {
        for (var start = 0; start < text.Length; start += MaxChunk)
        {
            yield return text.Substring(start, Math.Min(MaxChunk, text.Length - start));
        }
    }
}
