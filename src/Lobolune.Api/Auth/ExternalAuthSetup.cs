using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Google;
using Microsoft.AspNetCore.Authentication.OAuth;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Microsoft.IdentityModel.Tokens;
using Lobolune.Api.Endpoints;
using Lobolune.Core.Domain;
using Lobolune.Infrastructure;
using Lobolune.Infrastructure.Persistence;

namespace Lobolune.Api.Auth;

/// <summary>Sección <c>Auth</c>: credenciales de las apps OAuth. Un proveedor sin ClientId no se registra.</summary>
public sealed class ExternalAuthOptions
{
    public const string SectionName = "Auth";

    public ProviderOptions Google { get; set; } = new();

    public ProviderOptions Microsoft { get; set; } = new();

    public bool IsGoogleEnabled => !string.IsNullOrWhiteSpace(Google.ClientId);

    public bool IsMicrosoftEnabled => !string.IsNullOrWhiteSpace(Microsoft.ClientId);

    public bool IsEnabled(string provider) => provider switch
    {
        ExternalProviders.Google => IsGoogleEnabled,
        ExternalProviders.Microsoft => IsMicrosoftEnabled,
        _ => false,
    };
}

public sealed class ProviderOptions
{
    public string ClientId { get; set; } = "";

    public string ClientSecret { get; set; } = "";
}

/// <summary>
/// Google y Microsoft con los handlers de ASP.NET Core. Solo sirven para saber quién es la persona:
/// el resultado queda unos minutos en la cookie temporal <see cref="ExternalScheme"/> y
/// /auth/external/complete lo cambia por la sesión normal del panel. La autorización de la API
/// sigue siendo <see cref="AdminAuthFilter"/>.
/// </summary>
public static class ExternalAuthSetup
{
    /// <summary>Cookie temporal donde los handlers dejan la identidad externa.</summary>
    public const string ExternalScheme = "External";

    private const string MicrosoftAuthority = "https://login.microsoftonline.com/common/v2.0";

    public static IServiceCollection AddLoboluneExternalAuth(this IServiceCollection services, IConfiguration configuration)
    {
        var section = configuration.GetSection(ExternalAuthOptions.SectionName);
        services.Configure<ExternalAuthOptions>(section);
        services.AddScoped<ExternalLoginResolver>();

        // El estado OAuth (con el id del usuario en modo vincular) y la cookie External se protegen
        // con Data Protection: las claves viven en la base para sobrevivir a reinicios y servir a
        // todas las instancias. El nombre de aplicación fija las claves aunque cambie la ruta del binario.
        services.AddDataProtection()
            .SetApplicationName("Lobolune")
            .PersistKeysToDbContext<AppDbContext>();

        var options = section.Get<ExternalAuthOptions>() ?? new ExternalAuthOptions();
        var auth = services.AddAuthentication();

        auth.AddCookie(ExternalScheme, o =>
        {
            o.Cookie.Name = "lobolune_external";
            o.Cookie.Path = "/auth/external";
            o.Cookie.HttpOnly = true;
            // Lax: la vuelta del proveedor es una navegación desde otro sitio.
            o.Cookie.SameSite = SameSiteMode.Lax;
            o.ExpireTimeSpan = TimeSpan.FromMinutes(10);
            o.SlidingExpiration = false;
        });

        if (options.IsGoogleEnabled)
        {
            // Mismo registro que AddGoogle, con un handler que arma la redirect URI desde App:PublicBaseUrl.
            auth.AddOAuth<GoogleOptions, PublicUrlGoogleHandler>(ExternalProviders.Google, "Google", o =>
            {
                o.SignInScheme = ExternalScheme;
                o.ClientId = options.Google.ClientId;
                o.ClientSecret = options.Google.ClientSecret;
                o.CallbackPath = $"/auth/external/{ExternalProviders.Google}/callback";
                o.Scope.Clear();
                o.Scope.Add("openid");
                o.Scope.Add("email");
                o.Scope.Add("profile");
                // El userinfo v3 trae email_verified (booleano); el handler no lo mapea por defecto.
                o.ClaimActions.MapJsonKey("email_verified", "email_verified");
                o.Events.OnRemoteFailure = OnRemoteFailure;
            });
        }

        if (options.IsMicrosoftEnabled)
        {
            auth.AddOpenIdConnect(ExternalProviders.Microsoft, "Microsoft", o =>
            {
                o.SignInScheme = ExternalScheme;
                // common: cuentas personales y de cualquier directorio de trabajo/escuela.
                o.Authority = MicrosoftAuthority;
                o.ClientId = options.Microsoft.ClientId;
                o.ClientSecret = options.Microsoft.ClientSecret;
                o.ResponseType = OpenIdConnectResponseType.Code;
                o.MapInboundClaims = false;
                o.CallbackPath = $"/auth/external/{ExternalProviders.Microsoft}/callback";
                o.Scope.Clear();
                o.Scope.Add("openid");
                o.Scope.Add("email");
                o.Scope.Add("profile");
                // Con common el documento de metadatos anuncia el emisor ".../{tenantid}/v2.0" literal.
                o.TokenValidationParameters.IssuerValidator = ValidateMicrosoftIssuer;
                o.Events.OnRedirectToIdentityProvider = context =>
                {
                    // El handler guarda este valor en el estado y lo reutiliza al canjear el código.
                    var platform = context.HttpContext.RequestServices.GetRequiredService<IOptions<PlatformOptions>>().Value;
                    if (PublicUri(platform, context.Options.CallbackPath) is { } redirectUri)
                    {
                        context.ProtocolMessage.RedirectUri = redirectUri;
                    }

                    return Task.CompletedTask;
                };
                o.Events.OnRemoteFailure = OnRemoteFailure;
            });
        }

        return services;
    }

    /// <summary>
    /// Emisor válido para la authority common: <c>https://login.microsoftonline.com/{tid}/v2.0</c>
    /// con <c>{tid}</c> igual al claim <c>tid</c> del mismo token.
    /// </summary>
    public static string ValidateMicrosoftIssuer(string issuer, SecurityToken token, TokenValidationParameters parameters)
    {
        var tenantId = token is JsonWebToken jwt && jwt.TryGetPayloadValue<string>("tid", out var tid) ? tid : null;
        if (tenantId is not null && Guid.TryParse(tenantId, out _)
            && string.Equals(issuer, $"https://login.microsoftonline.com/{tenantId}/v2.0", StringComparison.Ordinal))
        {
            return issuer;
        }

        throw new SecurityTokenInvalidIssuerException($"Emisor no válido para Microsoft: {issuer}") { InvalidIssuer = issuer };
    }

    /// <summary>URL pública de una ruta de la API, o null si falta App:PublicBaseUrl (entonces queda la del host de la petición).</summary>
    internal static string? PublicUri(PlatformOptions platform, string path) =>
        string.IsNullOrWhiteSpace(platform.PublicBaseUrl) ? null : platform.PublicBaseUrl.TrimEnd('/') + path;

    /// <summary>Canceló en el proveedor, el estado no valía o el canje falló: vuelve al panel con "cancelado".</summary>
    private static Task OnRemoteFailure(RemoteFailureContext context)
    {
        context.HttpContext.RequestServices.GetRequiredService<ILogger<ExternalLoginResolver>>()
            .LogInformation(context.Failure, "No se completó la entrada con {Provider}.", context.Scheme.Name);

        var link = context.Properties?.Items.TryGetValue(ExternalAuthEndpoints.ModeKey, out var mode) == true
            && mode == ExternalAuthEndpoints.ModeLink;
        context.Response.Redirect(ExternalAuthEndpoints.PanelRedirect(link, ExternalLoginErrors.Cancelado));
        context.HandleResponse();
        return Task.CompletedTask;
    }
}

/// <summary>
/// Handler de Google cuya redirect URI sale de App:PublicBaseUrl y no del host de la petición
/// (en desarrollo el panel pasa por el proxy de Vite). Hay que cambiarla en los dos sitios donde el
/// handler OAuth la calcula: al armar la URL de autorización y otra vez al canjear el código
/// (Google exige que coincidan). El evento OnRedirectToAuthorizationEndpoint solo cubriría el primero.
/// </summary>
public sealed class PublicUrlGoogleHandler(
    IOptionsMonitor<GoogleOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder,
    IOptions<PlatformOptions> platform)
    : GoogleHandler(options, logger, encoder)
{
    protected override string BuildChallengeUrl(AuthenticationProperties properties, string redirectUri) =>
        base.BuildChallengeUrl(properties, PublicCallback() ?? redirectUri);

    protected override Task<OAuthTokenResponse> ExchangeCodeAsync(OAuthCodeExchangeContext context) =>
        base.ExchangeCodeAsync(PublicCallback() is { } redirectUri
            ? new OAuthCodeExchangeContext(context.Properties, context.Code, redirectUri)
            : context);

    private string? PublicCallback() => ExternalAuthSetup.PublicUri(platform.Value, Options.CallbackPath);
}
