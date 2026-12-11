using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Lobolune.Core.Domain;
using Lobolune.Infrastructure.Persistence;
using Lobolune.Infrastructure.Tenancy;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Lobolune.Api.Tests;

[Collection("api")]
public class MagicLinkTests(LoboluneFactory factory)
{
    [Fact]
    public async Task MagicLink_ExistingMember_GetsSession()
    {
        var email = TestData.NewEmail();
        await TestData.CreateUserAsync(factory.Services, email);
        var client = factory.CreatePanelClient();
        (await client.PostAsJsonAsync("/auth/login-link", new { email })).EnsureSuccessStatusCode();
        var token = factory.Emails.LastTokenFor(email);
        var verify = await client.PostAsJsonAsync("/auth/verify", new { token });
        Assert.Equal(HttpStatusCode.OK, verify.StatusCode);
        Assert.Equal("Login", (await verify.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("purpose").GetString());
        var me = await client.GetFromJsonAsync<JsonElement>("/auth/me");
        Assert.Equal(email, me.GetProperty("user").GetProperty("email").GetString());
    }

    [Fact]
    public async Task Verify_InviteToken_ReturnsInvitePurpose()
    {
        var owner = await TestData.CreateUserAsync(factory.Services, TestData.NewEmail());
        Guid tenantId;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            tenantId = await db.TenantMembers.Where(m => m.UserId == owner.Id).Select(m => m.TenantId).SingleAsync();
        }

        var email = TestData.NewEmail();
        var admin = factory.CreateClient();
        admin.DefaultRequestHeaders.Add("X-Admin-Key", "test-admin-key");
        var invite = await admin.PostAsJsonAsync($"/admin/tenants/{tenantId}/members", new { email, name = "Nueva", role = "Agent" });
        Assert.Equal(HttpStatusCode.Created, invite.StatusCode);

        var client = factory.CreatePanelClient();
        var token = factory.Emails.LastTokenFor(email);
        var verify = await client.PostAsJsonAsync("/auth/verify", new { token });
        Assert.Equal(HttpStatusCode.OK, verify.StatusCode);
        Assert.Equal("Invite", (await verify.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("purpose").GetString());
    }

    private async Task<string> InsertTokenAsync(Guid userId, LoginTokenPurpose purpose)
    {
        var token = ApiKeys.RandomToken(32);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.LoginTokens.Add(new LoginToken
        {
            UserId = userId,
            TokenHash = ApiKeys.Hash(token),
            Purpose = purpose,
            ExpiresAt = DateTimeOffset.UtcNow.AddMinutes(20),
        });
        await db.SaveChangesAsync();
        return token;
    }

    [Fact]
    public async Task Verify_SameTokenTwice_SecondFails()
    {
        var user = await TestData.CreateUserAsync(factory.Services, TestData.NewEmail());
        var token = await InsertTokenAsync(user.Id, LoginTokenPurpose.Login);
        var client = factory.CreatePanelClient();
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsJsonAsync("/auth/verify", new { token })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/auth/verify", new { token })).StatusCode);
    }

    [Fact]
    public async Task Verify_ResetToken_NotConsumed()
    {
        var user = await TestData.CreateUserAsync(factory.Services, TestData.NewEmail());
        var token = await InsertTokenAsync(user.Id, LoginTokenPurpose.PasswordReset);
        var client = factory.CreatePanelClient();
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/auth/verify", new { token })).StatusCode);

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var hash = ApiKeys.Hash(token);
        Assert.Null((await db.LoginTokens.AsNoTracking().SingleAsync(t => t.TokenHash == hash)).UsedAt);
    }

    [Fact]
    public async Task Verify_UserWithoutAccess_Rejected()
    {
        var user = await TestData.CreateUserAsync(factory.Services, TestData.NewEmail(), withMembership: false);
        var token = await InsertTokenAsync(user.Id, LoginTokenPurpose.Login);
        var client = factory.CreatePanelClient();
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/auth/verify", new { token })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/auth/me")).StatusCode);
    }

    [Fact]
    public async Task Verify_ResetToken_Rejected()
    {
        var email = TestData.NewEmail();
        var user = await TestData.CreateUserAsync(factory.Services, email);
        var token = ApiKeys.RandomToken(32);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.LoginTokens.Add(new LoginToken
            {
                UserId = user.Id,
                TokenHash = ApiKeys.Hash(token),
                Purpose = LoginTokenPurpose.PasswordReset,
                ExpiresAt = DateTimeOffset.UtcNow.AddMinutes(20),
            });
            await db.SaveChangesAsync();
        }

        var client = factory.CreatePanelClient();
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/auth/verify", new { token })).StatusCode);
    }
}

[CollectionDefinition("api")]
public class ApiCollection : ICollectionFixture<LoboluneFactory>;
