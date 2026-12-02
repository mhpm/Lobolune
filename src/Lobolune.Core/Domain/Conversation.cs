namespace Lobolune.Core.Domain;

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

    /// <summary>Id del usuario en el sistema del cliente o en el canal (en WhatsApp, su número).</summary>
    public string? ExternalUserId { get; set; }

    /// <summary>Nombre que muestra el canal (ej. el perfil de WhatsApp), si lo hay.</summary>
    public string? ContactName { get; set; }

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

    /// <summary>Nombre de la persona del equipo que escribió un mensaje <see cref="MessageRoles.Human"/>.</summary>
    public string? AuthorName { get; set; }

    /// <summary>Id del mensaje en el canal (ej. wamid de WhatsApp). Evita procesar dos veces un reenvío.</summary>
    public string? ExternalMessageId { get; set; }

    /// <summary>Si el canal no aceptó el mensaje saliente, el motivo.</summary>
    public string? DeliveryError { get; set; }

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public static class MessageRoles
{
    public const string User = "user";
    public const string Assistant = "assistant";

    /// <summary>Respuesta escrita por una persona del equipo en una conversación escalada.</summary>
    public const string Human = "human";
}
