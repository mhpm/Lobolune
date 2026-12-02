using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Lobolune.Core.Abstractions;
using Lobolune.Core.Domain;
using Lobolune.Infrastructure.Persistence;

namespace Lobolune.Infrastructure.Escalation;

/// <summary>
/// Avisa al equipo de la empresa que una conversación necesita a una persona:
/// por correo a sus miembros con el aviso activado, y por su webhook si lo configuró.
/// Lobolune no atiende estas conversaciones: cada empresa atiende las suyas.
/// </summary>
public sealed class EscalationNotifier(
    AppDbContext db,
    IEmailSender email,
    WebhookEscalationNotifier webhook,
    IOptions<PlatformOptions> platform,
    ILogger<EscalationNotifier> logger) : IEscalationNotifier
{
    public async Task NotifyAsync(Tenant tenant, Conversation conversation, string reason, string lastUserMessage, CancellationToken cancellationToken)
    {
        await webhook.NotifyAsync(tenant, conversation, reason, lastUserMessage, cancellationToken);

        try
        {
            var recipients = await db.TenantMembers.AsNoTracking()
                .Where(m => m.TenantId == tenant.Id && m.NotifyOnEscalation)
                .Select(m => m.User!.Email)
                .ToListAsync(cancellationToken);

            if (recipients.Count == 0)
            {
                logger.LogWarning("Tenant {Tenant}: conversación escalada y nadie del equipo tiene activado el aviso por correo.", tenant.Slug);
                return;
            }

            var link = platform.Value.PanelUrl($"t/{tenant.Id}/conversaciones/{conversation.Id}");
            var who = conversation.ContactName ?? conversation.ExternalUserId ?? "Un cliente";
            var channel = conversation.Channel == ChannelNames.WhatsApp ? "WhatsApp" : "el chat";
            var subject = $"{tenant.Name}: {who} necesita a una persona";
            var text =
                $"""
                {who} escribió por {channel} y el asistente pasó la conversación al equipo.

                Motivo: {reason}
                Último mensaje: "{Truncate(lastUserMessage, 300)}"

                Responder: {link}

                Recibes este aviso porque eres parte del equipo de {tenant.Name} en Lobolune.
                """;

            foreach (var to in recipients)
            {
                await email.SendAsync(new EmailMessage(to, subject, text), cancellationToken);
            }
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // Que falle el aviso no debe romper la respuesta al cliente.
            logger.LogError(ex, "Tenant {Tenant}: no se pudo encolar el aviso por correo", tenant.Slug);
        }
    }

    private static string Truncate(string value, int max) => value.Length <= max ? value : value[..max] + "…";
}
