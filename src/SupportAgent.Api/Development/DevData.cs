using Microsoft.EntityFrameworkCore;
using Npgsql;
using SupportAgent.Core.Abstractions;
using SupportAgent.Core.Domain;
using SupportAgent.Infrastructure.Persistence;
using SupportAgent.Infrastructure.Tenancy;

namespace SupportAgent.Api.Development;

public static class DatabaseInitializer
{
    /// <summary>
    /// Crea el esquema si no existe. Para producción conviene reemplazarlo por migraciones de EF Core.
    /// </summary>
    public static async Task InitializeAsync(IServiceProvider services, bool seedDemo)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        await db.Database.EnsureCreatedAsync();

        // La extensión "vector" pudo crearse recién: recargar tipos para que Npgsql la reconozca.
        await db.Database.OpenConnectionAsync();
        await ((NpgsqlConnection)db.Database.GetDbConnection()).ReloadTypesAsync();
        await db.Database.CloseConnectionAsync();

        if (seedDemo)
        {
            await DemoSeeder.SeedAsync(scope.ServiceProvider);
        }
    }
}

/// <summary>
/// Solo en Development: crea el tenant "demo" con claves fijas, una tool contra el ERP
/// simulado (/dev/mock-erp) y un documento de FAQ, para probar todo el flujo de punta a punta.
/// </summary>
public static class DemoSeeder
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
