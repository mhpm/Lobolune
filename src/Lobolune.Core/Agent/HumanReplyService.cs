using Lobolune.Core.Abstractions;
using Lobolune.Core.Domain;

namespace Lobolune.Core.Agent;

/// <summary>
/// Una persona del equipo de la empresa responde en una conversación. Se usa desde el panel
/// y desde la API con la clave secreta. Guarda el mensaje y lo entrega en el canal de la
/// conversación: en el widget aparece en su siguiente consulta; en WhatsApp se envía al momento.
/// </summary>
public sealed class HumanReplyService(IConversationStore conversations, IChannelDispatcher dispatcher)
{
    public const int MaxLength = 4000;

    public async Task<HumanReplyResult> ReplyAsync(Guid conversationId, string message, string? authorName, CancellationToken cancellationToken)
    {
        var conversation = await conversations.GetAsync(conversationId, cancellationToken)
            ?? throw new ConversationNotFoundException(conversationId);

        // Responder toma la conversación: el asistente deja de contestar hasta que la devuelvan.
        if (conversation.Status != ConversationStatus.Escalated)
        {
            await conversations.SetStatusAsync(conversation, ConversationStatus.Escalated, cancellationToken);
        }

        var stored = await conversations.AddMessageAsync(
            conversation,
            MessageRoles.Human,
            message,
            cancellationToken,
            authorName: string.IsNullOrWhiteSpace(authorName) ? null : authorName.Trim());

        var delivery = await dispatcher.DeliverAsync(conversation, message, cancellationToken);
        if (delivery is not null)
        {
            await conversations.SetDeliveryAsync(stored, delivery, cancellationToken);
        }

        return new HumanReplyResult(Delivered: delivery?.Sent ?? true, delivery?.Error);
    }
}

/// <param name="Delivered">false si el canal rechazó el mensaje (ej. WhatsApp fuera de la ventana de 24 horas).</param>
public sealed record HumanReplyResult(bool Delivered, string? DeliveryError);
