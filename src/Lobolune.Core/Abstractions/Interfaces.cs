using Microsoft.Extensions.AI;
using Lobolune.Core.Domain;

namespace Lobolune.Core.Abstractions;

/// <summary>El tenant de la petición actual. Lo fija el middleware según la API key.</summary>
public interface ITenantContext
{
    Tenant? Tenant { get; }

    /// <summary>El tenant actual; lanza si no hay uno resuelto.</summary>
    Tenant RequiredTenant { get; }

    void Set(Tenant tenant);
}

/// <summary>Entrega el <see cref="IChatClient"/> (con invocación de tools) según la config de LLM del tenant.</summary>
public interface IChatClientProvider
{
    IChatClient GetChatClient(LlmSettings settings);
}

public interface IKnowledgeBase
{
    Task<IReadOnlyList<KnowledgeSnippet>> SearchAsync(string query, int top, CancellationToken cancellationToken);

    Task<KnowledgeDocument> IngestAsync(string title, string content, string? source, CancellationToken cancellationToken);

    /// <summary>Reemplaza el texto de un fragmento y recalcula su embedding. false si no existe.</summary>
    Task<bool> UpdateChunkAsync(Guid documentId, int index, string content, CancellationToken cancellationToken);
}

/// <summary>Convierte las <see cref="ToolDefinition"/> del tenant en herramientas que el modelo puede llamar.</summary>
public interface IToolFactory
{
    IReadOnlyList<AITool> CreateTools(Tenant tenant, ToolInvocationContext context);
}

public interface IConversationStore
{
    Task<Conversation> CreateAsync(string channel, string? externalUserId, CancellationToken cancellationToken, string? contactName = null);

    Task<Conversation?> GetAsync(Guid conversationId, CancellationToken cancellationToken);

    /// <summary>La conversación más reciente de ese usuario en ese canal (cualquier estado), si existe.</summary>
    Task<Conversation?> FindLatestAsync(string channel, string externalUserId, CancellationToken cancellationToken);

    /// <summary>Últimos <paramref name="limit"/> mensajes en orden cronológico.</summary>
    Task<IReadOnlyList<ConversationMessage>> GetRecentMessagesAsync(Guid conversationId, int limit, CancellationToken cancellationToken);

    Task<ConversationMessage> AddMessageAsync(
        Conversation conversation,
        string role,
        string content,
        CancellationToken cancellationToken,
        string? authorName = null,
        string? externalMessageId = null);

    Task<bool> ExternalMessageExistsAsync(string externalMessageId, CancellationToken cancellationToken);

    Task SetDeliveryAsync(ConversationMessage message, ChannelDelivery delivery, CancellationToken cancellationToken);

    Task SetStatusAsync(Conversation conversation, ConversationStatus status, CancellationToken cancellationToken);
}

public interface IEscalationNotifier
{
    Task NotifyAsync(Tenant tenant, Conversation conversation, string reason, string lastUserMessage, CancellationToken cancellationToken);
}

/// <summary>Envía mensajes salientes por un canal "push" (WhatsApp...). Uno por canal.</summary>
public interface IChannelSender
{
    string Channel { get; }

    Task<ChannelDelivery> SendAsync(Conversation conversation, string text, CancellationToken cancellationToken);
}

/// <summary>
/// Entrega un mensaje saliente en el canal de la conversación. En los canales "pull" (widget, API)
/// no hace nada: el cliente lee el historial. Devuelve null en ese caso.
/// </summary>
public interface IChannelDispatcher
{
    Task<ChannelDelivery?> DeliverAsync(Conversation conversation, string text, CancellationToken cancellationToken);
}

public sealed record ChannelDelivery(bool Sent, string? ExternalMessageId = null, string? Error = null);

public interface IEmailSender
{
    Task SendAsync(EmailMessage message, CancellationToken cancellationToken);
}

public sealed record EmailMessage(string To, string Subject, string Text, string? Html = null);

public sealed record KnowledgeSnippet(Guid DocumentId, string Title, string Content, double Distance);

/// <summary>Datos de la petición que las tools necesitan (ej: token del usuario final).</summary>
public sealed record ToolInvocationContext(string? EndUserToken);

/// <param name="WaitingForHuman">
/// La conversación ya estaba con una persona: el agente no respondió y <paramref name="Reply"/> es solo
/// el aviso de espera. Los canales push (WhatsApp) no lo reenvían en cada mensaje.
/// </param>
public sealed record AgentReply(string Reply, bool Escalated, IReadOnlyList<string> Sources, bool WaitingForHuman = false);

public sealed class ConversationNotFoundException(Guid conversationId)
    : Exception($"La conversación {conversationId} no existe.");
