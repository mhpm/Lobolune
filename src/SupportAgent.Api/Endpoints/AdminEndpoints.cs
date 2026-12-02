using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using SupportAgent.Core.Abstractions;
using SupportAgent.Core.Domain;
using SupportAgent.Infrastructure.AI;
using SupportAgent.Infrastructure.Persistence;
using SupportAgent.Infrastructure.Tenancy;

namespace SupportAgent.Api.Endpoints;

/// <summary>
/// Administración de la plataforma (tuya, no de los clientes): alta de tenants,
/// configuración, claves y base de conocimiento. Protegida con X-Admin-Key.
/// </summary>
public static partial class AdminEndpoints
{
    public static IEndpointRouteBuilder MapAdminApi(this IEndpointRouteBuilder app)
    {
        var admin = app.MapGroup("/admin").AddEndpointFilter<AdminKeyFilter>();

        admin.MapGet("/tenants", async (AppDbContext db, CancellationToken ct) =>
            (await db.Tenants.AsNoTracking().OrderBy(t => t.Slug).ToListAsync(ct)).Select(ToResponse));

        admin.MapGet("/tenants/{id:guid}", async (Guid id, AppDbContext db, CancellationToken ct) =>
            await db.Tenants.AsNoTracking().FirstOrDefaultAsync(t => t.Id == id, ct) is { } tenant
                ? Results.Ok(ToResponse(tenant))
                : Results.NotFound());

        admin.MapPost("/tenants", async (CreateTenantRequest request, AppDbContext db, CancellationToken ct) =>
        {
            var config = request.Config ?? new TenantConfig();
            var errors = TenantConfigValidator.Validate(config).ToList();
            if (!SlugFormat().IsMatch(request.Slug ?? ""))
            {
                errors.Add("slug: solo minúsculas, números y guiones (3-50).");
            }

            if (string.IsNullOrWhiteSpace(request.Name))
            {
                errors.Add("name: es obligatorio.");
            }

            if (errors.Count > 0)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["config"] = [.. errors] });
            }

            if (await db.Tenants.AnyAsync(t => t.Slug == request.Slug, ct))
            {
                return Results.Conflict(new { error = $"Ya existe un tenant con slug '{request.Slug}'." });
            }

            var secretKey = ApiKeys.NewSecretKey();
            var tenant = new Tenant
            {
                Slug = request.Slug!,
                Name = request.Name.Trim(),
                PublicKey = ApiKeys.NewPublicKey(),
                SecretKeyHash = ApiKeys.Hash(secretKey),
                ToolsSecret = request.ToolsSecret,
                Config = config,
            };

            db.Tenants.Add(tenant);
            await db.SaveChangesAsync(ct);

            return Results.Created($"/admin/tenants/{tenant.Id}", new TenantKeysResponse(tenant.Id, tenant.PublicKey, secretKey));
        });

        admin.MapPut("/tenants/{id:guid}/config", async (Guid id, TenantConfig config, AppDbContext db, CancellationToken ct) =>
        {
            var errors = TenantConfigValidator.Validate(config);
            if (errors.Count > 0)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["config"] = [.. errors] });
            }

            var tenant = await db.Tenants.FirstOrDefaultAsync(t => t.Id == id, ct);
            if (tenant is null)
            {
                return Results.NotFound();
            }

            tenant.Config = config;
            await db.SaveChangesAsync(ct);
            return Results.Ok(ToResponse(tenant));
        });

        admin.MapPut("/tenants/{id:guid}/tools-secret", async (Guid id, UpdateToolsSecretRequest request, AppDbContext db, CancellationToken ct) =>
        {
            var tenant = await db.Tenants.FirstOrDefaultAsync(t => t.Id == id, ct);
            if (tenant is null)
            {
                return Results.NotFound();
            }

            tenant.ToolsSecret = string.IsNullOrWhiteSpace(request.ToolsSecret) ? null : request.ToolsSecret;
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        });

        admin.MapPost("/tenants/{id:guid}/keys/rotate", async (Guid id, AppDbContext db, CancellationToken ct) =>
        {
            var tenant = await db.Tenants.FirstOrDefaultAsync(t => t.Id == id, ct);
            if (tenant is null)
            {
                return Results.NotFound();
            }

            var secretKey = ApiKeys.NewSecretKey();
            tenant.PublicKey = ApiKeys.NewPublicKey();
            tenant.SecretKeyHash = ApiKeys.Hash(secretKey);
            await db.SaveChangesAsync(ct);
            return Results.Ok(new TenantKeysResponse(tenant.Id, tenant.PublicKey, secretKey));
        });

        admin.MapGet("/ai/providers/{provider}/models", async (string provider, AiClientFactory ai, CancellationToken ct) =>
        {
            try
            {
                return Results.Ok(await ai.ListModelsAsync(provider, ct));
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                return Results.Problem(ex.Message, statusCode: StatusCodes.Status502BadGateway);
            }
        });

        // --- Endpoints que operan dentro de un tenant: fijan el ITenantContext para que apliquen los filtros. ---

        var scoped = admin.MapGroup("/tenants/{tenantId:guid}").AddEndpointFilter<AdminTenantScopeFilter>();

        scoped.MapPost("/knowledge", async (IngestKnowledgeRequest request, IKnowledgeBase knowledge, CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(request.Title) || string.IsNullOrWhiteSpace(request.Content))
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["content"] = ["title y content son obligatorios."],
                });
            }

            var document = await knowledge.IngestAsync(request.Title.Trim(), request.Content, request.Source, ct);
            return Results.Created($"/admin/tenants/{document.TenantId}/knowledge/{document.Id}", document);
        });

        scoped.MapGet("/knowledge", async (AppDbContext db, CancellationToken ct) =>
            await db.KnowledgeDocuments.AsNoTracking().OrderByDescending(d => d.CreatedAt).ToListAsync(ct));

        scoped.MapDelete("/knowledge/{documentId:guid}", async (Guid documentId, AppDbContext db, CancellationToken ct) =>
        {
            var deleted = await db.KnowledgeDocuments.Where(d => d.Id == documentId).ExecuteDeleteAsync(ct);
            return deleted > 0 ? Results.NoContent() : Results.NotFound();
        });

        scoped.MapGet("/conversations", async (ConversationStatus? status, AppDbContext db, CancellationToken ct) =>
        {
            var query = db.Conversations.AsNoTracking();
            if (status is not null)
            {
                query = query.Where(c => c.Status == status);
            }

            return await query
                .OrderByDescending(c => c.UpdatedAt)
                .Take(100)
                .Select(c => new ConversationSummary(c.Id, c.Channel, c.ExternalUserId, c.Status, c.CreatedAt, c.UpdatedAt))
                .ToListAsync(ct);
        });

        scoped.MapGet("/conversations/{conversationId:guid}/messages", async (Guid conversationId, IConversationStore store, CancellationToken ct) =>
            (await store.GetRecentMessagesAsync(conversationId, 200, ct)).Select(m => new MessageDto(m.Role, m.Content, m.CreatedAt)));

        scoped.MapPost("/conversations/{conversationId:guid}/close", async (Guid conversationId, IConversationStore store, CancellationToken ct) =>
        {
            var conversation = await store.GetAsync(conversationId, ct);
            if (conversation is null)
            {
                return Results.NotFound();
            }

            await store.SetStatusAsync(conversation, ConversationStatus.Closed, ct);
            return Results.NoContent();
        });

        return app;
    }

    private static TenantResponse ToResponse(Tenant t) =>
        new(t.Id, t.Slug, t.Name, t.PublicKey, t.IsActive, !string.IsNullOrEmpty(t.ToolsSecret), t.Config, t.CreatedAt);

    [GeneratedRegex("^[a-z0-9-]{3,50}$")]
    private static partial Regex SlugFormat();
}

public sealed class AdminKeyFilter(IConfiguration configuration) : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var expected = configuration["Admin:ApiKey"];
        if (string.IsNullOrWhiteSpace(expected))
        {
            return Results.Problem("Admin:ApiKey no está configurada.", statusCode: StatusCodes.Status503ServiceUnavailable);
        }

        var provided = context.HttpContext.Request.Headers["X-Admin-Key"].ToString();
        var matches = CryptographicOperations.FixedTimeEquals(
            SHA256.HashData(Encoding.UTF8.GetBytes(provided)),
            SHA256.HashData(Encoding.UTF8.GetBytes(expected)));

        return matches ? await next(context) : Results.Unauthorized();
    }
}

public sealed class AdminTenantScopeFilter(AppDbContext db, ITenantContext tenantContext) : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        if (!Guid.TryParse(context.HttpContext.GetRouteValue("tenantId")?.ToString(), out var tenantId))
        {
            return Results.NotFound();
        }

        var tenant = await db.Tenants.AsNoTracking().FirstOrDefaultAsync(t => t.Id == tenantId, context.HttpContext.RequestAborted);
        if (tenant is null)
        {
            return Results.NotFound();
        }

        tenantContext.Set(tenant);
        return await next(context);
    }
}
