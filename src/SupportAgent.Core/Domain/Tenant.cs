namespace SupportAgent.Core.Domain;

/// <summary>
/// Una empresa, ERP o software que usa el agente. Todo lo demás (conversaciones,
/// conocimiento) cuelga de un tenant y queda aislado por <see cref="Id"/>.
/// </summary>
public sealed class Tenant
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public required string Slug { get; set; }

    public required string Name { get; set; }

    /// <summary>
    /// Clave pública (pk_...) que va embebida en el widget. No es secreta:
    /// se protege con <see cref="TenantConfig.AllowedOrigins"/> y rate limiting.
    /// </summary>
    public required string PublicKey { get; set; }

    /// <summary>Hash SHA-256 de la clave secreta (sk_...) para llamadas servidor a servidor.</summary>
    public required string SecretKeyHash { get; set; }

    /// <summary>
    /// Secreto que el agente envía (Bearer) a las APIs del cliente en las tools con
    /// <see cref="ToolAuth.TenantSecret"/>. TODO: cifrar en reposo antes de producción.
    /// </summary>
    public string? ToolsSecret { get; set; }

    public TenantConfig Config { get; set; } = new();

    public bool IsActive { get; set; } = true;

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}
