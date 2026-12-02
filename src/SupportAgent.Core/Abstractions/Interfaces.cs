using Microsoft.Extensions.AI;
using SupportAgent.Core.Domain;

namespace SupportAgent.Core.Abstractions;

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
}

/// <summary>Convierte las <see cref="ToolDefinition"/> del tenant en herramientas que el modelo puede llamar.</summary>
public interface IToolFactory
{
    IReadOnlyList<AITool> CreateTools(Tenant tenant, ToolInvocationContext context);
}

public interface IConversationStore
{
    Task<Conversation> CreateAsync(string channel, string? externalUserId, CancellationToken cancellationToken);

    Task<Conversation?> GetAsync(Guid conversationId, CancellationToken cancellationToken);

    /// <summary>Últimos <paramref name="limit"/> mensajes en orden cronológico.</summary>
    Task<IReadOnlyList<ConversationMessage>> GetRecentMessagesAsync(Guid conversationId, int limit, CancellationToken cancellationToken);

    Task AddMessageAsync(Conversation conversation, string role, string content, CancellationToken cancellationToken);

    Task SetStatusAsync(Conversation conversation, ConversationStatus status, CancellationToken cancellationToken);
}

public interface IEscalationNotifier
{
    Task NotifyAsync(Tenant tenant, Conversation conversation, string reason, string lastUserMessage, CancellationToken cancellationToken);
}

public sealed record KnowledgeSnippet(Guid DocumentId, string Title, string Content, double Distance);

/// <summary>Datos de la petición que las tools necesitan (ej: token del usuario final).</summary>
public sealed record ToolInvocationContext(string? EndUserToken);

public sealed record AgentReply(string Reply, bool Escalated, IReadOnlyList<string> Sources);

public sealed class ConversationNotFoundException(Guid conversationId)
    : Exception($"La conversación {conversationId} no existe.");
