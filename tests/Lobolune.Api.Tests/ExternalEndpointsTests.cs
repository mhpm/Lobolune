using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Lobolune.Api.Auth;
using Lobolune.Core.Domain;
using Lobolune.Infrastructure.Persistence;
using Lobolune.Infrastructure.Tenancy;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;

namespace Lobolune.Api.Tests;

[Collection("api")]
public class ExternalEndpointsTests(LoboluneFactory factory)
{
    private const string Password = "contraseña-larga-123";

    private async Task<(User User, HttpClient Client)> LoggedInAsync()
    {
        var email = TestData.NewEmail();
        var user = await TestData.CreateUserAsync(factory.Services, email, password: Password);
        var client = factory.CreatePanelClient();
        var r = await client.PostAsJsonAsync("/auth/password-login", new { email, password = Password });
        Assert.Equal(HttpStatusCode.NoContent, r.StatusCode);
        return (user, client);
    }

    private async Task LinkAsync(Guid userId, string provider, string? email)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.ExternalLogins.Add(new ExternalLogin { UserId = userId, Provider = provider, Subject = Guid.NewGuid().ToString("N"), Email = email });
        await db.SaveChangesAsync();
    }

    [Fact]
    public async Task LinkSession_AliveOnlyForThatUsersOpenSession()
    {
        var owner = await TestData.CreateUserAsync(factory.Services, TestData.NewEmail());
        var other = await TestData.CreateUserAsync(factory.Services, TestData.NewEmail());
        var alive = ApiKeys.Hash(ApiKeys.RandomToken(32));
        var expired = ApiKeys.Hash(ApiKeys.RandomToken(32));
        using (var seed = factory.Services.CreateScope())
        {
            var db = seed.ServiceProvider.GetRequiredService<AppDbContext>();
            db.UserSessions.Add(new UserSession { UserId = owner.Id, TokenHash = alive, ExpiresAt = DateTimeOffset.UtcNow.AddDays(1) });
            db.UserSessions.Add(new UserSession { UserId = owner.Id, TokenHash = expired, ExpiresAt = DateTimeOffset.UtcNow.AddMinutes(-1) });
            await db.SaveChangesAsync();
        }

        using var scope = factory.Services.CreateScope();
        var sessions = scope.ServiceProvider.GetRequiredService<UserSessions>();
        Assert.True(await sessions.IsLinkSessionAliveAsync(owner.Id, alive, CancellationToken.None));
        Assert.False(await sessions.IsLinkSessionAliveAsync(other.Id, alive, CancellationToken.None));
        Assert.False(await sessions.IsLinkSessionAliveAsync(owner.Id, expired, CancellationToken.None));
        Assert.False(await sessions.IsLinkSessionAliveAsync(owner.Id, null, CancellationToken.None));

        // Al revocar (p. ej. restablecer la contraseña) el vínculo en curso deja de valer.
        await sessions.RevokeAllAsync(owner.Id, null, CancellationToken.None);
        Assert.False(await sessions.IsLinkSessionAliveAsync(owner.Id, alive, CancellationToken.None));
    }

    [Fact]
    public async Task Providers_NoneConfigured_BothFalse()
    {
        var providers = await factory.CreatePanelClient().GetFromJsonAsync<JsonElement>("/auth/providers");
        Assert.False(providers.GetProperty("google").GetBoolean());
        Assert.False(providers.GetProperty("microsoft").GetBoolean());
    }

    [Fact]
    public async Task Me_IncludesHasPasswordAndExternalLogins()
    {
        var (user, client) = await LoggedInAsync();
        await LinkAsync(user.Id, ExternalProviders.Google, "ana.personal@gmail.com");

        var me = (await client.GetFromJsonAsync<JsonElement>("/auth/me")).GetProperty("user");

        Assert.True(me.GetProperty("hasPassword").GetBoolean());
        var link = Assert.Single(me.GetProperty("externalLogins").EnumerateArray());
        Assert.Equal("google", link.GetProperty("provider").GetString());
        Assert.Equal("ana.personal@gmail.com", link.GetProperty("email").GetString());
    }

    [Fact]
    public async Task Me_WithoutPassword_HasPasswordFalse()
    {
        var email = TestData.NewEmail();
        await TestData.CreateUserAsync(factory.Services, email);
        var client = factory.CreatePanelClient();
        (await client.PostAsJsonAsync("/auth/login-link", new { email })).EnsureSuccessStatusCode();
        (await client.PostAsJsonAsync("/auth/verify", new { token = factory.Emails.LastTokenFor(email) })).EnsureSuccessStatusCode();

        var me = (await client.GetFromJsonAsync<JsonElement>("/auth/me")).GetProperty("user");

        Assert.False(me.GetProperty("hasPassword").GetBoolean());
        Assert.Empty(me.GetProperty("externalLogins").EnumerateArray());
    }

    [Fact]
    public async Task DeleteExternal_RemovesLink()
    {
        var (user, client) = await LoggedInAsync();
        await LinkAsync(user.Id, ExternalProviders.Google, null);
        await LinkAsync(user.Id, ExternalProviders.Microsoft, null);

        var r = await client.DeleteAsync("/auth/external/google");
        Assert.Equal(HttpStatusCode.NoContent, r.StatusCode);

        // Sin vínculo también es 204.
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync("/auth/external/google")).StatusCode);

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var remaining = await db.ExternalLogins.Where(l => l.UserId == user.Id).Select(l => l.Provider).ToListAsync();
        Assert.Equal([ExternalProviders.Microsoft], remaining);
    }

    [Fact]
    public async Task DeleteExternal_WithoutSession_401()
    {
        var r = await factory.CreatePanelClient().DeleteAsync("/auth/external/google");
        Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode);
    }

    [Fact]
    public async Task ExternalLogin_UnknownProvider_404()
    {
        var client = factory.CreatePanelClient();
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/auth/external/facebook/login")).StatusCode);
        // Proveedor conocido pero sin ClientId: tampoco existe.
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/auth/external/google/login")).StatusCode);
    }

    [Fact]
    public async Task Complete_WithoutExternalResult_RedirectsCancelado()
    {
        var r = await factory.CreatePanelClient().GetAsync("/auth/external/complete");
        Assert.Equal(HttpStatusCode.Redirect, r.StatusCode);
        Assert.Equal("/panel/#/?error=cancelado", r.Headers.Location?.OriginalString);
    }

    [Fact]
    public async Task GoogleConfigured_LoginRedirectsWithPublicBaseUrl_AndInviteMentionsIt()
    {
        await using var withGoogle = WithGoogle();
        var client = withGoogle.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

        var providers = await client.GetFromJsonAsync<JsonElement>("/auth/providers");
        Assert.True(providers.GetProperty("google").GetBoolean());
        Assert.False(providers.GetProperty("microsoft").GetBoolean());

        var r = await client.GetAsync("/auth/external/google/login");
        Assert.Equal(HttpStatusCode.Redirect, r.StatusCode);
        var location = r.Headers.Location!;
        Assert.Equal("accounts.google.com", location.Host);
        var query = Microsoft.AspNetCore.WebUtilities.QueryHelpers.ParseQuery(location.Query);
        Assert.Equal("https://lobolune.example/auth/external/google/callback", query["redirect_uri"].ToString());
        Assert.Equal("client-id-de-prueba", query["client_id"].ToString());
        Assert.Contains("email", query["scope"].ToString().Split(' '));

        // La invitación menciona solo los proveedores configurados.
        var email = TestData.NewEmail();
        var user = await TestData.CreateUserAsync(withGoogle.Services, email);
        using (var scope = withGoogle.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var tenant = await db.TenantMembers.Where(m => m.UserId == user.Id).Join(db.Tenants, m => m.TenantId, t => t.Id, (m, t) => t).SingleAsync();
            await scope.ServiceProvider.GetRequiredService<LoginLinks>()
                .SendInviteAsync(user, tenant, TenantRole.Agent, "Equipo", CancellationToken.None);
        }

        var invite = factory.Emails.Sent.Last(m => m.To == email);
        Assert.Contains("o usa Google con este mismo correo", invite.Text);
        Assert.DoesNotContain("Microsoft", invite.Text);
    }

    [Fact]
    public async Task GoogleConfigured_CallbackWithoutState_RedirectsCancelado()
    {
        await using var withGoogle = WithGoogle();
        var client = withGoogle.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

        // Lo atiende el handler (UseAuthentication en el pipeline) y OnRemoteFailure lo manda al panel.
        var r = await client.GetAsync("/auth/external/google/callback?code=x&state=y");
        Assert.Equal(HttpStatusCode.Redirect, r.StatusCode);
        Assert.Equal("/panel/#/?error=cancelado", r.Headers.Location?.OriginalString);
    }

    [Fact]
    public async Task GoogleConfigured_Link_NeedsUserSession()
    {
        await using var withGoogle = WithGoogle();

        var withKey = withGoogle.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        withKey.DefaultRequestHeaders.Add(AdminAuthFilter.AdminKeyHeader, "test-admin-key");
        Assert.Equal(HttpStatusCode.BadRequest, (await withKey.GetAsync("/auth/external/google/link")).StatusCode);

        var anonymous = withGoogle.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/auth/external/google/link")).StatusCode);

        var email = TestData.NewEmail();
        await TestData.CreateUserAsync(withGoogle.Services, email, password: Password);
        var client = withGoogle.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false, HandleCookies = true });
        client.DefaultRequestHeaders.Add("X-Lobolune-Panel", "1");
        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsJsonAsync("/auth/password-login", new { email, password = Password })).StatusCode);

        var r = await client.GetAsync("/auth/external/google/link");
        Assert.Equal(HttpStatusCode.Redirect, r.StatusCode);
        Assert.Equal("accounts.google.com", r.Headers.Location?.Host);
    }

    [Fact]
    public async Task MicrosoftConfigured_LoginRedirectsWithPublicBaseUrl()
    {
        // Metadatos fijos: la prueba no descarga el documento de Microsoft.
        var metadata = new OpenIdConnectConfiguration
        {
            AuthorizationEndpoint = "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
            TokenEndpoint = "https://login.microsoftonline.com/common/oauth2/v2.0/token",
        };
        await using var withMicrosoft = factory.WithWebHostBuilder(b =>
        {
            b.UseSetting("App:PublicBaseUrl", "https://lobolune.example");
            b.UseSetting("Auth:Microsoft:ClientId", "client-id-de-prueba");
            b.UseSetting("Auth:Microsoft:ClientSecret", "secreto-de-prueba");
            b.ConfigureTestServices(services => services.PostConfigure<OpenIdConnectOptions>(ExternalProviders.Microsoft, o =>
            {
                o.Configuration = metadata;
                o.ConfigurationManager = new StaticConfigurationManager<OpenIdConnectConfiguration>(metadata);
            }));
        });
        var client = withMicrosoft.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

        var providers = await client.GetFromJsonAsync<JsonElement>("/auth/providers");
        Assert.False(providers.GetProperty("google").GetBoolean());
        Assert.True(providers.GetProperty("microsoft").GetBoolean());

        var r = await client.GetAsync("/auth/external/microsoft/login");
        Assert.Equal(HttpStatusCode.Redirect, r.StatusCode);
        var location = r.Headers.Location!;
        Assert.Equal("login.microsoftonline.com", location.Host);
        var query = Microsoft.AspNetCore.WebUtilities.QueryHelpers.ParseQuery(location.Query);
        Assert.Equal("https://lobolune.example/auth/external/microsoft/callback", query["redirect_uri"].ToString());
        Assert.Equal("code", query["response_type"].ToString());
        Assert.Equal(["openid", "email", "profile"], query["scope"].ToString().Split(' '));
    }

    [Fact]
    public async Task Invite_NoProvidersConfigured_NoProviderPhrase()
    {
        var email = TestData.NewEmail();
        var user = await TestData.CreateUserAsync(factory.Services, email);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var tenant = await db.TenantMembers.Where(m => m.UserId == user.Id).Join(db.Tenants, m => m.TenantId, t => t.Id, (m, t) => t).SingleAsync();
            await scope.ServiceProvider.GetRequiredService<LoginLinks>()
                .SendInviteAsync(user, tenant, TenantRole.Agent, "Equipo", CancellationToken.None);
        }

        var invite = factory.Emails.Sent.Last(m => m.To == email);
        Assert.Contains("crea tu contraseña", invite.Text);
        Assert.DoesNotContain("con este mismo correo", invite.Text);
    }

    /// <summary>La misma API con Google configurado (credenciales de mentira: nunca se llama a Google).</summary>
    private WebApplicationFactory<Program> WithGoogle() => factory.WithWebHostBuilder(b =>
    {
        b.UseSetting("App:PublicBaseUrl", "https://lobolune.example");
        b.UseSetting("Auth:Google:ClientId", "client-id-de-prueba");
        b.UseSetting("Auth:Google:ClientSecret", "secreto-de-prueba");
    });
}
