using Microsoft.EntityFrameworkCore;
using Lobolune.Api.Auth;
using Lobolune.Core.Domain;
using Lobolune.Infrastructure.Persistence;
using Lobolune.Infrastructure.Tenancy;

namespace Lobolune.Api.Endpoints;

/// <summary>Acceso al panel sin contraseñas: enlace de un solo uso por correo y cookie de sesión.</summary>
public static class AuthEndpoints
{
    private const string GenericSent = "Si el correo tiene acceso a Lobolune, te enviamos un enlace para entrar.";

    public static IEndpointRouteBuilder MapAuthApi(this IEndpointRouteBuilder app)
    {
        var auth = app.MapGroup("/auth");

        auth.MapPost("/login-link", async (
            LoginLinkRequest request,
            AppDbContext db,
            LoginLinks links,
            IHostEnvironment environment,
            ILogger<LoginLinks> logger,
            CancellationToken ct) =>
        {
            var email = NormalizeEmail(request.Email);
            if (email is null)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["email"] = ["Escribe un correo válido."] });
            }

            var user = await db.Users.FirstOrDefaultAsync(u => u.Email == email, ct);
            var hasAccess = user is not null
                && (user.IsPlatformAdmin || await db.TenantMembers.AnyAsync(m => m.UserId == user.Id, ct));

            // La misma respuesta exista o no el correo: no se puede averiguar quién tiene cuenta.
            if (!hasAccess)
            {
                logger.LogInformation("Enlace pedido para un correo sin acceso.");
                return Results.Ok(new LoginLinkResponse(GenericSent));
            }

            var link = await links.SendLoginAsync(user!, ct);
            return Results.Ok(new LoginLinkResponse(GenericSent, environment.IsDevelopment() ? link : null));
        }).RequireRateLimiting(RateLimitPolicies.Auth);

        auth.MapPost("/verify", async (VerifyLoginRequest request, HttpContext http, AppDbContext db, TimeProvider time, CancellationToken ct) =>
        {
            var now = time.GetUtcNow();
            var hash = ApiKeys.Hash(request.Token ?? "");
            var login = await db.LoginTokens.FirstOrDefaultAsync(t => t.TokenHash == hash, ct);
            if (login is null || login.UsedAt is not null || login.ExpiresAt <= now)
            {
                return Results.Problem(
                    "El enlace venció o ya se usó. Pide uno nuevo con tu correo.",
                    statusCode: StatusCodes.Status400BadRequest);
            }

            var user = await db.Users.FirstAsync(u => u.Id == login.UserId, ct);
            login.UsedAt = now;
            user.LastLoginAt = now;

            var token = ApiKeys.RandomToken(32);
            db.UserSessions.Add(new UserSession
            {
                UserId = user.Id,
                TokenHash = ApiKeys.Hash(token),
                ExpiresAt = now.Add(SessionCookie.Lifetime),
            });

            // Limpieza: enlaces vencidos y sesiones vencidas de este usuario.
            await db.LoginTokens.Where(t => t.UserId == user.Id && t.ExpiresAt < now).ExecuteDeleteAsync(ct);
            await db.UserSessions.Where(s => s.UserId == user.Id && s.ExpiresAt < now).ExecuteDeleteAsync(ct);
            await db.SaveChangesAsync(ct);

            SessionCookie.Append(http, token);
            return Results.NoContent();
        }).RequireRateLimiting(RateLimitPolicies.Auth);

        auth.MapGet("/me", async (AdminPrincipal principal, AppDbContext db, CancellationToken ct) =>
        {
            var memberships = principal.User is null
                ? []
                : await db.TenantMembers.AsNoTracking()
                    .Where(m => m.UserId == principal.User.Id)
                    .Join(db.Tenants, m => m.TenantId, t => t.Id, (m, t) => new MeMembership(t.Id, t.Name, m.Role, m.NotifyOnEscalation))
                    .ToListAsync(ct);

            var user = principal.User is { } u ? new MeUser(u.Id, u.Email, u.Name) : null;
            return new MeResponse(user, principal.IsPlatformAdmin, memberships);
        }).AddEndpointFilter<AdminAuthFilter>();

        auth.MapPost("/logout", async (HttpContext http, AppDbContext db, CancellationToken ct) =>
        {
            if (http.Request.Cookies.TryGetValue(SessionCookie.Name, out var token) && !string.IsNullOrEmpty(token))
            {
                var hash = ApiKeys.Hash(token);
                await db.UserSessions.Where(s => s.TokenHash == hash).ExecuteDeleteAsync(ct);
            }

            SessionCookie.Delete(http);
            return Results.NoContent();
        });

        return app;
    }

    internal static string? NormalizeEmail(string? value)
    {
        var email = value?.Trim().ToLowerInvariant();
        return email is { Length: >= 3 and <= 320 } && email.Contains('@') && !email.StartsWith('@') && !email.EndsWith('@')
            ? email
            : null;
    }
}
