using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Lobolune.Core.Domain;
using Lobolune.Infrastructure.Persistence;
using Lobolune.Infrastructure.Tenancy;

namespace Lobolune.Api.Auth;

/// <summary>Quién hace la petición al panel o a /admin, y a qué empresas tiene acceso. Scoped.</summary>
public sealed class AdminPrincipal
{
    public bool IsAuthenticated { get; private set; }

    /// <summary>Dueño de la plataforma: ve y administra todas las empresas.</summary>
    public bool IsPlatformAdmin { get; private set; }

    /// <summary>null cuando entra con la clave de administración (scripts, primer acceso).</summary>
    public User? User { get; private set; }

    public IReadOnlyDictionary<Guid, TenantRole> Memberships { get; private set; } = new Dictionary<Guid, TenantRole>();

    public string DisplayName => string.IsNullOrWhiteSpace(User?.Name) ? "Equipo" : User.Name;

    /// <summary>Rol efectivo en la empresa; el dueño de la plataforma es administrador en todas.</summary>
    public TenantRole? RoleIn(Guid tenantId) =>
        IsPlatformAdmin ? TenantRole.Admin : Memberships.TryGetValue(tenantId, out var role) ? role : null;

    internal void SetAdminKey()
    {
        IsAuthenticated = true;
        IsPlatformAdmin = true;
    }

    internal void SetUser(User user, IReadOnlyDictionary<Guid, TenantRole> memberships)
    {
        IsAuthenticated = true;
        IsPlatformAdmin = user.IsPlatformAdmin;
        User = user;
        Memberships = memberships;
    }
}

public static class SessionCookie
{
    public const string Name = "lobolune_session";
    public static readonly TimeSpan Lifetime = TimeSpan.FromDays(30);

    /// <summary>Las peticiones del panel que cambian datos con cookie llevan este header (defensa extra contra CSRF).</summary>
    public const string PanelHeader = "X-Lobolune-Panel";

    public static void Append(HttpContext context, string token) =>
        context.Response.Cookies.Append(Name, token, new CookieOptions
        {
            HttpOnly = true,
            Secure = context.Request.IsHttps,
            SameSite = SameSiteMode.Strict,
            Path = "/",
            MaxAge = Lifetime,
        });

    public static void Delete(HttpContext context) => context.Response.Cookies.Delete(Name, new CookieOptions { Path = "/" });
}

/// <summary>
/// Resuelve el <see cref="AdminPrincipal"/>: con X-Admin-Key (dueño de la plataforma) o con la
/// cookie de sesión del panel (usuarios con correo). Sin ninguna de las dos, 401.
/// </summary>
public sealed class AdminAuthFilter(IConfiguration configuration, AppDbContext db, AdminPrincipal principal, TimeProvider time)
    : IEndpointFilter
{
    public const string AdminKeyHeader = "X-Admin-Key";

    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var http = context.HttpContext;
        var providedKey = http.Request.Headers[AdminKeyHeader].ToString();

        if (providedKey.Length > 0)
        {
            var expected = configuration["Admin:ApiKey"];
            if (string.IsNullOrWhiteSpace(expected) || !FixedTimeEquals(providedKey, expected))
            {
                return Results.Unauthorized();
            }

            principal.SetAdminKey();
            return await next(context);
        }

        if (!http.Request.Cookies.TryGetValue(SessionCookie.Name, out var token) || string.IsNullOrEmpty(token))
        {
            return Results.Unauthorized();
        }

        var now = time.GetUtcNow();
        var hash = ApiKeys.Hash(token);
        var user = await db.UserSessions.AsNoTracking()
            .Where(s => s.TokenHash == hash && s.ExpiresAt > now)
            .Join(db.Users, s => s.UserId, u => u.Id, (s, u) => u)
            .FirstOrDefaultAsync(http.RequestAborted);

        if (user is null)
        {
            SessionCookie.Delete(http);
            return Results.Unauthorized();
        }

        if (!HttpMethods.IsGet(http.Request.Method) && !HttpMethods.IsHead(http.Request.Method)
            && !http.Request.Headers.ContainsKey(SessionCookie.PanelHeader))
        {
            return Results.Problem("Falta el header del panel.", statusCode: StatusCodes.Status403Forbidden);
        }

        var memberships = await db.TenantMembers.AsNoTracking()
            .Where(m => m.UserId == user.Id)
            .ToDictionaryAsync(m => m.TenantId, m => m.Role, http.RequestAborted);

        principal.SetUser(user, memberships);
        return await next(context);
    }

    private static bool FixedTimeEquals(string a, string b) =>
        CryptographicOperations.FixedTimeEquals(
            SHA256.HashData(Encoding.UTF8.GetBytes(a)),
            SHA256.HashData(Encoding.UTF8.GetBytes(b)));
}

/// <summary>Solo el dueño de la plataforma (crear empresas, pausarlas, ver modelos de IA).</summary>
public sealed class PlatformAdminFilter(AdminPrincipal principal) : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next) =>
        principal.IsPlatformAdmin
            ? await next(context)
            : Results.Problem("Solo el administrador de Lobolune puede hacer esto.", statusCode: StatusCodes.Status403Forbidden);
}

/// <summary>Rol mínimo para un endpoint dentro de una empresa. Sin este metadato, basta con ser agente.</summary>
public sealed record RequiresTenantRole(TenantRole Role);

public static class AuthEndpointExtensions
{
    public static TBuilder RequireTenantAdmin<TBuilder>(this TBuilder builder) where TBuilder : IEndpointConventionBuilder =>
        builder.WithMetadata(new RequiresTenantRole(TenantRole.Admin));

    public static TBuilder RequirePlatformAdmin<TBuilder>(this TBuilder builder) where TBuilder : IEndpointConventionBuilder =>
        builder.AddEndpointFilter<TBuilder, PlatformAdminFilter>();
}
