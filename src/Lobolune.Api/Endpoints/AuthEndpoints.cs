using Microsoft.EntityFrameworkCore;
using Lobolune.Api.Auth;
using Lobolune.Core.Domain;
using Lobolune.Infrastructure.Persistence;
using Lobolune.Infrastructure.Tenancy;

namespace Lobolune.Api.Endpoints;

/// <summary>Acceso al panel: enlace de un solo uso por correo o contraseña, y cookie de sesión.</summary>
public static class AuthEndpoints
{
    private const string WrongCredentials = "Correo o contraseña incorrectos.";
    private const string LockedMessage = "Demasiados intentos. Espera 15 minutos o usa '¿Olvidaste tu contraseña?'.";
    private const string GenericSent = "Si el correo tiene acceso a Lobolune, te enviamos un enlace para entrar.";

    private const string GenericResetSent = "Si el correo tiene acceso a Lobolune, te enviamos un enlace para elegir una contraseña nueva.";
    private const string ResetLinkInvalid = "El enlace venció o ya se usó. Pide uno nuevo.";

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

        auth.MapPost("/password-login", async (
            PasswordLoginRequest request,
            HttpContext http,
            AppDbContext db,
            Passwords passwords,
            UserSessions sessions,
            CancellationToken ct) =>
        {
            var email = NormalizeEmail(request.Email);
            var user = email is null ? null : await db.Users.FirstOrDefaultAsync(u => u.Email == email, ct);

            // Sin acceso se trata como si no existiera: misma respuesta y mismo trabajo que con una contraseña mala.
            if (user is not null && !await sessions.HasAccessAsync(user, ct))
            {
                user = null;
            }

            var check = passwords.Check(user, request.Password ?? "");
            if (user is not null)
            {
                await db.SaveChangesAsync(ct);
            }

            switch (check)
            {
                case PasswordCheck.Ok:
                    await sessions.StartAsync(http, user!, ct);
                    return Results.NoContent();
                case PasswordCheck.LockedOut:
                    return Results.Problem(LockedMessage, statusCode: StatusCodes.Status400BadRequest);
                default:
                    return Results.Problem(WrongCredentials, statusCode: StatusCodes.Status400BadRequest);
            }
        }).RequireRateLimiting(RateLimitPolicies.Auth);

        auth.MapPost("/password", async (
            ChangePasswordRequest request,
            HttpContext http,
            AdminPrincipal principal,
            AppDbContext db,
            Passwords passwords,
            UserSessions sessions,
            CancellationToken ct) =>
        {
            if (principal.User is null)
            {
                return Results.Problem(
                    "Esta acción necesita entrar con tu correo, no con la clave de administración.",
                    statusCode: StatusCodes.Status400BadRequest);
            }

            // El usuario del principal viene sin seguimiento: se carga el de la base para guardar los cambios.
            var user = await db.Users.FirstAsync(u => u.Id == principal.User.Id, ct);

            if (user.PasswordHash is not null)
            {
                // No pasa por Check: equivocarse aquí no cuenta para el bloqueo de entrar.
                var verified = !string.IsNullOrEmpty(request.CurrentPassword) && passwords.Matches(user, request.CurrentPassword);
                if (!verified)
                {
                    return Results.Problem("La contraseña actual no es correcta.", statusCode: StatusCodes.Status400BadRequest);
                }
            }

            var error = Passwords.Validate(request.Password, user.Email);
            if (error is not null)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["password"] = [error] });
            }

            passwords.Set(user, request.Password);
            await db.SaveChangesAsync(ct);
            await sessions.RevokeAllAsync(user.Id, UserSessions.CurrentTokenHash(http), ct);
            return Results.NoContent();
        }).AddEndpointFilter<AdminAuthFilter>().RequireRateLimiting(RateLimitPolicies.Auth);

        auth.MapPost("/password-reset", async (
            PasswordResetRequest request,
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
            if (user is null || !await sessions.HasAccessAsync(user, ct))
            {
                logger.LogInformation("Restablecer contraseña pedido para un correo sin acceso.");
                return Results.Ok(new LoginLinkResponse(GenericResetSent));
            }

            var link = await links.SendPasswordResetAsync(user, ct);
            return Results.Ok(new LoginLinkResponse(GenericResetSent, environment.IsDevelopment() ? link : null));
        }).RequireRateLimiting(RateLimitPolicies.Auth);

        auth.MapPost("/password-reset/confirm", async (
            PasswordResetConfirmRequest request,
            HttpContext http,
            AppDbContext db,
            LoginLinks links,
            Passwords passwords,
            UserSessions sessions,
            CancellationToken ct) =>
        {
            // Se mira el enlace sin gastarlo: una contraseña rechazada por la política no debe quemarlo.
            var owner = await links.FindUserForTokenAsync(request.Token, LoginTokenPurpose.PasswordReset, ct);
            if (owner is null)
            {
                return Results.Problem(ResetLinkInvalid, statusCode: StatusCodes.Status400BadRequest);
            }

            var error = Passwords.Validate(request.Password, owner.Email);
            if (error is not null)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["password"] = [error] });
            }

            var redeemed = await links.RedeemAsync(request.Token, ct, LoginTokenPurpose.PasswordReset);
            if (redeemed is null || !await sessions.HasAccessAsync(redeemed.Value.User, ct))
            {
                return Results.Problem(ResetLinkInvalid, statusCode: StatusCodes.Status400BadRequest);
            }

            var user = redeemed.Value.User;
            passwords.Set(user, request.Password);
            await db.SaveChangesAsync(ct);
            await sessions.RevokeAllAsync(user.Id, null, ct);

            // Quien restablece recupera la cuenta: fuera los Google/Microsoft vinculados (pudo vincularlos
            // alguien con una sesión robada) y los demás enlaces aún sin usar.
            await db.ExternalLogins.Where(l => l.UserId == user.Id).ExecuteDeleteAsync(ct);
            await db.LoginTokens.Where(t => t.UserId == user.Id && t.UsedAt == null).ExecuteDeleteAsync(ct);

            await sessions.StartAsync(http, user, ct);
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

            MeUser? user = null;
            if (principal.User is { } u)
            {
                var externalLogins = await db.ExternalLogins.AsNoTracking()
                    .Where(l => l.UserId == u.Id)
                    .OrderBy(l => l.Provider)
                    .Select(l => new MeExternalLogin(l.Provider, l.Email))
                    .ToListAsync(ct);
                user = new MeUser(u.Id, u.Email, u.Name, u.PasswordHash is not null, externalLogins);
            }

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
