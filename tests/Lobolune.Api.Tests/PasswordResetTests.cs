using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Lobolune.Core.Domain;
using Lobolune.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Lobolune.Api.Tests;

[Collection("api")]
public class PasswordResetTests(LoboluneFactory factory)
{
    private const string Old = "contraseña-larga-123";
    private const string New = "nueva-contraseña-456";
    private const string Generic = "Si el correo tiene acceso a Lobolune, te enviamos un enlace para elegir una contraseña nueva.";

    private async Task<(string Email, string Token)> RequestResetAsync(string? password = Old)
    {
        var email = TestData.NewEmail();
        await TestData.CreateUserAsync(factory.Services, email, password: password);
        var r = await factory.CreatePanelClient().PostAsJsonAsync("/auth/password-reset", new { email });
        r.EnsureSuccessStatusCode();
        return (email, factory.Emails.LastTokenFor(email));
    }

    [Fact]
    public async Task Reset_UnknownEmail_SameResponseNoEmail()
    {
        var unknown = TestData.NewEmail();
        var r = await factory.CreatePanelClient().PostAsJsonAsync("/auth/password-reset", new { email = unknown });
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        Assert.Equal(Generic, (await r.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("message").GetString());
        Assert.DoesNotContain(factory.Emails.Sent, m => string.Equals(m.To, unknown, StringComparison.OrdinalIgnoreCase));

        var noAccess = TestData.NewEmail();
        await TestData.CreateUserAsync(factory.Services, noAccess, withMembership: false);
        var r2 = await factory.CreatePanelClient().PostAsJsonAsync("/auth/password-reset", new { email = noAccess });
        Assert.Equal(Generic, (await r2.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("message").GetString());
        Assert.DoesNotContain(factory.Emails.Sent, m => string.Equals(m.To, noAccess, StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public async Task Reset_Confirm_SetsPasswordAndSession()
    {
        var (email, token) = await RequestResetAsync();
        var client = factory.CreatePanelClient();
        var r = await client.PostAsJsonAsync("/auth/password-reset/confirm", new { token, password = New });
        Assert.Equal(HttpStatusCode.NoContent, r.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/auth/me")).StatusCode);

        var login = await factory.CreatePanelClient().PostAsJsonAsync("/auth/password-login", new { email, password = New });
        Assert.Equal(HttpStatusCode.NoContent, login.StatusCode);
        var old = await factory.CreatePanelClient().PostAsJsonAsync("/auth/password-login", new { email, password = Old });
        Assert.Equal(HttpStatusCode.BadRequest, old.StatusCode);
    }

    [Fact]
    public async Task Reset_Confirm_RevokesExistingSessions()
    {
        var email = TestData.NewEmail();
        await TestData.CreateUserAsync(factory.Services, email, password: Old);
        var existing = factory.CreatePanelClient();
        (await existing.PostAsJsonAsync("/auth/password-login", new { email, password = Old })).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.OK, (await existing.GetAsync("/auth/me")).StatusCode);

        (await factory.CreatePanelClient().PostAsJsonAsync("/auth/password-reset", new { email })).EnsureSuccessStatusCode();
        var token = factory.Emails.LastTokenFor(email);
        var fresh = factory.CreatePanelClient();
        Assert.Equal(HttpStatusCode.NoContent, (await fresh.PostAsJsonAsync("/auth/password-reset/confirm", new { token, password = New })).StatusCode);

        Assert.Equal(HttpStatusCode.Unauthorized, (await existing.GetAsync("/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await fresh.GetAsync("/auth/me")).StatusCode);
    }

    [Fact]
    public async Task Reset_Confirm_RemovesExternalLinks()
    {
        var (email, token) = await RequestResetAsync();
        Guid userId;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var user = await db.Users.SingleAsync(u => u.Email == email);
            userId = user.Id;
            db.ExternalLogins.Add(new ExternalLogin { UserId = user.Id, Provider = ExternalProviders.Google, Subject = Guid.NewGuid().ToString("N") });
            db.ExternalLogins.Add(new ExternalLogin { UserId = user.Id, Provider = ExternalProviders.Microsoft, Subject = Guid.NewGuid().ToString("N") });
            await db.SaveChangesAsync();
        }

        var r = await factory.CreatePanelClient().PostAsJsonAsync("/auth/password-reset/confirm", new { token, password = New });
        Assert.Equal(HttpStatusCode.NoContent, r.StatusCode);

        using var check = factory.Services.CreateScope();
        var checkDb = check.ServiceProvider.GetRequiredService<AppDbContext>();
        Assert.Equal(0, await checkDb.ExternalLogins.CountAsync(l => l.UserId == userId));
    }

    [Fact]
    public async Task Reset_Confirm_InvalidatesOtherOpenTokens()
    {
        var (email, first) = await RequestResetAsync();
        (await factory.CreatePanelClient().PostAsJsonAsync("/auth/password-reset", new { email })).EnsureSuccessStatusCode();
        var second = factory.Emails.LastTokenFor(email);
        Assert.NotEqual(first, second);

        var ok = await factory.CreatePanelClient().PostAsJsonAsync("/auth/password-reset/confirm", new { token = second, password = New });
        Assert.Equal(HttpStatusCode.NoContent, ok.StatusCode);

        var stale = await factory.CreatePanelClient().PostAsJsonAsync("/auth/password-reset/confirm", new { token = first, password = "otra-contraseña-789" });
        Assert.Equal(HttpStatusCode.BadRequest, stale.StatusCode);
    }

    [Fact]
    public async Task Reset_Confirm_ClearsLockout()
    {
        var (email, token) = await RequestResetAsync();
        var client = factory.CreatePanelClient();
        for (var i = 0; i < 6; i++)
        {
            await client.PostAsJsonAsync("/auth/password-login", new { email, password = "incorrecta-larga" });
        }

        (await client.PostAsJsonAsync("/auth/password-reset/confirm", new { token, password = New })).EnsureSuccessStatusCode();

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var user = await db.Users.AsNoTracking().SingleAsync(u => u.Email == email);
        Assert.Equal(0, user.FailedLoginCount);
        Assert.Null(user.LockoutEndsAt);
        var login = await factory.CreatePanelClient().PostAsJsonAsync("/auth/password-login", new { email, password = New });
        Assert.Equal(HttpStatusCode.NoContent, login.StatusCode);
    }

    [Fact]
    public async Task Reset_Confirm_ShortPassword_TokenStillValid()
    {
        var (_, token) = await RequestResetAsync();
        var client = factory.CreatePanelClient();
        var bad = await client.PostAsJsonAsync("/auth/password-reset/confirm", new { token, password = "123456789" });
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
        var errors = (await bad.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errors");
        Assert.Contains("al menos 10", errors.GetProperty("password")[0].GetString());

        var ok = await client.PostAsJsonAsync("/auth/password-reset/confirm", new { token, password = New });
        Assert.Equal(HttpStatusCode.NoContent, ok.StatusCode);
    }

    [Fact]
    public async Task Reset_Confirm_PasswordEqualToEmail_Rejected_TokenStillValid()
    {
        var email = $"{Guid.NewGuid():N}@test.local";
        await TestData.CreateUserAsync(factory.Services, email);
        (await factory.CreatePanelClient().PostAsJsonAsync("/auth/password-reset", new { email })).EnsureSuccessStatusCode();
        var token = factory.Emails.LastTokenFor(email);

        var bad = await factory.CreatePanelClient().PostAsJsonAsync("/auth/password-reset/confirm", new { token, password = email.ToUpperInvariant() });
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
        var ok = await factory.CreatePanelClient().PostAsJsonAsync("/auth/password-reset/confirm", new { token, password = New });
        Assert.Equal(HttpStatusCode.NoContent, ok.StatusCode);
    }

    [Fact]
    public async Task ResetConfirm_TokenUsedTwice_Fails()
    {
        var (_, token) = await RequestResetAsync();
        var first = await factory.CreatePanelClient().PostAsJsonAsync("/auth/password-reset/confirm", new { token, password = New });
        Assert.Equal(HttpStatusCode.NoContent, first.StatusCode);
        var second = await factory.CreatePanelClient().PostAsJsonAsync("/auth/password-reset/confirm", new { token, password = "otra-contraseña-789" });
        Assert.Equal(HttpStatusCode.BadRequest, second.StatusCode);
        Assert.Equal("El enlace venció o ya se usó. Pide uno nuevo.",
            (await second.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("detail").GetString());
    }

    [Fact]
    public async Task ResetConfirm_LoginToken_Rejected()
    {
        var email = TestData.NewEmail();
        await TestData.CreateUserAsync(factory.Services, email, password: Old);
        (await factory.CreatePanelClient().PostAsJsonAsync("/auth/login-link", new { email })).EnsureSuccessStatusCode();
        var token = factory.Emails.LastTokenFor(email);

        var r = await factory.CreatePanelClient().PostAsJsonAsync("/auth/password-reset/confirm", new { token, password = New });
        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);

        // El enlace de entrar sigue sirviendo: el rechazo no lo gastó.
        var verify = await factory.CreatePanelClient().PostAsJsonAsync("/auth/verify", new { token });
        Assert.Equal(HttpStatusCode.OK, verify.StatusCode);
    }
}
