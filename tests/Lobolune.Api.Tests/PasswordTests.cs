using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Lobolune.Api.Auth;
using Lobolune.Core.Domain;
using Lobolune.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;

namespace Lobolune.Api.Tests;

[Collection("api")]
public class PasswordTests(LoboluneFactory factory)
{
    private const string Good = "contraseña-larga-123";
    private const string Generic = "Correo o contraseña incorrectos.";

    private static async Task<string?> DetailAsync(HttpResponseMessage r) =>
        (await r.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("detail").GetString();

    private async Task<(string Email, HttpClient Client)> LoggedInAsync(string password = Good)
    {
        var email = TestData.NewEmail();
        await TestData.CreateUserAsync(factory.Services, email, password: password);
        var client = factory.CreatePanelClient();
        var r = await client.PostAsJsonAsync("/auth/password-login", new { email, password });
        Assert.Equal(HttpStatusCode.NoContent, r.StatusCode);
        return (email, client);
    }

    [Fact]
    public async Task PasswordLogin_Correct_StartsSession()
    {
        var (email, client) = await LoggedInAsync();
        var me = await client.GetFromJsonAsync<JsonElement>("/auth/me");
        Assert.Equal(email, me.GetProperty("user").GetProperty("email").GetString());
    }

    [Fact]
    public async Task PasswordLogin_Wrong_GenericError()
    {
        var email = TestData.NewEmail();
        await TestData.CreateUserAsync(factory.Services, email, password: Good);
        var r = await factory.CreatePanelClient().PostAsJsonAsync("/auth/password-login", new { email, password = "otra-cosa-larga" });
        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
        Assert.Equal(Generic, await DetailAsync(r));
    }

    [Fact]
    public async Task PasswordLogin_UnknownEmail_GenericError()
    {
        var r = await factory.CreatePanelClient().PostAsJsonAsync("/auth/password-login", new { email = TestData.NewEmail(), password = Good });
        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
        Assert.Equal(Generic, await DetailAsync(r));
    }

    [Fact]
    public async Task PasswordLogin_UserWithoutAccess_GenericError()
    {
        var email = TestData.NewEmail();
        await TestData.CreateUserAsync(factory.Services, email, withMembership: false, password: Good);
        var r = await factory.CreatePanelClient().PostAsJsonAsync("/auth/password-login", new { email, password = Good });
        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
        Assert.Equal(Generic, await DetailAsync(r));
    }

    [Fact]
    public async Task PasswordLogin_NormalizesEmail()
    {
        var email = TestData.NewEmail();
        await TestData.CreateUserAsync(factory.Services, email, password: Good);
        var r = await factory.CreatePanelClient().PostAsJsonAsync("/auth/password-login", new { email = $"  {email.ToUpperInvariant()} ", password = Good });
        Assert.Equal(HttpStatusCode.NoContent, r.StatusCode);
    }

    [Fact]
    public async Task PasswordLogin_FiveFailures_LocksOut()
    {
        var email = TestData.NewEmail();
        await TestData.CreateUserAsync(factory.Services, email, password: Good);
        var client = factory.CreatePanelClient();
        for (var i = 0; i < 5; i++)
        {
            var bad = await client.PostAsJsonAsync("/auth/password-login", new { email, password = "incorrecta-larga" });
            Assert.Equal(Generic, await DetailAsync(bad));
        }

        var locked = await client.PostAsJsonAsync("/auth/password-login", new { email, password = Good });
        Assert.Equal(HttpStatusCode.BadRequest, locked.StatusCode);
        var detail = await DetailAsync(locked);
        Assert.Equal("Demasiados intentos. Espera 15 minutos o usa '¿Olvidaste tu contraseña?'.", detail);
    }

    [Fact]
    public async Task PasswordLogin_LockoutDoesNotBlockMagicLink()
    {
        var email = TestData.NewEmail();
        await TestData.CreateUserAsync(factory.Services, email, password: Good);
        var client = factory.CreatePanelClient();
        for (var i = 0; i < 6; i++)
        {
            await client.PostAsJsonAsync("/auth/password-login", new { email, password = "incorrecta-larga" });
        }

        (await client.PostAsJsonAsync("/auth/login-link", new { email })).EnsureSuccessStatusCode();
        var token = factory.Emails.LastTokenFor(email);
        var verify = await client.PostAsJsonAsync("/auth/verify", new { token });
        Assert.Equal(HttpStatusCode.OK, verify.StatusCode);
    }

    [Fact]
    public async Task ChangePassword_RequiresCurrent()
    {
        var (_, client) = await LoggedInAsync();
        var r = await client.PostAsJsonAsync("/auth/password", new { password = "nueva-contraseña-123" });
        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
        Assert.Equal("La contraseña actual no es correcta.", await DetailAsync(r));
    }

    [Fact]
    public async Task ChangePassword_TooShort_ValidationError()
    {
        var (_, client) = await LoggedInAsync();
        var r = await client.PostAsJsonAsync("/auth/password", new { currentPassword = Good, password = "123456789" });
        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
        var errors = (await r.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errors");
        Assert.Contains("al menos 10", errors.GetProperty("password")[0].GetString());
    }

    [Fact]
    public async Task ChangePassword_RevokesOtherSessions()
    {
        var (email, a) = await LoggedInAsync();
        var b = factory.CreatePanelClient();
        (await b.PostAsJsonAsync("/auth/password-login", new { email, password = Good })).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.OK, (await b.GetAsync("/auth/me")).StatusCode);

        var change = await a.PostAsJsonAsync("/auth/password", new { currentPassword = Good, password = "nueva-contraseña-123" });
        Assert.Equal(HttpStatusCode.NoContent, change.StatusCode);

        Assert.Equal(HttpStatusCode.Unauthorized, (await b.GetAsync("/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await a.GetAsync("/auth/me")).StatusCode);

        var relogin = await factory.CreatePanelClient().PostAsJsonAsync("/auth/password-login", new { email, password = "nueva-contraseña-123" });
        Assert.Equal(HttpStatusCode.NoContent, relogin.StatusCode);
    }

    [Fact]
    public async Task ChangePassword_WithAdminKey_400()
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-Admin-Key", "test-admin-key");
        var r = await client.PostAsJsonAsync("/auth/password", new { password = Good });
        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
        Assert.Contains("clave de administración", await DetailAsync(r));
    }

    [Fact]
    public async Task ChangePassword_WrongCurrent_DoesNotCountForLockout()
    {
        var (email, client) = await LoggedInAsync();
        for (var i = 0; i < 3; i++)
        {
            var r = await client.PostAsJsonAsync("/auth/password", new { currentPassword = "incorrecta-larga", password = "nueva-contraseña-123" });
            Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
        }

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var user = await db.Users.AsNoTracking().SingleAsync(u => u.Email == email);
        Assert.Equal(0, user.FailedLoginCount);
        Assert.Null(user.LockoutEndsAt);
    }

    private static (Passwords Passwords, User User, FakeTimeProvider Time) Unit()
    {
        var time = new FakeTimeProvider(DateTimeOffset.Parse("2026-12-10T10:00:00Z"));
        var passwords = new Passwords(time);
        var user = new User { Email = "u@test.local" };
        passwords.Set(user, Good);
        return (passwords, user, time);
    }

    [Fact]
    public void Check_WhileLocked_DoesNotIncrementOrVerify()
    {
        var (passwords, user, _) = Unit();
        for (var i = 0; i < 5; i++)
        {
            Assert.Equal(PasswordCheck.Wrong, passwords.Check(user, "incorrecta-larga"));
        }

        Assert.Equal(5, user.FailedLoginCount);
        Assert.NotNull(user.LockoutEndsAt);

        Assert.Equal(PasswordCheck.LockedOut, passwords.Check(user, "incorrecta-larga"));
        Assert.Equal(PasswordCheck.LockedOut, passwords.Check(user, Good));
        Assert.Equal(5, user.FailedLoginCount);
    }

    [Fact]
    public void Check_AfterLockoutExpires_CounterRestartsFromZero()
    {
        var (passwords, user, time) = Unit();
        for (var i = 0; i < 5; i++)
        {
            passwords.Check(user, "incorrecta-larga");
        }

        time.Advance(TimeSpan.FromMinutes(15) + TimeSpan.FromSeconds(1));

        Assert.Equal(PasswordCheck.Wrong, passwords.Check(user, "incorrecta-larga"));
        Assert.Equal(1, user.FailedLoginCount);
        Assert.Null(user.LockoutEndsAt);

        Assert.Equal(PasswordCheck.Ok, passwords.Check(user, Good));
        Assert.Equal(0, user.FailedLoginCount);
    }
}
