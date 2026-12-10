using Lobolune.Core.Abstractions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Testcontainers.PostgreSql;

namespace Lobolune.Api.Tests;

/// <summary>
/// API real sobre un Postgres (pgvector) desechable. Se comparte entre todas las clases de prueba
/// con la colección "api"; cada prueba usa correos únicos para no pisarse.
/// </summary>
public sealed class LoboluneFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    private readonly PostgreSqlContainer _postgres = new PostgreSqlBuilder("pgvector/pgvector:pg17").Build();

    public CapturingEmailSender Emails { get; } = new();

    public async Task InitializeAsync() => await _postgres.StartAsync();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        // UseSetting y no ConfigureAppConfiguration: Program lee la configuración al construir el builder
        // (minimal hosting), antes de que se apliquen los ConfigureAppConfiguration de la fábrica.
        builder.UseSetting("ConnectionStrings:Default", _postgres.GetConnectionString());
        builder.UseSetting("Admin:ApiKey", "test-admin-key");
        // Vacío: PlatformOwners lee el valor escalar y no encuentra ningún correo de dueño.
        builder.UseSetting("Admin:OwnerEmails", "");
        builder.UseSetting("RateLimiting:AuthPermitPerMinute", "1000");
        builder.UseSetting("App:PublicBaseUrl", "http://localhost");
        builder.ConfigureTestServices(services =>
        {
            services.AddSingleton<IEmailSender>(Emails);
        });
    }

    /// <summary>Cliente como el del panel: cabecera X-Lobolune-Panel, cookies y sin seguir redirecciones.</summary>
    public HttpClient CreatePanelClient()
    {
        var client = CreateClient(new WebApplicationFactoryClientOptions
        {
            AllowAutoRedirect = false,
            HandleCookies = true,
        });
        client.DefaultRequestHeaders.Add("X-Lobolune-Panel", "1");
        return client;
    }

    // xunit v2 exige Task; la clase base ya implementa IAsyncDisposable (ValueTask).
    Task IAsyncLifetime.DisposeAsync() => DisposeAsync().AsTask();

    public override async ValueTask DisposeAsync()
    {
        await base.DisposeAsync();
        await _postgres.DisposeAsync();
    }
}
