namespace SupportAgent.Core.Domain;

public enum ConversationStatus
{
    Open,
    Escalated,
    Closed,
}

public sealed class Conversation
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid TenantId { get; set; }

    /// <summary>web, whatsapp, email, api...</summary>
    public string Channel { get; set; } = "web";

    /// <summary>Id del usuario en el sistema del cliente, si lo hay.</summary>
    public string? ExternalUserId { get; set; }

    public ConversationStatus Status { get; set; } = ConversationStatus.Open;

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;

    public List<ConversationMessage> Messages { get; set; } = [];
}

public sealed class ConversationMessage
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid TenantId { get; set; }

    public Guid ConversationId { get; set; }

    /// <summary>Ver <see cref="MessageRoles"/>.</summary>
    public required string Role { get; set; }

    public required string Content { get; set; }

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public static class MessageRoles
{
    public const string User = "user";
    public const string Assistant = "assistant";
}
