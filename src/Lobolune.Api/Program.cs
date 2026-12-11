using System.Text.Json.Serialization;
using Lobolune.Api;
using Lobolune.Api.Auth;
using Lobolune.Api.Channels;
using Lobolune.Api.Development;
using Lobolune.Api.Endpoints;
using Lobolune.Api.Tenancy;
using Lobolune.Core.Agent;
using Lobolune.Core.Domain;
using Lobolune.Infrastructure;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddLoboluneInfrastructure(builder.Configuration);
builder.Services.AddScoped<AgentService>();
builder.Services.AddScoped<HumanReplyService>();
builder.Services.AddScoped<AdminPrincipal>();
builder.Services.AddScoped<LoginLinks>();
builder.Services.AddScoped<UserSessions>();
builder.Services.AddSingleton<Passwords>();
builder.Services.AddLoboluneExternalAuth(builder.Configuration);
builder.Services.AddSingleton<InboundMessageQueue>();
builder.Services.AddHostedService<InboundMessageWorker>();
if (builder.Environment.IsDevelopment())
{
    builder.Services.AddSingleton<MockWhatsApp>();
}
builder.Services.AddLoboluneRateLimiting(builder.Configuration);
builder.Services.AddProblemDetails();
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.Converters.Add(new JsonStringEnumConverter()));

// El widget se embebe en dominios de los clientes. CORS deja pasar cualquier origen y
// TenantResolutionMiddleware valida que el origen esté permitido para esa clave pública.
builder.Services.AddCors(o => o.AddDefaultPolicy(p => p
    .SetIsOriginAllowed(_ => true)
    .WithHeaders("Content-Type", TenantResolutionMiddleware.ApiKeyHeader, PublicEndpoints.EndUserTokenHeader)
    .WithMethods("GET", "POST")));

var app = builder.Build();

await DatabaseInitializer.InitializeAsync(app.Services, seedDemo: app.Environment.IsDevelopment());
await PlatformOwners.EnsureAsync(app.Services, app.Configuration, app.Logger);

if (!app.Environment.IsDevelopment())
{
    if (!string.Equals(app.Configuration["Email:Provider"], "smtp", StringComparison.OrdinalIgnoreCase))
    {
        app.Logger.LogWarning("Email:Provider no es 'smtp': los enlaces de acceso y los avisos solo se escriben en el log. Configura SMTP.");
    }

    if (string.IsNullOrWhiteSpace(app.Configuration["App:PublicBaseUrl"]))
    {
        app.Logger.LogWarning("Falta App:PublicBaseUrl: los enlaces de los correos y la URL del webhook de WhatsApp no serán correctos.");
    }
}

app.UseExceptionHandler();
app.UseStatusCodePages();
app.Use(async (context, next) =>
{
    // Como middleware y no como ruta: el enrutador trata /panel y /panel/ igual y crearía un bucle.
    if (context.Request.Path.Value == "/panel")
    {
        context.Response.Redirect("/panel/");
        return;
    }

    await next();
});
app.UseDefaultFiles(); // /panel/ sirve /panel/index.html (el panel de administración compilado).
app.UseStaticFiles(new StaticFileOptions
{
    // El HTML y widget.js se revalidan siempre; los assets del panel llevan hash en el nombre.
    OnPrepareResponse = ctx =>
    {
        var name = ctx.File.Name;
        if (name.EndsWith(".html", StringComparison.OrdinalIgnoreCase) || name == "widget.js")
        {
            ctx.Context.Response.Headers.CacheControl = "no-cache";
        }
    },
});
app.UseCors();
app.UseMiddleware<TenantResolutionMiddleware>();
app.UseRateLimiter();
// Explícito para fijar su lugar (si no, WebApplication lo pone al principio, antes del manejo de errores).
// Solo atiende las vueltas de Google/Microsoft (/auth/external/{proveedor}/callback); los permisos
// de la API siguen en AdminAuthFilter.
app.UseAuthentication();

app.MapGet("/", () => Results.Redirect("/panel/"));
app.MapGet("/health", () => Results.Ok(new { status = "ok" }));
app.MapPublicApi();
app.MapAuthApi();
app.MapExternalAuthApi();
app.MapAdminApi();
app.MapWhatsAppWebhook();

if (app.Environment.IsDevelopment())
{
    app.MapMockErp();
    app.MapMockWhatsApp();
}

app.Run();

// Lo necesitan las pruebas de integración (WebApplicationFactory<Program>).
public partial class Program;
