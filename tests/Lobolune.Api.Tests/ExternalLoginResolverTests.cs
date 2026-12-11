using Lobolune.Api.Auth;
using Lobolune.Core.Domain;
using Lobolune.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Lobolune.Api.Tests;

/// <summary>Resolución de usuario de /auth/external/complete, con identidades simuladas (sin llamar a Google/Microsoft).</summary>
[Collection("api")]
public class ExternalLoginResolverTests(LoboluneFactory factory)
{
    private static ExternalIdentity Google(string? email, bool verified = true, string? subject = null) =>
        new(ExternalProviders.Google, subject ?? Guid.NewGuid().ToString("N"), email, verified);

    private async Task<ExternalLoginResult> ResolveAsync(ExternalIdentity identity, Guid? linkUserId = null)
    {
        using var scope = factory.Services.CreateScope();
        var resolver = scope.ServiceProvider.GetRequiredService<ExternalLoginResolver>();
        return await resolver.ResolveAsync(identity, linkUserId, CancellationToken.None);
    }

    private async Task<List<ExternalLogin>> LinksOfAsync(Guid userId)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.ExternalLogins.AsNoTracking().Where(l => l.UserId == userId).ToListAsync();
    }

    private async Task LinkAsync(Guid userId, string provider, string subject)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.ExternalLogins.Add(new ExternalLogin { UserId = userId, Provider = provider, Subject = subject });
        await db.SaveChangesAsync();
    }

    [Fact]
    public async Task Resolve_FirstLogin_VerifiedEmail_LinksAndReturnsUser()
    {
        var email = TestData.NewEmail();
        var user = await TestData.CreateUserAsync(factory.Services, email);
        var identity = Google(email);

        var result = await ResolveAsync(identity);

        Assert.Null(result.Error);
        Assert.Equal(user.Id, result.User?.Id);
        var link = Assert.Single(await LinksOfAsync(user.Id));
        Assert.Equal(ExternalProviders.Google, link.Provider);
        Assert.Equal(identity.Subject, link.Subject);
        Assert.Equal(email, link.Email);
    }

    [Fact]
    public async Task Resolve_MatchesEmailCaseInsensitively()
    {
        var email = TestData.NewEmail();
        var user = await TestData.CreateUserAsync(factory.Services, email);

        var result = await ResolveAsync(Google(email.ToUpperInvariant()));

        Assert.Null(result.Error);
        Assert.Equal(user.Id, result.User?.Id);
    }

    [Fact]
    public async Task Resolve_UnverifiedEmail_CorreoNoVerificado()
    {
        var email = TestData.NewEmail();
        var user = await TestData.CreateUserAsync(factory.Services, email);

        var result = await ResolveAsync(Google(email, verified: false));

        Assert.Null(result.User);
        Assert.Equal(ExternalLoginErrors.CorreoNoVerificado, result.Error);
        Assert.Empty(await LinksOfAsync(user.Id));
    }

    [Fact]
    public async Task Resolve_UnknownEmail_SinAcceso()
    {
        var result = await ResolveAsync(Google(TestData.NewEmail()));

        Assert.Null(result.User);
        Assert.Equal(ExternalLoginErrors.SinAcceso, result.Error);
    }

    [Fact]
    public async Task Resolve_UserWithoutMembership_SinAccesoAndNoLink()
    {
        var email = TestData.NewEmail();
        var user = await TestData.CreateUserAsync(factory.Services, email, withMembership: false);

        var result = await ResolveAsync(Google(email));

        Assert.Equal(ExternalLoginErrors.SinAcceso, result.Error);
        Assert.Empty(await LinksOfAsync(user.Id));
    }

    [Fact]
    public async Task Resolve_ExistingLink_ReturnsUserEvenIfEmailChanged()
    {
        var user = await TestData.CreateUserAsync(factory.Services, TestData.NewEmail());
        var subject = Guid.NewGuid().ToString("N");
        await LinkAsync(user.Id, ExternalProviders.Google, subject);

        // Otro correo y sin verificar: el vínculo manda, no el correo.
        var result = await ResolveAsync(Google("otro-correo@example.com", verified: false, subject: subject));

        Assert.Null(result.Error);
        Assert.Equal(user.Id, result.User?.Id);
        Assert.NotNull(Assert.Single(await LinksOfAsync(user.Id)).LastUsedAt);
    }

    [Fact]
    public async Task Resolve_ExistingLinkButNoAccess_SinAcceso()
    {
        var user = await TestData.CreateUserAsync(factory.Services, TestData.NewEmail(), withMembership: false);
        var subject = Guid.NewGuid().ToString("N");
        await LinkAsync(user.Id, ExternalProviders.Google, subject);

        var result = await ResolveAsync(Google(user.Email, subject: subject));

        Assert.Null(result.User);
        Assert.Equal(ExternalLoginErrors.SinAcceso, result.Error);
    }

    [Fact]
    public async Task Resolve_Login_UserHasOtherGoogle_ProveedorYaVinculado()
    {
        var email = TestData.NewEmail();
        var user = await TestData.CreateUserAsync(factory.Services, email);
        await LinkAsync(user.Id, ExternalProviders.Google, Guid.NewGuid().ToString("N"));

        var result = await ResolveAsync(Google(email));

        Assert.Equal(ExternalLoginErrors.ProveedorYaVinculado, result.Error);
        Assert.Single(await LinksOfAsync(user.Id));
    }

    [Fact]
    public async Task Resolve_LinkMode_SubjectOwnedByOther_YaVinculada()
    {
        var owner = await TestData.CreateUserAsync(factory.Services, TestData.NewEmail());
        var other = await TestData.CreateUserAsync(factory.Services, TestData.NewEmail());
        var subject = Guid.NewGuid().ToString("N");
        await LinkAsync(owner.Id, ExternalProviders.Google, subject);

        var result = await ResolveAsync(Google(owner.Email, subject: subject), other.Id);

        Assert.Null(result.User);
        Assert.Equal(ExternalLoginErrors.YaVinculada, result.Error);
        Assert.Empty(await LinksOfAsync(other.Id));
    }

    [Fact]
    public async Task Resolve_LinkMode_UserHasOtherGoogle_ProveedorYaVinculado()
    {
        var user = await TestData.CreateUserAsync(factory.Services, TestData.NewEmail());
        var first = Guid.NewGuid().ToString("N");
        await LinkAsync(user.Id, ExternalProviders.Google, first);

        var result = await ResolveAsync(Google(user.Email), user.Id);

        Assert.Null(result.User);
        Assert.Equal(ExternalLoginErrors.ProveedorYaVinculado, result.Error);
        Assert.Equal(first, Assert.Single(await LinksOfAsync(user.Id)).Subject);
    }

    [Fact]
    public async Task Resolve_LinkMode_DifferentEmail_Links()
    {
        var user = await TestData.CreateUserAsync(factory.Services, TestData.NewEmail());
        var identity = Google("personal@example.com", verified: false);

        var result = await ResolveAsync(identity, user.Id);

        Assert.Null(result.Error);
        Assert.Equal(user.Id, result.User?.Id);
        var link = Assert.Single(await LinksOfAsync(user.Id));
        Assert.Equal(identity.Subject, link.Subject);
        Assert.Equal("personal@example.com", link.Email);
    }

    [Fact]
    public async Task Resolve_LinkMode_AlreadyLinkedToSameUser_ReturnsUser()
    {
        var user = await TestData.CreateUserAsync(factory.Services, TestData.NewEmail());
        var subject = Guid.NewGuid().ToString("N");
        await LinkAsync(user.Id, ExternalProviders.Google, subject);

        var result = await ResolveAsync(Google(user.Email, subject: subject), user.Id);

        Assert.Null(result.Error);
        Assert.Equal(user.Id, result.User?.Id);
        Assert.Single(await LinksOfAsync(user.Id));
    }
}
