using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Lobolune.Core.Abstractions;
using Lobolune.Core.Domain;

namespace Lobolune.Infrastructure.Persistence;

public sealed class AppDbContext(DbContextOptions<AppDbContext> options, ITenantContext tenantContext)
    : DbContext(options), IDataProtectionKeyContext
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

    // Tablas de plataforma: sin filtro de tenant. Solo las usan la autenticación y los endpoints que validan acceso.
    public DbSet<User> Users => Set<User>();

    public DbSet<TenantMember> TenantMembers => Set<TenantMember>();

    public DbSet<LoginToken> LoginTokens => Set<LoginToken>();

    public DbSet<UserSession> UserSessions => Set<UserSession>();

    public DbSet<ExternalLogin> ExternalLogins => Set<ExternalLogin>();

    public DbSet<ChannelConnection> ChannelConnections => Set<ChannelConnection>();

    /// <summary>Llaves de protección de datos (cifrado de estado OAuth y cookies), compartidas entre instancias.</summary>
    public DbSet<DataProtectionKey> DataProtectionKeys => Set<DataProtectionKey>();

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
            e.HasIndex(c => new { c.TenantId, c.Channel, c.ExternalUserId });
            e.HasMany(c => c.Messages).WithOne().HasForeignKey(m => m.ConversationId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<Tenant>().WithMany().HasForeignKey(c => c.TenantId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<ConversationMessage>(e =>
        {
            e.ToTable("messages");
            e.HasQueryFilter(m => m.TenantId == CurrentTenantId);
            e.HasIndex(m => new { m.ConversationId, m.CreatedAt });
            e.Property(m => m.Role).HasMaxLength(20);
            e.HasIndex(m => new { m.TenantId, m.ExternalMessageId }).HasFilter("\"ExternalMessageId\" IS NOT NULL");
        });

        modelBuilder.Entity<User>(e =>
        {
            e.ToTable("users");
            e.HasIndex(u => u.Email).IsUnique();
            e.Property(u => u.Email).HasMaxLength(320);
        });

        modelBuilder.Entity<TenantMember>(e =>
        {
            e.ToTable("tenant_members");
            e.HasKey(m => new { m.TenantId, m.UserId });
            e.HasIndex(m => m.UserId);
            e.Property(m => m.Role).HasConversion<string>().HasMaxLength(20);
            e.HasOne(m => m.User).WithMany().HasForeignKey(m => m.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<Tenant>().WithMany().HasForeignKey(m => m.TenantId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<LoginToken>(e =>
        {
            e.ToTable("login_tokens");
            e.HasIndex(t => t.TokenHash).IsUnique();
            e.Property(t => t.Purpose).HasConversion<string>().HasMaxLength(20).HasDefaultValue(LoginTokenPurpose.Login);
            e.HasOne<User>().WithMany().HasForeignKey(t => t.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<ExternalLogin>(e =>
        {
            e.ToTable("external_logins");
            e.Property(x => x.Provider).HasMaxLength(20);
            e.Property(x => x.Subject).HasMaxLength(255);
            e.Property(x => x.Email).HasMaxLength(320);
            e.HasIndex(x => new { x.Provider, x.Subject }).IsUnique();
            e.HasIndex(x => new { x.UserId, x.Provider }).IsUnique();
            e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<DataProtectionKey>().ToTable("data_protection_keys");

        modelBuilder.Entity<UserSession>(e =>
        {
            e.ToTable("user_sessions");
            e.HasIndex(s => s.TokenHash).IsUnique();
            e.HasOne<User>().WithMany().HasForeignKey(s => s.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<ChannelConnection>(e =>
        {
            e.ToTable("channel_connections");
            e.HasIndex(c => new { c.Channel, c.ExternalId }).IsUnique();
            e.HasIndex(c => new { c.TenantId, c.Channel }).IsUnique();
            e.Property(c => c.Channel).HasMaxLength(30);
            e.HasOne<Tenant>().WithMany().HasForeignKey(c => c.TenantId).OnDelete(DeleteBehavior.Cascade);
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
