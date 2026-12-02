using Pgvector;
using SupportAgent.Core.Domain;

namespace SupportAgent.Infrastructure.Persistence;

/// <summary>Un fragmento de un documento con su embedding, para búsqueda semántica.</summary>
public sealed class KnowledgeChunk
{
    /// <summary>Dimensiones del modelo de embeddings (text-embedding-3-small = 1536). Cambiarlo requiere recrear la tabla.</summary>
    public const int EmbeddingDimensions = 1536;

    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid TenantId { get; set; }

    public Guid DocumentId { get; set; }

    public KnowledgeDocument? Document { get; set; }

    public int Index { get; set; }

    public required string Content { get; set; }

    public required Vector Embedding { get; set; }
}
