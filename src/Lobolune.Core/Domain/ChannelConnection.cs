namespace Lobolune.Core.Domain;

/// <summary>Nombres de canal usados en <see cref="Conversation.Channel"/>.</summary>
public static class ChannelNames
{
    /// <summary>Widget del sitio: el cliente consulta los mensajes nuevos (pull).</summary>
    public const string Web = "web";

    /// <summary>Integración propia por API con la clave secreta (pull).</summary>
    public const string Api = "api";

    /// <summary>Chat de prueba del panel.</summary>
    public const string Test = "prueba";

    /// <summary>WhatsApp Business (Cloud API de Meta): Lobolune envía cada respuesta (push).</summary>
    public const string WhatsApp = "whatsapp";
}

/// <summary>
/// Conexión de una empresa con un canal de mensajería externo (WhatsApp hoy; Messenger,
/// Instagram o Telegram después). Los mensajes entrantes se enrutan a la empresa por
/// <see cref="ExternalId"/> (en WhatsApp, el phone_number_id del número de la empresa).
/// </summary>
public sealed class ChannelConnection
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid TenantId { get; set; }

    /// <summary>Ver <see cref="ChannelNames"/>.</summary>
    public required string Channel { get; set; }

    /// <summary>Id de la cuenta o número en el proveedor. Único por canal.</summary>
    public required string ExternalId { get; set; }

    /// <summary>Para mostrar en el panel, ej. el número de teléfono.</summary>
    public string? DisplayName { get; set; }

    /// <summary>Token para enviar mensajes. Secreto: nunca sale de la API.</summary>
    public string? AccessToken { get; set; }

    /// <summary>Secreto de la app del proveedor, para validar la firma de los webhooks.</summary>
    public string? AppSecret { get; set; }

    /// <summary>Token que el proveedor envía al verificar la URL del webhook.</summary>
    public required string VerifyToken { get; set; }

    public bool IsActive { get; set; } = true;

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}
