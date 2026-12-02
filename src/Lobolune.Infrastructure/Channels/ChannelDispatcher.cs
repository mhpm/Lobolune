using Lobolune.Core.Abstractions;
using Lobolune.Core.Domain;

namespace Lobolune.Infrastructure.Channels;

/// <summary>
/// Elige el <see cref="IChannelSender"/> del canal de la conversación. Agregar un canal nuevo
/// (Messenger, Instagram, Telegram...) es registrar otro sender; el agente no cambia.
/// </summary>
public sealed class ChannelDispatcher(IEnumerable<IChannelSender> senders) : IChannelDispatcher
{
    private readonly Dictionary<string, IChannelSender> _senders =
        senders.ToDictionary(s => s.Channel, StringComparer.OrdinalIgnoreCase);

    public Task<ChannelDelivery?> DeliverAsync(Conversation conversation, string text, CancellationToken cancellationToken) =>
        _senders.TryGetValue(conversation.Channel, out var sender)
            ? sender.SendAsync(conversation, text, cancellationToken)!
            : Task.FromResult<ChannelDelivery?>(null);
}
