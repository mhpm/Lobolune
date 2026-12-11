using Microsoft.AspNetCore.Authentication;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Lobolune.Api.Auth;
using Lobolune.Core.Domain;
using Lobolune.Infrastructure.Persistence;

namespace Lobolune.Api.Endpoints;

/// <summary>
/// Entrar y vincular con Google/Microsoft. El inicio guarda en el estado protegido del handler el modo
/// y, al vincular, el id del usuario y el hash de su sesión (la vuelta del proveedor no trae la cookie de
/// sesión, que es SameSite=Strict). El vínculo solo se completa si esa sesión sigue abierta.
/// </summary>
public static class ExternalAuthEndpoints
{
    public const string ProviderKey = "provider";
    public const string ModeKey = "mode";
    public const string LinkUserIdKey = "linkUserId";
    public const string LinkSessionKey = "linkSession";
    public const string ModeLogin = "login";
    public const string ModeLink = "link";

    private const string CompletePath = "/auth/external/complete";

    public static IEndpointRouteBuilder MapExternalAuthApi(this IEndpointRouteBuilder app)
    {
        var auth = app.MapGroup("/auth");

        auth.MapGet("/providers", (IOptions<ExternalAuthOptions> options) =>
            new AuthProvidersResponse(options.Value.IsGoogleEnabled, options.Value.IsMicrosoftEnabled));

        auth.MapGet("/external/{provider}/login", (string provider, IOptions<ExternalAuthOptions> options) =>
            options.Value.IsEnabled(provider)
                ? Challenge(provider, ModeLogin, linkUserId: null, linkSession: null)
                : Results.NotFound())
            .RequireRateLimiting(RateLimitPolicies.Auth);

        auth.MapGet("/external/{provider}/link", (string provider, HttpContext http, IOptions<ExternalAuthOptions> options, AdminPrincipal principal) =>
        {
            if (!options.Value.IsEnabled(provider))
            {
                return Results.NotFound();
            }

            return principal.User is null
                ? NeedsUser()
                : Challenge(provider, ModeLink, principal.User.Id, UserSessions.CurrentTokenHash(http));
        }).AddEndpointFilter<AdminAuthFilter>();

        auth.MapGet("/external/complete", async (
            HttpContext http,
            ExternalLoginResolver resolver,
            UserSessions sessions,
            CancellationToken ct) =>
        {
            var external = await http.AuthenticateAsync(ExternalAuthSetup.ExternalScheme);
            await http.SignOutAsync(ExternalAuthSetup.ExternalScheme);

            string? Item(string key) => external.Properties?.Items.TryGetValue(key, out var value) == true ? value : null;
            var link = Item(ModeKey) == ModeLink;
            var provider = Item(ProviderKey);
            Guid? linkUserId = link && Guid.TryParse(Item(LinkUserIdKey), out var id) ? id : null;

            var identity = external.Succeeded && provider is not null
                ? ExternalIdentity.FromPrincipal(provider, external.Principal)
                : null;
            if (identity is null || (link && linkUserId is null))
            {
                return Results.Redirect(PanelRedirect(link, ExternalLoginErrors.Cancelado));
            }

            // Antes de resolver, para no crear el vínculo: si la sesión que lo inició ya se cerró
            // (cerrar sesión, cambiar o restablecer la contraseña), el vínculo pendiente no sirve.
            if (link && !await sessions.IsLinkSessionAliveAsync(linkUserId!.Value, Item(LinkSessionKey), ct))
            {
                return Results.Redirect(PanelRedirect(link, ExternalLoginErrors.Cancelado));
            }

            var result = await resolver.ResolveAsync(identity, linkUserId, ct);
            if (result.User is null)
            {
                return Results.Redirect(PanelRedirect(link, result.Error ?? ExternalLoginErrors.SinAcceso));
            }

            // Al vincular no se abre sesión: el navegador conserva la que inició el vínculo.
            if (!link)
            {
                await sessions.StartAsync(http, result.User, ct);
            }

            return Results.Redirect(PanelRedirect(link, error: null));
        }).RequireRateLimiting(RateLimitPolicies.Auth);

        auth.MapDelete("/external/{provider}", async (string provider, AdminPrincipal principal, AppDbContext db, CancellationToken ct) =>
        {
            if (provider is not (ExternalProviders.Google or ExternalProviders.Microsoft))
            {
                return Results.NotFound();
            }

            if (principal.User is null)
            {
                return NeedsUser();
            }

            await db.ExternalLogins
                .Where(l => l.UserId == principal.User.Id && l.Provider == provider)
                .ExecuteDeleteAsync(ct);
            return Results.NoContent();
        }).AddEndpointFilter<AdminAuthFilter>();

        return app;
    }

    /// <summary>A dónde vuelve el panel: la pantalla de entrar o "Mi cuenta", con el código de error si lo hay.</summary>
    public static string PanelRedirect(bool link, string? error)
    {
        var path = link ? "/panel/#/cuenta" : "/panel/#/";
        return error is null ? path : $"{path}?error={error}";
    }

    private static IResult Challenge(string provider, string mode, Guid? linkUserId, string? linkSession)
    {
        var properties = new AuthenticationProperties { RedirectUri = CompletePath };
        properties.Items[ProviderKey] = provider;
        properties.Items[ModeKey] = mode;
        if (linkUserId is not null)
        {
            properties.Items[LinkUserIdKey] = linkUserId.Value.ToString();
        }

        if (linkSession is not null)
        {
            properties.Items[LinkSessionKey] = linkSession;
        }

        return Results.Challenge(properties, [provider]);
    }

    private static IResult NeedsUser() => Results.Problem(
        "Esta acción necesita entrar con tu correo, no con la clave de administración.",
        statusCode: StatusCodes.Status400BadRequest);
}
