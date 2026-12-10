using System.Security.Claims;
using Lobolune.Api.Auth;
using Lobolune.Core.Domain;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace Lobolune.Api.Tests;

/// <summary>Lectura de la identidad que devuelven Google y Microsoft, con principals construidos a mano.</summary>
public class ExternalIdentityTests
{
    private const string PersonalTenant = "9188040d-6c67-4c5b-b112-36a304b66dad";
    private const string WorkTenant = "72f988bf-86f1-41af-91ab-2d7cd011db47";

    private static ClaimsPrincipal Principal(params (string Type, string Value)[] claims) =>
        new(new ClaimsIdentity(claims.Select(c => new Claim(c.Type, c.Value)), "External"));

    [Fact]
    public void FromPrincipal_Google_VerifiedEmail()
    {
        // El handler de Google convierte el booleano JSON con ToString(): llega "True".
        var identity = ExternalIdentity.FromPrincipal(ExternalProviders.Google, Principal(
            (ClaimTypes.NameIdentifier, "1081234567890"),
            (ClaimTypes.Email, " Ana@Example.com "),
            ("email_verified", "True")));

        Assert.NotNull(identity);
        Assert.Equal(ExternalProviders.Google, identity.Provider);
        Assert.Equal("1081234567890", identity.Subject);
        Assert.Equal("ana@example.com", identity.Email);
        Assert.True(identity.EmailVerified);
    }

    [Fact]
    public void FromPrincipal_Google_WithoutEmailVerified_NotVerified()
    {
        var identity = ExternalIdentity.FromPrincipal(ExternalProviders.Google, Principal(
            (ClaimTypes.NameIdentifier, "1081234567890"),
            (ClaimTypes.Email, "ana@example.com")));

        Assert.NotNull(identity);
        Assert.False(identity.EmailVerified);
    }

    [Fact]
    public void FromPrincipal_WithoutSubject_Null()
    {
        Assert.Null(ExternalIdentity.FromPrincipal(ExternalProviders.Google, Principal((ClaimTypes.Email, "ana@example.com"))));
        Assert.Null(ExternalIdentity.FromPrincipal(ExternalProviders.Microsoft, Principal(("tid", WorkTenant), ("email", "ana@example.com"))));
    }

    [Fact]
    public void FromPrincipal_MicrosoftPersonal_TrustsEmail()
    {
        var oid = "00000000-0000-0000-66f3-3332eca7ea81";
        var identity = ExternalIdentity.FromPrincipal(ExternalProviders.Microsoft, Principal(
            ("tid", PersonalTenant),
            ("oid", oid),
            ("preferred_username", "Ana@Outlook.com")));

        Assert.NotNull(identity);
        Assert.Equal($"{PersonalTenant}:{oid}", identity.Subject);
        Assert.Equal("ana@outlook.com", identity.Email);
        Assert.True(identity.EmailVerified);
    }

    [Fact]
    public void FromPrincipal_MicrosoftWork_WithoutEdov_NotVerified()
    {
        var identity = ExternalIdentity.FromPrincipal(ExternalProviders.Microsoft, Principal(
            ("tid", WorkTenant),
            ("oid", Guid.NewGuid().ToString()),
            ("email", "ana@empresa.com"),
            ("preferred_username", "ana.otra@empresa.onmicrosoft.com")));

        Assert.NotNull(identity);
        Assert.Equal("ana@empresa.com", identity.Email);
        Assert.False(identity.EmailVerified);
    }

    [Theory]
    [InlineData("true")]
    [InlineData("True")]
    [InlineData("1")]
    public void FromPrincipal_MicrosoftWork_EdovTrue_Verified(string edov)
    {
        var identity = ExternalIdentity.FromPrincipal(ExternalProviders.Microsoft, Principal(
            ("tid", WorkTenant),
            ("oid", Guid.NewGuid().ToString()),
            ("email", "ana@empresa.com"),
            ("xms_edov", edov)));

        Assert.NotNull(identity);
        Assert.True(identity.EmailVerified);
    }

    [Fact]
    public void FromPrincipal_MicrosoftWork_EdovFalse_NotVerified()
    {
        var identity = ExternalIdentity.FromPrincipal(ExternalProviders.Microsoft, Principal(
            ("tid", WorkTenant),
            ("oid", Guid.NewGuid().ToString()),
            ("email", "ana@empresa.com"),
            ("xms_edov", "false")));

        Assert.NotNull(identity);
        Assert.False(identity.EmailVerified);
    }

    [Fact]
    public void MicrosoftIssuer_MustMatchTokenTenant()
    {
        var token = new JsonWebToken("""{"alg":"none"}""", $$"""{"tid":"{{WorkTenant}}"}""");
        var parameters = new TokenValidationParameters();

        var ok = $"https://login.microsoftonline.com/{WorkTenant}/v2.0";
        Assert.Equal(ok, ExternalAuthSetup.ValidateMicrosoftIssuer(ok, token, parameters));

        Assert.Throws<SecurityTokenInvalidIssuerException>(() =>
            ExternalAuthSetup.ValidateMicrosoftIssuer($"https://login.microsoftonline.com/{PersonalTenant}/v2.0", token, parameters));
        Assert.Throws<SecurityTokenInvalidIssuerException>(() =>
            ExternalAuthSetup.ValidateMicrosoftIssuer($"https://evil.example/{WorkTenant}/v2.0", token, parameters));
        Assert.Throws<SecurityTokenInvalidIssuerException>(() =>
            ExternalAuthSetup.ValidateMicrosoftIssuer(ok, new JsonWebToken("""{"alg":"none"}""", "{}"), parameters));
    }
}
