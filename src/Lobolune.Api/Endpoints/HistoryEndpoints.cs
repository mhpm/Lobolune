using Microsoft.EntityFrameworkCore;
using Lobolune.Api.Auth;
using Lobolune.Core.Domain;
using Lobolune.Infrastructure.Persistence;

namespace Lobolune.Api.Endpoints;

/// <summary>
/// Historial: las conversaciones cerradas. Cualquier miembro las consulta; solo un administrador de la empresa
/// las borra, y el borrado es definitivo (la conversación y todos sus mensajes).
/// Si el cliente vuelve a escribir en una cerrada, el agente la reabre y sale del historial.
/// </summary>
public static class HistoryEndpoints
{
    private const int MaxPageSize = 100;
    private const int MaxBulkDelete = 500;

    // Npgsql pone ESCAPE '' si no se indica, y entonces \% no escaparía nada.
    private const string LikeEscape = "\\";

    public static RouteGroupBuilder MapHistoryEndpoints(this RouteGroupBuilder scoped)
    {
        scoped.MapGet("/history", async (
            string? q,
            string? channel,
            DateTimeOffset? from,
            DateTimeOffset? to,
            int? page,
            int? pageSize,
            AppDbContext db,
            CancellationToken ct) =>
        {
            var size = Math.Clamp(pageSize ?? 25, 1, MaxPageSize);
            var current = Math.Max(page ?? 1, 1);

            var query = db.Conversations.AsNoTracking().Where(c => c.Status == ConversationStatus.Closed);

            if (!string.IsNullOrWhiteSpace(channel))
            {
                query = query.Where(c => c.Channel == channel);
            }

            if (from is not null)
            {
                var since = from.Value.ToUniversalTime();
                query = query.Where(c => c.UpdatedAt >= since);
            }

            if (to is not null)
            {
                var until = to.Value.ToUniversalTime();
                query = query.Where(c => c.UpdatedAt < until);
            }

            var text = q?.Trim();
            if (!string.IsNullOrEmpty(text))
            {
                var pattern = $"%{EscapeLike(text)}%";
                query = query.Where(c =>
                    EF.Functions.ILike(c.ContactName ?? "", pattern, LikeEscape)
                    || EF.Functions.ILike(c.ExternalUserId ?? "", pattern, LikeEscape)
                    || c.Messages.Any(m => EF.Functions.ILike(m.Content, pattern, LikeEscape)));
            }

            var total = await query.CountAsync(ct);
            var items = await query
                .OrderByDescending(c => c.UpdatedAt)
                .Skip((current - 1) * size)
                .Take(size)
                .Select(AdminEndpoints.SummaryProjection)
                .ToListAsync(ct);

            return new HistoryPage(items, total, current, size);
        });

        scoped.MapDelete("/history/{conversationId:guid}", async (Guid conversationId, AppDbContext db, CancellationToken ct) =>
        {
            var status = await db.Conversations
                .Where(c => c.Id == conversationId)
                .Select(c => (ConversationStatus?)c.Status)
                .FirstOrDefaultAsync(ct);

            if (status is null)
            {
                return Results.NotFound();
            }

            if (status != ConversationStatus.Closed)
            {
                return Results.Problem("Solo se borran conversaciones cerradas. Ciérrala primero.", statusCode: StatusCodes.Status409Conflict);
            }

            // Los mensajes se borran en cascada (FK ON DELETE CASCADE).
            await db.Conversations.Where(c => c.Id == conversationId).ExecuteDeleteAsync(ct);
            return Results.NoContent();
        }).RequireTenantAdmin();

        scoped.MapPost("/history/delete", async (DeleteHistoryRequest request, AppDbContext db, CancellationToken ct) =>
        {
            var ids = request.Ids?.Distinct().ToArray() ?? [];
            if (ids.Length == 0 || ids.Length > MaxBulkDelete)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["ids"] = [$"Elige entre 1 y {MaxBulkDelete} conversaciones."],
                });
            }

            var deleted = await db.Conversations
                .Where(c => ids.Contains(c.Id) && c.Status == ConversationStatus.Closed)
                .ExecuteDeleteAsync(ct);

            return Results.Ok(new DeleteHistoryResponse(deleted));
        }).RequireTenantAdmin();

        return scoped;
    }

    private static string EscapeLike(string text) =>
        text.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");
}

public sealed record HistoryPage(IReadOnlyList<ConversationSummary> Items, int Total, int Page, int PageSize);

public sealed record DeleteHistoryRequest(IReadOnlyList<Guid>? Ids);

public sealed record DeleteHistoryResponse(int Deleted);
