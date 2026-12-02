using SupportAgent.Core.Domain;

namespace SupportAgent.Api.Endpoints;

// --- API pública (/v1) ---

public sealed record WidgetConfigResponse(string Title, string AssistantName, string WelcomeMessage, string PrimaryColor);

public sealed record CreateConversationRequest(string? ExternalUserId, string? Channel);

public sealed record CreateConversationResponse(Guid ConversationId, string WelcomeMessage);

public sealed record SendMessageRequest(string Message);

public sealed record SendMessageResponse(string Reply, bool Escalated, IReadOnlyList<string> Sources);

public sealed record MessageDto(string Role, string Content, DateTimeOffset CreatedAt);

// --- Administración (/admin) ---

public sealed record CreateTenantRequest(string Slug, string Name, TenantConfig? Config, string? ToolsSecret);

/// <summary>La clave secreta solo se muestra una vez, al crearla o rotarla.</summary>
public sealed record TenantKeysResponse(Guid TenantId, string PublicKey, string SecretKey);

public sealed record TenantResponse(
    Guid Id,
    string Slug,
    string Name,
    string PublicKey,
    bool IsActive,
    bool HasToolsSecret,
    TenantConfig Config,
    DateTimeOffset CreatedAt);

public sealed record UpdateToolsSecretRequest(string? ToolsSecret);

public sealed record IngestKnowledgeRequest(string Title, string Content, string? Source);

public sealed record ConversationSummary(
    Guid Id,
    string Channel,
    string? ExternalUserId,
    ConversationStatus Status,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt);
