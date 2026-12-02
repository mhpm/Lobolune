using System.Threading.Channels;
using Microsoft.EntityFrameworkCore;
using Lobolune.Core.Abstractions;
using Lobolune.Core.Agent;
using Lobolune.Core.Domain;
using Lobolune.Infrastructure.Persistence;

namespace Lobolune.Api.Channels;

/// <summary>Mensaje recibido por un canal push (WhatsApp...), listo para que lo procese el agente.</summary>
public sealed record InboundMessage(
    Guid TenantId,
    string Channel,
    string ExternalUserId,
    string? ContactName,
    string ExternalMessageId,
    string? Text,
    string Type);

/// <summary>
/// Cola en memoria repartida en particiones por cliente: los mensajes de una misma persona se procesan
/// en orden, y los de personas distintas en paralelo. El webhook responde 200 al momento, como pide Meta.
/// </summary>
public sealed class InboundMessageQueue
{
    public const int Partitions = 8;

    private readonly Channel<InboundMessage>[] _partitions =
        Enumerable.Range(0, Partitions).Select(_ => Channel.CreateUnbounded<InboundMessage>()).ToArray();

    public ValueTask EnqueueAsync(InboundMessage message, CancellationToken ct)
    {
        var index = (int)((uint)HashCode.Combine(message.TenantId, message.ExternalUserId) % Partitions);
        return _partitions[index].Writer.WriteAsync(message, ct);
    }

    internal ChannelReader<InboundMessage> Reader(int partition) => _partitions[partition].Reader;
}

public sealed class InboundMessageWorker(InboundMessageQueue queue, IServiceScopeFactory scopes, ILogger<InboundMessageWorker> logger)
    : BackgroundService
{
    private const string UnsupportedReply =
        "Por ahora solo puedo leer mensajes de texto. ¿Me lo escribes, por favor?";

    protected override Task ExecuteAsync(CancellationToken stoppingToken) =>
        Task.WhenAll(Enumerable.Range(0, InboundMessageQueue.Partitions).Select(p => RunAsync(p, stoppingToken)));

    private async Task RunAsync(int partition, CancellationToken stoppingToken)
    {
        await foreach (var message in queue.Reader(partition).ReadAllAsync(stoppingToken))
        {
            try
            {
                await ProcessAsync(message, stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogError(ex, "No se pudo procesar el mensaje {MessageId} de {Channel}", message.ExternalMessageId, message.Channel);
            }
        }
    }

    private async Task ProcessAsync(InboundMessage message, CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var services = scope.ServiceProvider;
        var db = services.GetRequiredService<AppDbContext>();

        var tenant = await db.Tenants.AsNoTracking().FirstOrDefaultAsync(t => t.Id == message.TenantId && t.IsActive, ct);
        if (tenant is null)
        {
            logger.LogInformation("Mensaje de {Channel} para una empresa inactiva o inexistente; se ignora.", message.Channel);
            return;
        }

        services.GetRequiredService<ITenantContext>().Set(tenant);
        var store = services.GetRequiredService<IConversationStore>();
        var dispatcher = services.GetRequiredService<IChannelDispatcher>();

        // Meta reintenta los webhooks: el mismo mensaje puede llegar más de una vez.
        if (await store.ExternalMessageExistsAsync(message.ExternalMessageId, ct))
        {
            return;
        }

        // Se continúa la conversación más reciente de esa persona, salvo que esté cerrada.
        var conversation = await store.FindLatestAsync(message.Channel, message.ExternalUserId, ct);
        if (conversation is null || conversation.Status == ConversationStatus.Closed)
        {
            conversation = await store.CreateAsync(message.Channel, message.ExternalUserId, ct, message.ContactName);
        }
        else if (message.ContactName is not null && conversation.ContactName != message.ContactName)
        {
            conversation.ContactName = message.ContactName;
        }

        if (string.IsNullOrWhiteSpace(message.Text))
        {
            await store.AddMessageAsync(conversation, MessageRoles.User, $"[{DescribeType(message.Type)}]", ct, externalMessageId: message.ExternalMessageId);
            if (conversation.Status != ConversationStatus.Escalated)
            {
                var stored = await store.AddMessageAsync(conversation, MessageRoles.Assistant, UnsupportedReply, ct);
                await DeliverAsync(store, dispatcher, conversation, stored, UnsupportedReply, ct);
            }

            return;
        }

        var reply = await services.GetRequiredService<AgentService>().HandleMessageAsync(
            conversation.Id,
            message.Text,
            endUserToken: null,
            ct,
            externalMessageId: message.ExternalMessageId);

        // Si ya la atiende una persona, el cliente no recibe el aviso de espera en cada mensaje.
        if (reply.WaitingForHuman)
        {
            return;
        }

        var assistantMessage = (await store.GetRecentMessagesAsync(conversation.Id, 1, ct)).LastOrDefault();
        var delivery = await dispatcher.DeliverAsync(conversation, reply.Reply, ct);
        if (delivery is not null && assistantMessage is { Role: MessageRoles.Assistant })
        {
            await AttachDeliveryAsync(db, assistantMessage.Id, delivery, ct);
        }
    }

    private static async Task DeliverAsync(
        IConversationStore store,
        IChannelDispatcher dispatcher,
        Conversation conversation,
        ConversationMessage stored,
        string text,
        CancellationToken ct)
    {
        var delivery = await dispatcher.DeliverAsync(conversation, text, ct);
        if (delivery is not null)
        {
            await store.SetDeliveryAsync(stored, delivery, ct);
        }
    }

    private static Task AttachDeliveryAsync(AppDbContext db, Guid messageId, ChannelDelivery delivery, CancellationToken ct) =>
        db.Messages.Where(m => m.Id == messageId).ExecuteUpdateAsync(s => s
            .SetProperty(m => m.ExternalMessageId, delivery.ExternalMessageId)
            .SetProperty(m => m.DeliveryError, delivery.Sent ? null : delivery.Error), ct);

    private static string DescribeType(string type) => type switch
    {
        "image" => "Imagen",
        "audio" => "Audio o nota de voz",
        "video" => "Video",
        "document" => "Documento",
        "sticker" => "Sticker",
        "location" => "Ubicación",
        "contacts" => "Contacto",
        _ => $"Mensaje de tipo {type}",
    };
}
