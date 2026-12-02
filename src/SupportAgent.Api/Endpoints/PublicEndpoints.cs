using Microsoft.AspNetCore.Mvc;
using SupportAgent.Core.Abstractions;
using SupportAgent.Core.Agent;
using SupportAgent.Core.Domain;

namespace SupportAgent.Api.Endpoints;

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
            return Results.Ok(messages.Select(m => new MessageDto(m.Role, m.Content, m.CreatedAt)));
        });

        return app;
    }
}
