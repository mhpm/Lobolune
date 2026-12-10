using Lobolune.Core.Domain;
using Lobolune.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Lobolune.Api.Tests;

[Collection("api")]
public class SchemaTests(LoboluneFactory factory)
{
    [Fact]
    public async Task ExternalLogin_SameProviderSubjectTwice_Throws()
    {
        var a = await TestData.CreateUserAsync(factory.Services, TestData.NewEmail());
        var b = await TestData.CreateUserAsync(factory.Services, TestData.NewEmail());
        var subject = $"sub-{Guid.NewGuid():N}";

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.ExternalLogins.Add(new ExternalLogin { UserId = a.Id, Provider = ExternalProviders.Google, Subject = subject });
        await db.SaveChangesAsync();

        db.ExternalLogins.Add(new ExternalLogin { UserId = b.Id, Provider = ExternalProviders.Google, Subject = subject });
        await Assert.ThrowsAsync<DbUpdateException>(() => db.SaveChangesAsync());
    }

    [Fact]
    public async Task LoginToken_DefaultsToLoginPurpose()
    {
        var user = await TestData.CreateUserAsync(factory.Services, TestData.NewEmail());
        var id = Guid.NewGuid();

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.LoginTokens.Add(new LoginToken
            {
                Id = id,
                UserId = user.Id,
                TokenHash = Guid.NewGuid().ToString("N"),
                ExpiresAt = DateTimeOffset.UtcNow.AddMinutes(10),
            });
            await db.SaveChangesAsync();
        }

        using var readScope = factory.Services.CreateScope();
        var readDb = readScope.ServiceProvider.GetRequiredService<AppDbContext>();
        var token = await readDb.LoginTokens.AsNoTracking().SingleAsync(t => t.Id == id);
        Assert.Equal(LoginTokenPurpose.Login, token.Purpose);
    }
}
