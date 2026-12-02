using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using SupportAgent.Core.Abstractions;
using SupportAgent.Core.Domain;

namespace SupportAgent.Infrastructure.Persistence;

public sealed class AppDbContext(DbContextOptions<AppDbContext> options, ITenantContext tenantContext)
    : DbContext(options)
{
    internal static readonly JsonSerializerOptions ConfigJson = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() },
    };

    public DbSet<Tenant> Tenants => Set<Tenant>();

    public DbSet<Conversation> Conversations => Set<Conversation>();

    public DbSet<ConversationMessage> Messages => Set<ConversationMessage>();

    public DbSet<KnowledgeDocument> KnowledgeDocuments => Set<KnowledgeDocument>();

    public DbSet<KnowledgeChunk> KnowledgeChunks => Set<KnowledgeChunk>();

    /// <summary>
    /// Usado por los filtros globales: EF lo evalúa en cada consulta, así ninguna
    /// consulta puede devolver datos de otro tenant. Sin tenant resuelto no devuelve nada.
    /// </summary>
    private Guid CurrentTenantId => tenantContext.Tenant?.Id ?? Guid.Empty;

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.HasPostgresExtension("vector");

        modelBuilder.Entity<Tenant>(e =>
        {
            e.ToTable("tenants");
            e.HasIndex(t => t.Slug).IsUnique();
            e.HasIndex(t => t.PublicKey).IsUnique();
            e.HasIndex(t => t.SecretKeyHash).IsUnique();
            e.Property(t => t.Config)
                .HasColumnType("jsonb")
                .HasConversion(
                    v => JsonSerializer.Serialize(v, ConfigJson),
                    v => JsonSerializer.Deserialize<TenantConfig>(v, ConfigJson) ?? new TenantConfig(),
                    new ValueComparer<TenantConfig>(
                        (a, b) => JsonSerializer.Serialize(a, ConfigJson) == JsonSerializer.Serialize(b, ConfigJson),
                        v => JsonSerializer.Serialize(v, ConfigJson).GetHashCode(),
                        v => JsonSerializer.Deserialize<TenantConfig>(JsonSerializer.Serialize(v, ConfigJson), ConfigJson)!));
        });

        modelBuilder.Entity<Conversation>(e =>
        {
            e.ToTable("conversations");
            e.HasQueryFilter(c => c.TenantId == CurrentTenantId);
            e.Property(c => c.Status).HasConversion<string>().HasMaxLength(20);
            e.HasIndex(c => new { c.TenantId, c.UpdatedAt });
            e.HasMany(c => c.Messages).WithOne().HasForeignKey(m => m.ConversationId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<Tenant>().WithMany().HasForeignKey(c => c.TenantId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<ConversationMessage>(e =>
        {
            e.ToTable("messages");
            e.HasQueryFilter(m => m.TenantId == CurrentTenantId);
            e.HasIndex(m => new { m.ConversationId, m.CreatedAt });
            e.Property(m => m.Role).HasMaxLength(20);
        });

        modelBuilder.Entity<KnowledgeDocument>(e =>
        {
            e.ToTable("knowledge_documents");
            e.HasQueryFilter(d => d.TenantId == CurrentTenantId);
            e.HasIndex(d => d.TenantId);
            e.HasOne<Tenant>().WithMany().HasForeignKey(d => d.TenantId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<KnowledgeChunk>(e =>
        {
            e.ToTable("knowledge_chunks");
            e.HasQueryFilter(c => c.TenantId == CurrentTenantId);
            e.HasIndex(c => c.TenantId);
            e.Property(c => c.Embedding).HasColumnType($"vector({KnowledgeChunk.EmbeddingDimensions})");
            e.HasIndex(c => c.Embedding).HasMethod("hnsw").HasOperators("vector_cosine_ops");
            e.HasOne(c => c.Document).WithMany().HasForeignKey(c => c.DocumentId).OnDelete(DeleteBehavior.Cascade);
        });
    }
}
