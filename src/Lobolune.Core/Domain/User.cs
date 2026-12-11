namespace Lobolune.Core.Domain;

/// <summary>
/// Persona que entra al panel. Puede ser el dueño de la plataforma (<see cref="IsPlatformAdmin"/>)
/// o alguien de una empresa cliente, con acceso solo a las empresas donde es miembro.
/// </summary>
public sealed class User
{
    public Guid Id { get; set; } = Guid.NewGuid();

    /// <summary>Siempre en minúsculas.</summary>
    public required string Email { get; set; }

    public string Name { get; set; } = "";

    public bool IsPlatformAdmin { get; set; }

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    public DateTimeOffset? LastLoginAt { get; set; }

    /// <summary>Hash de la contraseña (PBKDF2). Null si la persona aún no tiene contraseña.</summary>
    public string? PasswordHash { get; set; }

    public DateTimeOffset? PasswordChangedAt { get; set; }

    /// <summary>Intentos fallidos seguidos de entrar con contraseña.</summary>
    public int FailedLoginCount { get; set; }

    /// <summary>Mientras sea futura, no se acepta la contraseña.</summary>
    public DateTimeOffset? LockoutEndsAt { get; set; }
}

/// <summary>Proveedores de identidad externos soportados.</summary>
public static class ExternalProviders
{
    public const string Google = "google";

    public const string Microsoft = "microsoft";
}

/// <summary>Cuenta de un proveedor externo vinculada a un usuario.</summary>
public sealed class ExternalLogin
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid UserId { get; set; }

    public required string Provider { get; set; }

    /// <summary>Identificador estable de la persona en el proveedor (claim <c>sub</c>/<c>oid</c>).</summary>
    public required string Subject { get; set; }

    public string? Email { get; set; }

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    public DateTimeOffset? LastUsedAt { get; set; }
}

public enum TenantRole
{
    /// <summary>Atiende conversaciones escaladas.</summary>
    Agent,

    /// <summary>Además configura el asistente, el conocimiento, los canales y el equipo.</summary>
    Admin,
}

/// <summary>Pertenencia de un usuario a una empresa, con su rol.</summary>
public sealed class TenantMember
{
    public Guid TenantId { get; set; }

    public Guid UserId { get; set; }

    public User? User { get; set; }

    public TenantRole Role { get; set; } = TenantRole.Agent;

    /// <summary>Recibe un correo cuando una conversación pasa a una persona.</summary>
    public bool NotifyOnEscalation { get; set; } = true;

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

/// <summary>Para qué sirve un enlace de un solo uso.</summary>
public enum LoginTokenPurpose
{
    Login,
    Invite,
    PasswordReset,
}

/// <summary>Enlace de acceso de un solo uso enviado por correo. Se guarda solo el hash.</summary>
public sealed class LoginToken
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid UserId { get; set; }

    public required string TokenHash { get; set; }

    public LoginTokenPurpose Purpose { get; set; } = LoginTokenPurpose.Login;

    public DateTimeOffset ExpiresAt { get; set; }

    public DateTimeOffset? UsedAt { get; set; }

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

/// <summary>Sesión del panel (cookie HttpOnly). Se guarda solo el hash del token.</summary>
public sealed class UserSession
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid UserId { get; set; }

    public required string TokenHash { get; set; }

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    public DateTimeOffset ExpiresAt { get; set; }
}
