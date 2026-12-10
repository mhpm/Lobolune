using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Lobolune.Api.Auth;
using Lobolune.Core.Abstractions;
using Lobolune.Core.Agent;
using Lobolune.Core.Domain;
using Lobolune.Infrastructure.AI;
using Lobolune.Infrastructure.Knowledge;
using Lobolune.Infrastructure.Persistence;
using Lobolune.Infrastructure.Tenancy;

namespace Lobolune.Api.Endpoints;

/// <summary>
/// API del panel. Cada empresa administra lo suyo:
/// <list type="bullet">
/// <item>Dueño de la plataforma (X-Admin-Key o usuario con IsPlatformAdmin): todas las empresas.</item>
/// <item>Administrador de una empresa: su configuración, conocimiento, canales, equipo y conversaciones.</item>
/// <item>Agente de una empresa: solo sus conversaciones.</item>
/// </list>
/// </summary>
public static partial class AdminEndpoints
{
    public static IEndpointRouteBuilder MapAdminApi(this IEndpointRouteBuilder app)
    {
        var admin = app.MapGroup("/admin").AddEndpointFilter<AdminAuthFilter>();

        admin.MapGet("/tenants", async (AdminPrincipal principal, AppDbContext db, CancellationToken ct) =>
        {
            var query = db.Tenants.AsNoTracking();
            if (!principal.IsPlatformAdmin)
            {
                var ids = principal.Memberships.Keys.ToList();
                query = query.Where(t => ids.Contains(t.Id));
            }

            var tenants = await query.OrderBy(t => t.Name).ToListAsync(ct);
            var tenantIds = tenants.Select(t => t.Id).ToList();

            // Conteos por empresa ignorando el filtro de tenant (aquí no hay uno fijado).
            var documents = await db.KnowledgeDocuments.IgnoreQueryFilters()
                .Where(d => tenantIds.Contains(d.TenantId))
                .GroupBy(d => d.TenantId)
                .Select(g => new { g.Key, Count = g.Count() })
                .ToDictionaryAsync(x => x.Key, x => x.Count, ct);
            var escalated = await db.Conversations.IgnoreQueryFilters()
                .Where(c => c.Status == ConversationStatus.Escalated && tenantIds.Contains(c.TenantId))
                .GroupBy(c => c.TenantId)
                .Select(g => new { g.Key, Count = g.Count() })
                .ToDictionaryAsync(x => x.Key, x => x.Count, ct);
            var members = await db.TenantMembers.AsNoTracking()
                .Where(m => tenantIds.Contains(m.TenantId))
                .GroupBy(m => m.TenantId)
                .Select(g => new { g.Key, Count = g.Count() })
                .ToDictionaryAsync(x => x.Key, x => x.Count, ct);
            var channels = await db.ChannelConnections.AsNoTracking()
                .Where(c => tenantIds.Contains(c.TenantId) && c.IsActive)
                .Select(c => new { c.TenantId, c.Channel })
                .ToListAsync(ct);

            return tenants.Select(t => ToResponse(t, principal) with
            {
                DocumentCount = documents.GetValueOrDefault(t.Id),
                EscalatedCount = escalated.GetValueOrDefault(t.Id),
                MemberCount = members.GetValueOrDefault(t.Id),
                Channels = [ChannelNames.Web, .. channels.Where(c => c.TenantId == t.Id).Select(c => c.Channel)],
            });
        });

        admin.MapPost("/tenants", async (
            CreateTenantRequest request,
            AppDbContext db,
            AdminPrincipal principal,
            LoginLinks links,
            IHostEnvironment env,
            CancellationToken ct) =>
        {
            var config = request.Config ?? new TenantConfig();
            var errors = TenantConfigValidator.Validate(config).ToList();

            // Opcional: el administrador de la empresa, que recibe la invitación al crearla.
            string? adminEmail = null;
            if (!string.IsNullOrWhiteSpace(request.AdminEmail))
            {
                adminEmail = AuthEndpoints.NormalizeEmail(request.AdminEmail);
                if (adminEmail is null)
                {
                    errors.Add("adminEmail: escribe un correo válido.");
                }
            }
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
                return Results.Conflict(new { error = $"Ya existe una empresa con el identificador '{request.Slug}'." });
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

            User? adminUser = null;
            if (adminEmail is not null)
            {
                adminUser = await db.Users.FirstOrDefaultAsync(u => u.Email == adminEmail, ct);
                if (adminUser is null)
                {
                    adminUser = new User { Email = adminEmail, Name = request.AdminName?.Trim() ?? "" };
                    db.Users.Add(adminUser);
                }
                else if (string.IsNullOrWhiteSpace(adminUser.Name) && !string.IsNullOrWhiteSpace(request.AdminName))
                {
                    adminUser.Name = request.AdminName.Trim();
                }

                db.TenantMembers.Add(new TenantMember { TenantId = tenant.Id, UserId = adminUser.Id, Role = TenantRole.Admin });
            }

            // Empresa y administrador en la misma transacción: no queda una empresa sin su invitado.
            await db.SaveChangesAsync(ct);

            var response = new TenantKeysResponse(tenant.Id, tenant.PublicKey, secretKey);
            if (adminUser is not null)
            {
                var link = await links.SendInviteAsync(adminUser, tenant, TenantRole.Admin, principal.DisplayName, ct);
                response = response with
                {
                    InvitedEmail = adminUser.Email,
                    DevInviteLink = env.IsDevelopment() ? link : null,
                };
            }

            return Results.Created($"/admin/tenants/{tenant.Id}", response);
        }).RequirePlatformAdmin();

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
        }).RequirePlatformAdmin();

        // --- Dentro de una empresa: TenantAccessFilter valida el rol y fija el ITenantContext. ---

        var scoped = admin.MapGroup("/tenants/{tenantId:guid}").AddEndpointFilter<TenantAccessFilter>();

        scoped.MapGet("", (ITenantContext tenant, AdminPrincipal principal) => ToResponse(tenant.RequiredTenant, principal));

        // Pausar o renombrar una empresa es decisión de la plataforma (ej. falta de pago).
        scoped.MapPut("", async (Guid tenantId, UpdateTenantRequest request, AppDbContext db, AdminPrincipal principal, CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(request.Name))
            {
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["name"] = ["El nombre es obligatorio."] });
            }

            var tenant = await db.Tenants.FirstAsync(t => t.Id == tenantId, ct);
            tenant.Name = request.Name.Trim();
            tenant.IsActive = request.IsActive;
            await db.SaveChangesAsync(ct);
            return Results.Ok(ToResponse(tenant, principal));
        }).RequirePlatformAdmin();

        // Borra la empresa y todo lo suyo (conversaciones, conocimiento, canales, equipo) en cascada.
        // Los usuarios se conservan: pueden pertenecer a otras empresas.
        scoped.MapDelete("", async (Guid tenantId, AppDbContext db, CancellationToken ct) =>
        {
            await db.Tenants.Where(t => t.Id == tenantId).ExecuteDeleteAsync(ct);
            return Results.NoContent();
        }).RequirePlatformAdmin();

        scoped.MapPut("/config", async (Guid tenantId, TenantConfig config, AppDbContext db, AdminPrincipal principal, CancellationToken ct) =>
        {
            var errors = TenantConfigValidator.Validate(config);
            if (errors.Count > 0)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["config"] = [.. errors] });
            }

            var tenant = await db.Tenants.FirstAsync(t => t.Id == tenantId, ct);
            tenant.Config = config;
            await db.SaveChangesAsync(ct);
            return Results.Ok(ToResponse(tenant, principal));
        }).RequireTenantAdmin();

        scoped.MapPut("/tools-secret", async (Guid tenantId, UpdateToolsSecretRequest request, AppDbContext db, CancellationToken ct) =>
        {
            var tenant = await db.Tenants.FirstAsync(t => t.Id == tenantId, ct);
            tenant.ToolsSecret = string.IsNullOrWhiteSpace(request.ToolsSecret) ? null : request.ToolsSecret;
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        }).RequireTenantAdmin();

        scoped.MapPost("/keys/rotate", async (Guid tenantId, AppDbContext db, CancellationToken ct) =>
        {
            var tenant = await db.Tenants.FirstAsync(t => t.Id == tenantId, ct);
            var secretKey = ApiKeys.NewSecretKey();
            tenant.PublicKey = ApiKeys.NewPublicKey();
            tenant.SecretKeyHash = ApiKeys.Hash(secretKey);
            await db.SaveChangesAsync(ct);
            return Results.Ok(new TenantKeysResponse(tenant.Id, tenant.PublicKey, secretKey));
        }).RequireTenantAdmin();

        // --- Conocimiento (administradores de la empresa) ---

        scoped.MapPost("/knowledge", async (IngestKnowledgeRequest request, IKnowledgeBase knowledge, CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(request.Title) || string.IsNullOrWhiteSpace(request.Content))
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["content"] = ["title y content son obligatorios."],
                });
            }

            return await Ingest(knowledge, request.Title.Trim(), request.Content, request.Source, ct);
        }).RequireTenantAdmin();

        scoped.MapPost("/knowledge/upload", async (IFormFile file, [FromForm] string? title, IKnowledgeBase knowledge, CancellationToken ct) =>
        {
            if (file.Length == 0 || file.Length > MaxUploadBytes)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["file"] = [$"El archivo debe pesar entre 1 byte y {MaxUploadBytes / 1024 / 1024} MB."],
                });
            }

            if (!DocumentTextExtractor.IsSupported(file.FileName))
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["file"] = [$"Formato no soportado. Usa: {string.Join(", ", DocumentTextExtractor.SupportedExtensions)}."],
                });
            }

            string text;
            try
            {
                await using var stream = file.OpenReadStream();
                text = await DocumentTextExtractor.ExtractAsync(stream, file.FileName, ct);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                return Results.Problem($"No se pudo leer el archivo: {ex.Message}", statusCode: StatusCodes.Status422UnprocessableEntity);
            }

            if (string.IsNullOrWhiteSpace(text))
            {
                return Results.Problem(
                    "El archivo no tiene texto que se pueda leer. Si es un PDF escaneado (imagen), conviértelo a texto primero.",
                    statusCode: StatusCodes.Status422UnprocessableEntity);
            }

            var documentTitle = string.IsNullOrWhiteSpace(title) ? Path.GetFileNameWithoutExtension(file.FileName) : title.Trim();
            return await Ingest(knowledge, documentTitle, text, file.FileName, ct);
        }).DisableAntiforgery().RequireTenantAdmin();

        scoped.MapGet("/knowledge", async (AppDbContext db, CancellationToken ct) =>
            await db.KnowledgeDocuments.AsNoTracking().OrderByDescending(d => d.CreatedAt).ToListAsync(ct))
            .RequireTenantAdmin();

        scoped.MapGet("/knowledge/{documentId:guid}", async (Guid documentId, AppDbContext db, CancellationToken ct) =>
        {
            var document = await db.KnowledgeDocuments.AsNoTracking().FirstOrDefaultAsync(d => d.Id == documentId, ct);
            if (document is null)
            {
                return Results.NotFound();
            }

            var chunks = await db.KnowledgeChunks.AsNoTracking()
                .Where(c => c.DocumentId == documentId)
                .OrderBy(c => c.Index)
                .Select(c => new KnowledgeChunkDto(c.Index, c.Content))
                .ToListAsync(ct);

            return Results.Ok(new KnowledgeDocumentDetail(document, chunks));
        }).RequireTenantAdmin();

        // Corregir a mano un fragmento (ej. texto mal leído de un PDF). Se recalcula su embedding.
        scoped.MapPut("/knowledge/{documentId:guid}/chunks/{index:int}", async (
            Guid documentId,
            int index,
            UpdateChunkRequest request,
            IKnowledgeBase knowledge,
            CancellationToken ct) =>
        {
            var content = request.Content?.Trim() ?? "";
            if (content.Length == 0 || content.Length > MaxChunkChars)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["content"] = [$"El fragmento debe tener entre 1 y {MaxChunkChars} caracteres."],
                });
            }

            return await knowledge.UpdateChunkAsync(documentId, index, content, ct)
                ? Results.Ok(new KnowledgeChunkDto(index, content))
                : Results.NotFound();
        }).RequireTenantAdmin();

        scoped.MapDelete("/knowledge/{documentId:guid}", async (Guid documentId, AppDbContext db, CancellationToken ct) =>
        {
            var deleted = await db.KnowledgeDocuments.Where(d => d.Id == documentId).ExecuteDeleteAsync(ct);
            return deleted > 0 ? Results.NoContent() : Results.NotFound();
        }).RequireTenantAdmin();

        // --- Conversaciones (cualquier miembro de la empresa) ---

        scoped.MapGet("/conversations", async (ConversationStatus? status, AppDbContext db, CancellationToken ct) =>
        {
            // Sin filtro: solo las activas. Las cerradas viven en el historial (/history).
            var query = db.Conversations.AsNoTracking();
            query = status is not null
                ? query.Where(c => c.Status == status)
                : query.Where(c => c.Status != ConversationStatus.Closed);

            return await query
                .OrderByDescending(c => c.UpdatedAt)
                .Take(100)
                .Select(SummaryProjection)
                .ToListAsync(ct);
        });

        scoped.MapGet("/conversations/{conversationId:guid}", async (Guid conversationId, AppDbContext db, CancellationToken ct) =>
            await db.Conversations.AsNoTracking().Where(c => c.Id == conversationId).Select(SummaryProjection).FirstOrDefaultAsync(ct)
                is { } summary
                ? Results.Ok(summary)
                : Results.NotFound());

        scoped.MapGet("/conversations/{conversationId:guid}/messages", async (Guid conversationId, IConversationStore store, CancellationToken ct) =>
            (await store.GetRecentMessagesAsync(conversationId, 200, ct)).Select(m =>
                new AdminMessageDto(m.Role, m.Content, m.CreatedAt, m.AuthorName, m.DeliveryError)));

        scoped.MapPut("/conversations/{conversationId:guid}/status", async (
            Guid conversationId,
            UpdateConversationStatusRequest request,
            IConversationStore store,
            CancellationToken ct) =>
        {
            var conversation = await store.GetAsync(conversationId, ct);
            if (conversation is null)
            {
                return Results.NotFound();
            }

            await store.SetStatusAsync(conversation, request.Status, ct);
            return Results.NoContent();
        });

        // Una persona del equipo responde. Se entrega en el canal de la conversación (widget o WhatsApp).
        scoped.MapPost("/conversations/{conversationId:guid}/reply", async (
            Guid conversationId,
            HumanReplyRequest request,
            HumanReplyService replies,
            AdminPrincipal principal,
            CancellationToken ct) =>
        {
            var message = request.Message?.Trim() ?? "";
            if (message.Length == 0 || message.Length > HumanReplyService.MaxLength)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["message"] = ["Escribe una respuesta de hasta 4000 caracteres."] });
            }

            try
            {
                var result = await replies.ReplyAsync(conversationId, message, principal.DisplayName, ct);
                return Results.Ok(result);
            }
            catch (ConversationNotFoundException)
            {
                return Results.NotFound();
            }
        });

        // Chat de prueba desde el panel: usa el mismo agente, en conversaciones del canal "prueba".
        scoped.MapPost("/playground", async (
            PlaygroundRequest request,
            IConversationStore store,
            AgentService agent,
            CancellationToken ct) =>
        {
            var message = request.Message?.Trim() ?? "";
            if (message.Length == 0)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["message"] = ["Escribe un mensaje."] });
            }

            var conversationId = request.ConversationId
                ?? (await store.CreateAsync(ChannelNames.Test, "panel", ct)).Id;

            try
            {
                var reply = await agent.HandleMessageAsync(conversationId, message, request.EndUserToken, ct);
                return Results.Ok(new PlaygroundResponse(conversationId, reply.Reply, reply.Escalated, reply.Sources));
            }
            catch (ConversationNotFoundException)
            {
                return Results.NotFound();
            }
        }).RequireTenantAdmin();

        scoped.MapTeamEndpoints();
        scoped.MapHistoryEndpoints();
        scoped.MapChannelAdminEndpoints();

        return app;
    }

    internal static readonly System.Linq.Expressions.Expression<Func<Conversation, ConversationSummary>> SummaryProjection = c =>
        new ConversationSummary(
            c.Id,
            c.Channel,
            c.ExternalUserId,
            c.ContactName,
            c.Status,
            c.CreatedAt,
            c.UpdatedAt,
            c.Messages.Count,
            c.Messages.OrderByDescending(m => m.CreatedAt).Select(m => m.Content).FirstOrDefault());

    private const long MaxUploadBytes = 10 * 1024 * 1024;

    /// <summary>Al cargar se corta en ~1200; se deja margen para que una corrección pueda crecer.</summary>
    private const int MaxChunkChars = 4000;

    private static async Task<IResult> Ingest(IKnowledgeBase knowledge, string title, string content, string? source, CancellationToken ct)
    {
        try
        {
            var document = await knowledge.IngestAsync(title, content, source, ct);
            return Results.Created($"/admin/tenants/{document.TenantId}/knowledge/{document.Id}", document);
        }
        catch (ArgumentException ex)
        {
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["content"] = [ex.Message] });
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // Normalmente: el proveedor de embeddings falló (clave, cuota o límite por minuto).
            return Results.Problem(
                $"No se pudo procesar el documento con el proveedor de IA: {ex.GetBaseException().Message}",
                statusCode: StatusCodes.Status502BadGateway);
        }
    }

    internal static TenantResponse ToResponse(Tenant t, AdminPrincipal principal) =>
        new(t.Id, t.Slug, t.Name, t.PublicKey, t.IsActive, !string.IsNullOrEmpty(t.ToolsSecret), t.Config, t.CreatedAt,
            Role: principal.RoleIn(t.Id) ?? TenantRole.Agent);

    [GeneratedRegex("^[a-z0-9-]{3,50}$")]
    private static partial Regex SlugFormat();
}

/// <summary>
/// Valida que quien llama sea miembro de la empresa de la ruta con el rol que pide el endpoint
/// (<see cref="RequiresTenantRole"/>) y fija el ITenantContext para que apliquen los filtros por empresa.
/// Si no es miembro responde 404, para no revelar qué empresas existen.
/// </summary>
public sealed class TenantAccessFilter(AppDbContext db, ITenantContext tenantContext, AdminPrincipal principal) : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var http = context.HttpContext;
        if (!Guid.TryParse(http.GetRouteValue("tenantId")?.ToString(), out var tenantId))
        {
            return Results.NotFound();
        }

        var role = principal.RoleIn(tenantId);
        if (role is null)
        {
            return Results.NotFound();
        }

        var required = http.GetEndpoint()?.Metadata.GetMetadata<RequiresTenantRole>()?.Role ?? TenantRole.Agent;
        if (role < required)
        {
            return Results.Problem("Tu rol en esta empresa no permite hacer esto. Pídeselo a un administrador.", statusCode: StatusCodes.Status403Forbidden);
        }

        var tenant = await db.Tenants.AsNoTracking().FirstOrDefaultAsync(t => t.Id == tenantId, http.RequestAborted);
        if (tenant is null)
        {
            return Results.NotFound();
        }

        tenantContext.Set(tenant);
        return await next(context);
    }
}
