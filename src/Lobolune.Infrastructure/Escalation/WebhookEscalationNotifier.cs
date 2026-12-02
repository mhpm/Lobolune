using System.Net.Http.Json;
using Microsoft.Extensions.Logging;
using Lobolune.Core.Abstractions;
using Lobolune.Core.Domain;

namespace Lobolune.Infrastructure.Escalation;

/// <summary>
/// Avisa que una conversación pasó a un humano: siempre lo registra en el log y, si el
/// tenant configuró <see cref="EscalationSettings.WebhookUrl"/>, envía un POST JSON.
/// Desde el webhook el cliente puede crear un ticket, avisar por Slack, mandar email, etc.
/// </summary>
public sealed class WebhookEscalationNotifier(
    IHttpClientFactory httpClientFactory,
    ILogger<WebhookEscalationNotifier> logger)
{
    public const string ClientName = "escalation";

    public async Task NotifyAsync(
        Tenant tenant,
        Conversation conversation,
        string reason,
        string lastUserMessage,
        CancellationToken cancellationToken)
    {
        logger.LogInformation(
            "Tenant {Tenant}: conversación {Conversation} escalada a humano. Motivo: {Reason}",
            tenant.Slug,
            conversation.Id,
            reason);

        var webhook = tenant.Config.Escalation.WebhookUrl;
        if (string.IsNullOrWhiteSpace(webhook))
        {
            return;
        }

        try
        {
            var payload = new
            {
                @event = "conversation.escalated",
                tenant = tenant.Slug,
                conversationId = conversation.Id,
                externalUserId = conversation.ExternalUserId,
                contactName = conversation.ContactName,
                channel = conversation.Channel,
                reason,
                lastUserMessage,
                occurredAt = DateTimeOffset.UtcNow,
            };

            using var response = await httpClientFactory.CreateClient(ClientName)
                .PostAsJsonAsync(webhook, payload, cancellationToken);

            if (!response.IsSuccessStatusCode)
            {
                logger.LogWarning("Tenant {Tenant}: el webhook de escalamiento respondió HTTP {Status}", tenant.Slug, (int)response.StatusCode);
            }
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // Que falle el aviso no debe romper la respuesta al usuario.
            logger.LogError(ex, "Tenant {Tenant}: falló el webhook de escalamiento", tenant.Slug);
        }
    }
}
