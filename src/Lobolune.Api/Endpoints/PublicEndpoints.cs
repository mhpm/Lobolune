using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Lobolune.Api.Tenancy;
using Lobolune.Core.Abstractions;
using Lobolune.Core.Agent;
using Lobolune.Core.Domain;
using Lobolune.Infrastructure.Persistence;

namespace Lobolune.Api.Endpoints;

/// <summary>API que consumen los proyectos integrados (widget, backend del ERP, Next.js...).</summary>
public static class PublicEndpoints
{
    public const string EndUserTokenHeader = "X-End-User-Token";
    private const int MaxMessageLength = 4000;

    public static IEndpointRouteBuilder MapPublicApi(this IEndpointRouteBuilder app)
    {
        var v1 = app.MapGroup("/v1").RequireRateLimiting(RateLimitPolicies.PerApiKey);

        v1.MapGet("/widget/config", (ITenantContext tenantContext) =>
        {
            var config = tenantContext.RequiredTenant.Config;
            return new WidgetConfigResponse(
                config.Widget.Title,
                config.Persona.AssistantName,
                config.Widget.WelcomeMessage,
                config.Widget.PrimaryColor);
        });

        v1.MapPost("/conversations", async (
            [FromBody] CreateConversationRequest? request,
            ITenantContext tenantContext,
            IConversationStore conversations,
            CancellationToken ct) =>
        {
            var channel = string.IsNullOrWhiteSpace(request?.Channel) ? "web" : request.Channel.Trim().ToLowerInvariant();
            var conversation = await conversations.CreateAsync(channel, request?.ExternalUserId, ct);
            var welcome = tenantContext.RequiredTenant.Config.Widget.WelcomeMessage;

            return Results.Created(
                $"/v1/conversations/{conversation.Id}",
                new CreateConversationResponse(conversation.Id, welcome));
        });

        v1.MapPost("/conversations/{id:guid}/messages", async (
            Guid id,
            SendMessageRequest request,
            HttpRequest http,
            AgentService agent,
            CancellationToken ct) =>
        {
            var message = request.Message?.Trim() ?? "";
            if (message.Length == 0 || message.Length > MaxMessageLength)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["message"] = [$"El mensaje debe tener entre 1 y {MaxMessageLength} caracteres."],
                });
            }

            var endUserToken = http.Headers[EndUserTokenHeader].ToString();
            try
            {
                var reply = await agent.HandleMessageAsync(
                    id,
                    message,
                    string.IsNullOrEmpty(endUserToken) ? null : endUserToken,
                    ct);

                return Results.Ok(new SendMessageResponse(reply.Reply, reply.Escalated, reply.Sources));
            }
            catch (ConversationNotFoundException)
            {
                return Results.NotFound();
            }
        });

        v1.MapGet("/conversations/{id:guid}/messages", async (
            Guid id,
            IConversationStore conversations,
            CancellationToken ct) =>
        {
            if (await conversations.GetAsync(id, ct) is null)
            {
                return Results.NotFound();
            }

            var messages = await conversations.GetRecentMessagesAsync(id, 100, ct);
            return Results.Ok(messages.Select(m => new MessageDto(m.Role, m.Content, m.CreatedAt, m.AuthorName)));
        });

        // --- Solo con la clave secreta: para atender desde el sistema de la empresa (su ERP, su CRM, su helpdesk). ---

        var server = v1.MapGroup("").AddEndpointFilter(async (context, next) =>
            TenantResolutionMiddleware.UsesSecretKey(context.HttpContext)
                ? await next(context)
                : Results.Problem("Este endpoint requiere la clave secreta (sk_).", statusCode: StatusCodes.Status403Forbidden));

        server.MapGet("/conversations", async (ConversationStatus? status, string? channel, AppDbContext db, CancellationToken ct) =>
        {
            var query = db.Conversations.AsNoTracking();
            if (status is not null)
            {
                query = query.Where(c => c.Status == status);
            }

            if (!string.IsNullOrWhiteSpace(channel))
            {
                query = query.Where(c => c.Channel == channel);
            }

            return await query
                .OrderByDescending(c => c.UpdatedAt)
                .Take(100)
                .Select(c => new ConversationSummary(
                    c.Id, c.Channel, c.ExternalUserId, c.ContactName, c.Status, c.CreatedAt, c.UpdatedAt,
                    c.Messages.Count,
                    c.Messages.OrderByDescending(m => m.CreatedAt).Select(m => m.Content).FirstOrDefault()))
                .ToListAsync(ct);
        });

        server.MapPost("/conversations/{id:guid}/reply", async (Guid id, ApiHumanReplyRequest request, HumanReplyService replies, CancellationToken ct) =>
        {
            var message = request.Message?.Trim() ?? "";
            if (message.Length == 0 || message.Length > HumanReplyService.MaxLength)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["message"] = [$"El mensaje debe tener entre 1 y {HumanReplyService.MaxLength} caracteres."],
                });
            }

            try
            {
                return Results.Ok(await replies.ReplyAsync(id, message, request.AuthorName, ct));
            }
            catch (ConversationNotFoundException)
            {
                return Results.NotFound();
            }
        });

        server.MapPut("/conversations/{id:guid}/status", async (Guid id, UpdateConversationStatusRequest request, IConversationStore conversations, CancellationToken ct) =>
        {
            var conversation = await conversations.GetAsync(id, ct);
            if (conversation is null)
            {
                return Results.NotFound();
            }

            await conversations.SetStatusAsync(conversation, request.Status, ct);
            return Results.NoContent();
        });

        return app;
    }
}
