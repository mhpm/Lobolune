using Microsoft.EntityFrameworkCore;
using Npgsql;
using Lobolune.Core.Abstractions;
using Lobolune.Core.Domain;
using Lobolune.Infrastructure.Persistence;
using Lobolune.Infrastructure.Tenancy;

namespace Lobolune.Api.Development;

public static class DatabaseInitializer
{
    private const string BaselineMigration = "20261202021857_Initial";

    /// <summary>Aplica las migraciones de EF Core pendientes y, en Development, carga los datos de demo.</summary>
    public static async Task InitializeAsync(IServiceProvider services, bool seedDemo)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var logger = scope.ServiceProvider.GetRequiredService<ILoggerFactory>().CreateLogger("DatabaseInitializer");

        await AdoptLegacySchemaAsync(db, logger);
        await db.Database.MigrateAsync();

        // La extensión "vector" pudo crearse recién: recargar tipos para que Npgsql la reconozca.
        await db.Database.OpenConnectionAsync();
        await ((NpgsqlConnection)db.Database.GetDbConnection()).ReloadTypesAsync();
        await db.Database.CloseConnectionAsync();

        if (seedDemo)
        {
            await DemoSeeder.SeedAsync(scope.ServiceProvider);
        }
    }

    /// <summary>
    /// Las bases creadas antes de usar migraciones (con EnsureCreated) ya tienen el esquema de la
    /// migración inicial. Se marca como aplicada para que solo corran las siguientes, sin perder datos.
    /// </summary>
    private static async Task AdoptLegacySchemaAsync(AppDbContext db, ILogger logger)
    {
        await db.Database.OpenConnectionAsync();
        try
        {
            var connection = (NpgsqlConnection)db.Database.GetDbConnection();
            await using var check = new NpgsqlCommand(
                "SELECT to_regclass('public.tenants') IS NOT NULL AND to_regclass('public.\"__EFMigrationsHistory\"') IS NULL",
                connection);
            if (await check.ExecuteScalarAsync() is not true)
            {
                return;
            }

            logger.LogInformation("Base creada sin migraciones: se registra {Migration} como aplicada.", BaselineMigration);
            await using var adopt = new NpgsqlCommand(
                """
                CREATE TABLE "__EFMigrationsHistory" ("MigrationId" varchar(150) PRIMARY KEY, "ProductVersion" varchar(32) NOT NULL);
                INSERT INTO "__EFMigrationsHistory" VALUES (@id, '10.0.15');
                """,
                connection);
            adopt.Parameters.AddWithValue("id", BaselineMigration);
            await adopt.ExecuteNonQueryAsync();
        }
        finally
        {
            await db.Database.CloseConnectionAsync();
        }
    }
}

/// <summary>
/// Solo en Development: crea el tenant "demo" con claves fijas, una tool contra el ERP
/// simulado (/dev/mock-erp) y un documento de FAQ, para probar todo el flujo de punta a punta.
/// </summary>
public static partial class DemoSeeder
{
    public const string DemoToolsSecret = "demo-tools-secret";

    public static async Task SeedAsync(IServiceProvider services)
    {
        var db = services.GetRequiredService<AppDbContext>();
        var configuration = services.GetRequiredService<IConfiguration>();
        var logger = services.GetRequiredService<ILoggerFactory>().CreateLogger("DemoSeeder");

        var publicKey = configuration["Seed:PublicKey"] ?? "pk_demo_local";
        var secretKey = configuration["Seed:SecretKey"] ?? "sk_demo_local";
        var baseUrl = (configuration["Seed:BaseUrl"] ?? "http://localhost:5080").TrimEnd('/');

        var tenant = await db.Tenants.FirstOrDefaultAsync(t => t.Slug == "demo");
        if (tenant is null)
        {
            tenant = new Tenant
            {
                Slug = "demo",
                Name = "ACME ERP (demo)",
                PublicKey = publicKey,
                SecretKeyHash = ApiKeys.Hash(secretKey),
                ToolsSecret = DemoToolsSecret,
                Config = new TenantConfig
                {
                    Persona = new PersonaSettings { AssistantName = "Ana", CompanyName = "ACME ERP" },
                    Rules =
                    [
                        "No compartas datos de un pedido si el usuario no da el número de pedido.",
                        "No prometas fechas de entrega distintas a las que devuelve el sistema.",
                    ],
                    AllowedOrigins = [baseUrl, "http://localhost:3000"],
                    Escalation = new EscalationSettings { AlwaysEscalateTopics = ["reclamos legales", "cancelación de contrato"] },
                    Widget = new WidgetSettings
                    {
                        Title = "Soporte ACME",
                        WelcomeMessage = "¡Hola! Soy Ana, del soporte de ACME ERP. ¿En qué te ayudo?",
                    },
                    Tools =
                    [
                        new ToolDefinition
                        {
                            Name = "consultar_pedido",
                            Description = "Consulta el estado, la transportista y la fecha estimada de entrega de un pedido por su número.",
                            Method = "GET",
                            Url = $"{baseUrl}/dev/mock-erp/orders/{{order_id}}",
                            Auth = ToolAuth.TenantSecret,
                            Parameters = [new ToolParameter { Name = "order_id", Description = "Número de pedido, ej. 4512" }],
                        },
                    ],
                },
            };

            db.Tenants.Add(tenant);
            await db.SaveChangesAsync();
            logger.LogInformation("Tenant demo creado. Clave pública: {PublicKey} | clave secreta: {SecretKey}", publicKey, secretKey);
        }

        await SeedUsersAndChannelsAsync(db, tenant, logger);

        var tenantContext = services.GetRequiredService<ITenantContext>();
        tenantContext.Set(tenant);

        if (await db.KnowledgeDocuments.AnyAsync())
        {
            return;
        }

        try
        {
            var knowledge = services.GetRequiredService<IKnowledgeBase>();
            var faq = await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory, "Development", "demo-faq.md"));
            await knowledge.IngestAsync("Preguntas frecuentes ACME ERP", faq, "demo-faq.md", CancellationToken.None);
        }
        catch (Exception ex)
        {
            logger.LogWarning(
                "No se cargó el FAQ de demo ({Error}). Configura la API key de IA y reinicia, o cárgalo con POST /admin/tenants/{{id}}/knowledge.",
                ex.Message);
        }
    }
}

public static partial class DemoSeeder
{
    public const string OwnerEmail = "dueno@lobolune.local";
    public const string DemoAdminEmail = "admin@acme.local";
    public const string DemoAgentEmail = "agente@acme.local";
    public const string DemoPhoneNumberId = "100200300400";
    public const string DemoWhatsAppSecret = "demo-whatsapp-app-secret";

    /// <summary>Usuarios de prueba (dueño, administrador y agente de la demo) y una conexión de WhatsApp contra el Meta simulado.</summary>
    private static async Task SeedUsersAndChannelsAsync(AppDbContext db, Tenant tenant, ILogger logger)
    {
        if (!await db.Users.AnyAsync())
        {
            var owner = new User { Email = OwnerEmail, Name = "Dueño de Lobolune", IsPlatformAdmin = true };
            var admin = new User { Email = DemoAdminEmail, Name = "Laura (admin ACME)" };
            var agent = new User { Email = DemoAgentEmail, Name = "Marta (soporte ACME)" };
            db.Users.AddRange(owner, admin, agent);
            db.TenantMembers.AddRange(
                new TenantMember { TenantId = tenant.Id, UserId = admin.Id, Role = TenantRole.Admin },
                new TenantMember { TenantId = tenant.Id, UserId = agent.Id, Role = TenantRole.Agent });
            await db.SaveChangesAsync();
            logger.LogInformation("Usuarios de demo: {Owner} (plataforma), {Admin} (admin ACME), {Agent} (agente ACME).",
                OwnerEmail, DemoAdminEmail, DemoAgentEmail);
        }

        if (!await db.ChannelConnections.AnyAsync(c => c.TenantId == tenant.Id))
        {
            db.ChannelConnections.Add(new ChannelConnection
            {
                TenantId = tenant.Id,
                Channel = ChannelNames.WhatsApp,
                ExternalId = DemoPhoneNumberId,
                DisplayName = "+52 55 0000 0000 (simulado)",
                AccessToken = "demo-whatsapp-token",
                AppSecret = DemoWhatsAppSecret,
                VerifyToken = "demo-verify-token",
            });
            await db.SaveChangesAsync();
        }
    }
}

/// <summary>
/// Simula la Graph API de Meta en Development (WhatsApp:GraphBaseUrl apunta aquí): guarda los
/// mensajes que Lobolune "envía" para verlos en GET /dev/mock-whatsapp/sent.
/// </summary>
public sealed class MockWhatsApp
{
    private readonly System.Collections.Concurrent.ConcurrentQueue<object> _sent = new();

    public void Add(object message)
    {
        _sent.Enqueue(message);
        while (_sent.Count > 50 && _sent.TryDequeue(out _))
        {
        }
    }

    public IEnumerable<object> Sent => _sent.ToArray();
}

public static class MockWhatsAppEndpoints
{
    public static IEndpointRouteBuilder MapMockWhatsApp(this IEndpointRouteBuilder app)
    {
        app.MapPost("/dev/mock-whatsapp/{phoneNumberId}/messages", async (string phoneNumberId, HttpRequest request, MockWhatsApp mock) =>
        {
            if (request.Headers.Authorization.ToString() != "Bearer demo-whatsapp-token")
            {
                return Results.Json(new { error = new { message = "Invalid OAuth access token.", code = 190 } }, statusCode: 401);
            }

            var body = await System.Text.Json.JsonDocument.ParseAsync(request.Body);
            var to = body.RootElement.GetProperty("to").GetString();
            var text = body.RootElement.GetProperty("text").GetProperty("body").GetString();

            // Para probar la regla de 24 horas: el número que termina en 0000 está "fuera de la ventana".
            if (to?.EndsWith("0000") == true)
            {
                return Results.Json(new { error = new { message = "Re-engagement message", code = 131047 } }, statusCode: 400);
            }

            var id = $"wamid.mock{Guid.NewGuid():N}";
            mock.Add(new { id, phoneNumberId, to, text, at = DateTimeOffset.UtcNow });
            return Results.Ok(new { messaging_product = "whatsapp", contacts = new[] { new { input = to, wa_id = to } }, messages = new[] { new { id } } });
        });

        app.MapGet("/dev/mock-whatsapp/sent", (MockWhatsApp mock) => mock.Sent);

        return app;
    }
}

/// <summary>Simula la API de un ERP para probar las tools. Solo en Development.</summary>
public static class MockErpEndpoints
{
    public static IEndpointRouteBuilder MapMockErp(this IEndpointRouteBuilder app)
    {
        app.MapGet("/dev/mock-erp/orders/{orderId}", (string orderId, HttpRequest request) =>
        {
            if (request.Headers.Authorization.ToString() != $"Bearer {DemoSeeder.DemoToolsSecret}")
            {
                return Results.Unauthorized();
            }

            if (!int.TryParse(orderId, out var number) || number >= 9000)
            {
                return Results.NotFound(new { error = $"El pedido {orderId} no existe." });
            }

            var statuses = new[] { "En preparación", "Despachado", "En reparto", "Entregado" };
            return Results.Ok(new
            {
                orderId,
                status = statuses[number % statuses.Length],
                carrier = "Envíos Rápidos",
                estimatedDelivery = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(number % 5)).ToString("yyyy-MM-dd"),
                items = number % 3 + 1,
            });
        });

        return app;
    }
}
