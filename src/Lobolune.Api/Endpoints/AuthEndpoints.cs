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
            UserSessions sessions,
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
            var hasAccess = user is not null && await sessions.HasAccessAsync(user, ct);

            // La misma respuesta exista o no el correo: no se puede averiguar quién tiene cuenta.
            if (!hasAccess)
            {
                logger.LogInformation("Enlace pedido para un correo sin acceso.");
                return Results.Ok(new LoginLinkResponse(GenericSent));
            }

            var link = await links.SendLoginAsync(user!, ct);
            return Results.Ok(new LoginLinkResponse(GenericSent, environment.IsDevelopment() ? link : null));
        }).RequireRateLimiting(RateLimitPolicies.Auth);

        auth.MapPost("/verify", async (VerifyLoginRequest request, HttpContext http, LoginLinks links, UserSessions sessions, CancellationToken ct) =>
        {
            var redeemed = await links.RedeemAsync(request.Token, ct, LoginTokenPurpose.Login, LoginTokenPurpose.Invite);

            // Mismo mensaje si el enlace no vale o si la persona ya no tiene acceso: no se puede averiguar cuál.
            if (redeemed is null || !await sessions.HasAccessAsync(redeemed.Value.User, ct))
            {
                return Results.Problem(
                    "El enlace venció o ya se usó. Pide uno nuevo con tu correo.",
                    statusCode: StatusCodes.Status400BadRequest);
            }

            var (login, user) = redeemed.Value;
            await sessions.StartAsync(http, user, ct);
            return Results.Ok(new VerifyLoginResponse(login.Purpose));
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
