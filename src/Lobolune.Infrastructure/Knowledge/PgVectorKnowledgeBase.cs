using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.AI;
using Microsoft.Extensions.Logging;
using Pgvector;
using Pgvector.EntityFrameworkCore;
using Lobolune.Core.Abstractions;
using Lobolune.Core.Domain;
using Lobolune.Core.Knowledge;
using Lobolune.Infrastructure.Persistence;

namespace Lobolune.Infrastructure.Knowledge;

/// <summary>Base de conocimiento (RAG) sobre PostgreSQL + pgvector, aislada por tenant.</summary>
public sealed class PgVectorKnowledgeBase(
    AppDbContext db,
    ITenantContext tenantContext,
    IEmbeddingGenerator<string, Embedding<float>> embeddings,
    TimeProvider timeProvider,
    ILogger<PgVectorKnowledgeBase> logger) : IKnowledgeBase
{
    /// <summary>Distancia coseno máxima para considerar relevante un fragmento (0 = idéntico, 2 = opuesto).</summary>
    private const double MaxDistance = 0.65;

    private const int EmbeddingBatchSize = 64;

    public async Task<IReadOnlyList<KnowledgeSnippet>> SearchAsync(string query, int top, CancellationToken cancellationToken)
    {
        if (top <= 0 || !await db.KnowledgeChunks.AnyAsync(cancellationToken))
        {
            return [];
        }

        try
        {
            var queryVector = ToVector(await embeddings.GenerateVectorAsync(query, cancellationToken: cancellationToken));

            var results = await db.KnowledgeChunks
                .AsNoTracking()
                .Select(c => new
                {
                    c.DocumentId,
                    Title = c.Document!.Title,
                    c.Content,
                    Distance = c.Embedding.CosineDistance(queryVector),
                })
                .Where(x => x.Distance < MaxDistance)
                .OrderBy(x => x.Distance)
                .Take(top)
                .ToListAsync(cancellationToken);

            return results.Select(r => new KnowledgeSnippet(r.DocumentId, r.Title, r.Content, r.Distance)).ToList();
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // Si falla la búsqueda, el agente sigue respondiendo (y dirá que no tiene la información).
            logger.LogError(ex, "Falló la búsqueda de conocimiento del tenant {Tenant}", tenantContext.Tenant?.Slug);
            return [];
        }
    }

    public async Task<KnowledgeDocument> IngestAsync(
        string title,
        string content,
        string? source,
        CancellationToken cancellationToken)
    {
        var tenant = tenantContext.RequiredTenant;
        var chunks = TextChunker.Split(content);
        if (chunks.Count == 0)
        {
            throw new ArgumentException("El documento está vacío.", nameof(content));
        }

        var document = new KnowledgeDocument
        {
            TenantId = tenant.Id,
            Title = title,
            Source = source,
            ChunkCount = chunks.Count,
            CreatedAt = timeProvider.GetUtcNow(),
        };
        db.KnowledgeDocuments.Add(document);

        var index = 0;
        foreach (var batch in chunks.Chunk(EmbeddingBatchSize))
        {
            // El título se agrega al texto embebido para mejorar la búsqueda.
            var vectors = await embeddings.GenerateAsync(
                batch.Select(c => $"{title}\n\n{c}"),
                cancellationToken: cancellationToken);

            for (var i = 0; i < batch.Length; i++)
            {
                db.KnowledgeChunks.Add(new KnowledgeChunk
                {
                    TenantId = tenant.Id,
                    DocumentId = document.Id,
                    Index = index++,
                    Content = batch[i],
                    Embedding = ToVector(vectors[i].Vector),
                });
            }
        }

        await db.SaveChangesAsync(cancellationToken);
        logger.LogInformation("Tenant {Tenant}: documento '{Title}' cargado en {Chunks} fragmentos", tenant.Slug, title, chunks.Count);
        return document;
    }

    public async Task<bool> UpdateChunkAsync(Guid documentId, int index, string content, CancellationToken cancellationToken)
    {
        var chunk = await db.KnowledgeChunks
            .Include(c => c.Document)
            .FirstOrDefaultAsync(c => c.DocumentId == documentId && c.Index == index, cancellationToken);
        if (chunk is null)
        {
            return false;
        }

        // Mismo texto embebido que al cargar (título + fragmento), para que la búsqueda lo trate igual.
        var vector = await embeddings.GenerateVectorAsync($"{chunk.Document!.Title}\n\n{content}", cancellationToken: cancellationToken);
        chunk.Content = content;
        chunk.Embedding = ToVector(vector);
        await db.SaveChangesAsync(cancellationToken);

        logger.LogInformation("Tenant {Tenant}: fragmento {Index} de '{Title}' editado", tenantContext.Tenant?.Slug, index + 1, chunk.Document.Title);
        return true;
    }

    private static Vector ToVector(ReadOnlyMemory<float> values) =>
        values.Length == KnowledgeChunk.EmbeddingDimensions
            ? new Vector(values)
            : throw new InvalidOperationException(
                $"El modelo de embeddings devolvió {values.Length} dimensiones y la base espera " +
                $"{KnowledgeChunk.EmbeddingDimensions}. Usa un modelo que acepte el parámetro 'dimensions' " +
                "o ajusta KnowledgeChunk.EmbeddingDimensions y recrea la tabla knowledge_chunks.");
}
