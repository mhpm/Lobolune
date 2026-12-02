using Microsoft.EntityFrameworkCore;
using SupportAgent.Core.Abstractions;
using SupportAgent.Core.Domain;

namespace SupportAgent.Infrastructure.Persistence;

public sealed class ConversationStore(AppDbContext db, ITenantContext tenantContext, TimeProvider timeProvider)
    : IConversationStore
{
    public async Task<Conversation> CreateAsync(string channel, string? externalUserId, CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow();
        var conversation = new Conversation
        {
            TenantId = tenantContext.RequiredTenant.Id,
            Channel = channel,
            ExternalUserId = externalUserId,
            CreatedAt = now,
            UpdatedAt = now,
        };

        db.Conversations.Add(conversation);
        await db.SaveChangesAsync(cancellationToken);
        return conversation;
    }

    public Task<Conversation?> GetAsync(Guid conversationId, CancellationToken cancellationToken) =>
        db.Conversations.FirstOrDefaultAsync(c => c.Id == conversationId, cancellationToken);

    public async Task<IReadOnlyList<ConversationMessage>> GetRecentMessagesAsync(
        Guid conversationId,
        int limit,
        CancellationToken cancellationToken)
    {
        var latest = await db.Messages
            .AsNoTracking()
            .Where(m => m.ConversationId == conversationId)
            .OrderByDescending(m => m.CreatedAt)
            .Take(limit)
            .ToListAsync(cancellationToken);

        latest.Reverse();
        return latest;
    }

    public async Task AddMessageAsync(
        Conversation conversation,
        string role,
        string content,
        CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow();
        db.Messages.Add(new ConversationMessage
        {
            TenantId = conversation.TenantId,
            ConversationId = conversation.Id,
            Role = role,
            Content = content,
            CreatedAt = now,
        });
        conversation.UpdatedAt = now;
        await db.SaveChangesAsync(cancellationToken);
    }

    public async Task SetStatusAsync(Conversation conversation, ConversationStatus status, CancellationToken cancellationToken)
    {
        conversation.Status = status;
        conversation.UpdatedAt = timeProvider.GetUtcNow();
        await db.SaveChangesAsync(cancellationToken);
    }
}
