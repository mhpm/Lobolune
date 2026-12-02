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

/// <summary>Enlace de acceso de un solo uso enviado por correo. Se guarda solo el hash.</summary>
public sealed class LoginToken
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid UserId { get; set; }

    public required string TokenHash { get; set; }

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
