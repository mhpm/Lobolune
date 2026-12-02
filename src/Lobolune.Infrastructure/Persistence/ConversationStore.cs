using Microsoft.EntityFrameworkCore;
using Lobolune.Core.Abstractions;
using Lobolune.Core.Domain;

namespace Lobolune.Infrastructure.Persistence;

public sealed class ConversationStore(AppDbContext db, ITenantContext tenantContext, TimeProvider timeProvider)
    : IConversationStore
{
    public async Task<Conversation> CreateAsync(
        string channel,
        string? externalUserId,
        CancellationToken cancellationToken,
        string? contactName = null)
    {
        var now = timeProvider.GetUtcNow();
        var conversation = new Conversation
        {
            TenantId = tenantContext.RequiredTenant.Id,
            Channel = channel,
            ExternalUserId = externalUserId,
            ContactName = contactName,
            CreatedAt = now,
            UpdatedAt = now,
        };

        db.Conversations.Add(conversation);
        await db.SaveChangesAsync(cancellationToken);
        return conversation;
    }

    public Task<Conversation?> GetAsync(Guid conversationId, CancellationToken cancellationToken) =>
        db.Conversations.FirstOrDefaultAsync(c => c.Id == conversationId, cancellationToken);

    public Task<Conversation?> FindLatestAsync(string channel, string externalUserId, CancellationToken cancellationToken) =>
        db.Conversations
            .Where(c => c.Channel == channel && c.ExternalUserId == externalUserId)
            .OrderByDescending(c => c.UpdatedAt)
            .FirstOrDefaultAsync(cancellationToken);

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

    public async Task<ConversationMessage> AddMessageAsync(
        Conversation conversation,
        string role,
        string content,
        CancellationToken cancellationToken,
        string? authorName = null,
        string? externalMessageId = null)
    {
        var now = timeProvider.GetUtcNow();
        var message = new ConversationMessage
        {
            TenantId = conversation.TenantId,
            ConversationId = conversation.Id,
            Role = role,
            Content = content,
            AuthorName = authorName,
            ExternalMessageId = externalMessageId,
            CreatedAt = now,
        };

        db.Messages.Add(message);
        conversation.UpdatedAt = now;
        await db.SaveChangesAsync(cancellationToken);
        return message;
    }

    public Task<bool> ExternalMessageExistsAsync(string externalMessageId, CancellationToken cancellationToken) =>
        db.Messages.AnyAsync(m => m.ExternalMessageId == externalMessageId, cancellationToken);

    public async Task SetDeliveryAsync(ConversationMessage message, ChannelDelivery delivery, CancellationToken cancellationToken)
    {
        message.ExternalMessageId ??= delivery.ExternalMessageId;
        message.DeliveryError = delivery.Sent ? null : delivery.Error ?? "El canal no aceptó el mensaje.";
        await db.SaveChangesAsync(cancellationToken);
    }

    public async Task SetStatusAsync(Conversation conversation, ConversationStatus status, CancellationToken cancellationToken)
    {
        conversation.Status = status;
        conversation.UpdatedAt = timeProvider.GetUtcNow();
        await db.SaveChangesAsync(cancellationToken);
    }
}
