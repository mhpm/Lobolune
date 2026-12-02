using System.Text.Json.Serialization;
using Lobolune.Api;
using Lobolune.Api.Development;
using Lobolune.Api.Endpoints;
using Lobolune.Api.Tenancy;
using Lobolune.Core.Agent;
using Lobolune.Infrastructure;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddLoboluneInfrastructure(builder.Configuration);
builder.Services.AddScoped<AgentService>();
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

app.UseExceptionHandler();
app.UseStatusCodePages();
app.UseStaticFiles();
app.UseCors();
app.UseMiddleware<TenantResolutionMiddleware>();
app.UseRateLimiter();

app.MapGet("/", () => Results.Redirect(app.Environment.IsDevelopment() ? "/demo.html" : "/health"));
app.MapGet("/health", () => Results.Ok(new { status = "ok" }));
app.MapPublicApi();
app.MapAdminApi();

if (app.Environment.IsDevelopment())
{
    app.MapMockErp();
}

app.Run();
