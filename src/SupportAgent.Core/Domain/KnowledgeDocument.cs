namespace SupportAgent.Core.Domain;

/// <summary>Un documento cargado a la base de conocimiento de un tenant (manual, FAQ, política...).</summary>
public sealed class KnowledgeDocument
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid TenantId { get; set; }

    public required string Title { get; set; }

    /// <summary>URL o nombre de archivo de origen, informativo.</summary>
    public string? Source { get; set; }

    public int ChunkCount { get; set; }

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}
