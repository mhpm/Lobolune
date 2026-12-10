using Lobolune.Core.Domain;

namespace Lobolune.Api.Endpoints;

// --- API pública (/v1) ---

public sealed record WidgetConfigResponse(string Title, string AssistantName, string WelcomeMessage, string PrimaryColor);

public sealed record CreateConversationRequest(string? ExternalUserId, string? Channel);

public sealed record CreateConversationResponse(Guid ConversationId, string WelcomeMessage);

public sealed record SendMessageRequest(string Message);

public sealed record SendMessageResponse(string Reply, bool Escalated, IReadOnlyList<string> Sources);

public sealed record MessageDto(string Role, string Content, DateTimeOffset CreatedAt, string? AuthorName = null);

/// <summary>Respuesta de una persona del equipo enviada desde el sistema de la empresa (clave secreta).</summary>
public sealed record ApiHumanReplyRequest(string Message, string? AuthorName);

// --- Administración (/admin) ---

public sealed record CreateTenantRequest(
    string Slug,
    string Name,
    TenantConfig? Config,
    string? ToolsSecret,
    string? AdminEmail = null,
    string? AdminName = null);

/// <summary>La clave secreta solo se muestra una vez, al crearla o rotarla.</summary>
public sealed record TenantKeysResponse(Guid TenantId, string PublicKey, string SecretKey)
{
    /// <summary>Correo del administrador invitado al crear la empresa, si se indicó.</summary>
    public string? InvitedEmail { get; init; }

    /// <summary>Enlace de la invitación; solo en Development, donde no se envían correos.</summary>
    public string? DevInviteLink { get; init; }
}

public sealed record TenantResponse(
    Guid Id,
    string Slug,
    string Name,
    string PublicKey,
    bool IsActive,
    bool HasToolsSecret,
    TenantConfig Config,
    DateTimeOffset CreatedAt,
    int DocumentCount = 0,
    int EscalatedCount = 0,
    TenantRole Role = TenantRole.Agent,
    IReadOnlyList<string>? Channels = null,
    int MemberCount = 0);

public sealed record UpdateTenantRequest(string Name, bool IsActive);

public sealed record UpdateToolsSecretRequest(string? ToolsSecret);

public sealed record IngestKnowledgeRequest(string Title, string Content, string? Source);

public sealed record KnowledgeChunkDto(int Index, string Content);

public sealed record UpdateChunkRequest(string? Content);

public sealed record KnowledgeDocumentDetail(KnowledgeDocument Document, IReadOnlyList<KnowledgeChunkDto> Chunks);

public sealed record ConversationSummary(
    Guid Id,
    string Channel,
    string? ExternalUserId,
    string? ContactName,
    ConversationStatus Status,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    int MessageCount,
    string? LastMessage);

public sealed record UpdateConversationStatusRequest(ConversationStatus Status);

public sealed record HumanReplyRequest(string Message);

public sealed record PlaygroundRequest(Guid? ConversationId, string Message, string? EndUserToken);

public sealed record PlaygroundResponse(Guid ConversationId, string Reply, bool Escalated, IReadOnlyList<string> Sources);

public sealed record AdminMessageDto(string Role, string Content, DateTimeOffset CreatedAt, string? AuthorName, string? DeliveryError);

// --- Acceso al panel (/auth) ---

public sealed record LoginLinkRequest(string Email);

/// <param name="DevLink">Solo en Development: el enlace, para probar sin servidor de correo.</param>
public sealed record LoginLinkResponse(string Message, string? DevLink = null);

public sealed record VerifyLoginRequest(string Token);

public sealed record PasswordResetRequest(string Email);

public sealed record PasswordResetConfirmRequest(string Token, string Password);

public sealed record PasswordLoginRequest(string Email, string Password);

/// <param name="CurrentPassword">Obligatoria si la cuenta ya tiene contraseña.</param>
public sealed record ChangePasswordRequest(string? CurrentPassword, string Password);

/// <param name="Purpose">Login o Invite: el panel pide crear contraseña tras una invitación.</param>
public sealed record VerifyLoginResponse(LoginTokenPurpose Purpose);

public sealed record MeResponse(MeUser? User, bool IsPlatformAdmin, IReadOnlyList<MeMembership> Memberships);

/// <param name="HasPassword">Para que "Mi cuenta" ofrezca crear o cambiar la contraseña.</param>
public sealed record MeUser(Guid Id, string Email, string Name, bool HasPassword, IReadOnlyList<MeExternalLogin> ExternalLogins);

/// <param name="Email">El correo que dio el proveedor al vincular (informativo).</param>
public sealed record MeExternalLogin(string Provider, string? Email);

/// <summary>Proveedores configurados: el panel muestra solo esos botones.</summary>
public sealed record AuthProvidersResponse(bool Google, bool Microsoft);

public sealed record MeMembership(Guid TenantId, string TenantName, TenantRole Role, bool NotifyOnEscalation);

// --- Equipo de cada empresa ---

public sealed record MemberDto(
    Guid UserId,
    string Email,
    string Name,
    TenantRole Role,
    bool NotifyOnEscalation,
    DateTimeOffset? LastLoginAt,
    bool IsYou);

public sealed record InviteMemberRequest(string Email, string? Name, TenantRole Role);

public sealed record UpdateMemberRequest(TenantRole? Role, bool? NotifyOnEscalation);

// --- Canales ---

public sealed record WhatsAppConnectionDto(
    bool Connected,
    string? PhoneNumberId,
    string? DisplayPhone,
    bool HasAccessToken,
    bool HasAppSecret,
    bool IsActive,
    string WebhookUrl,
    string? VerifyToken);

/// <param name="AccessToken">Vacío para conservar el guardado.</param>
/// <param name="AppSecret">Vacío para conservar el guardado.</param>
public sealed record SaveWhatsAppRequest(string PhoneNumberId, string? DisplayPhone, string? AccessToken, string? AppSecret, bool IsActive = true);
