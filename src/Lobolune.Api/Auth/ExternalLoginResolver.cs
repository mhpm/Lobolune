using Microsoft.EntityFrameworkCore;
using Lobolune.Api.Endpoints;
using Lobolune.Core.Domain;
using Lobolune.Infrastructure.Persistence;

namespace Lobolune.Api.Auth;

/// <summary>Códigos de error que vuelven al panel en <c>?error=</c>.</summary>
public static class ExternalLoginErrors
{
    public const string SinAcceso = "sin-acceso";
    public const string CorreoNoVerificado = "correo-no-verificado";
    public const string YaVinculada = "ya-vinculada";
    public const string ProveedorYaVinculado = "proveedor-ya-vinculado";
    public const string Cancelado = "cancelado";
}

/// <summary>Usuario que entra (o al que se vincula la cuenta), o el código de error.</summary>
public sealed record ExternalLoginResult(User? User, string? Error)
{
    public static ExternalLoginResult Fail(string error) => new(null, error);
}

/// <summary>
/// Decide a qué usuario corresponde una cuenta de Google/Microsoft. Nunca crea usuarios ni
/// reemplaza un vínculo existente. Scoped: comparte el <see cref="AppDbContext"/> con <see cref="UserSessions"/>.
/// </summary>
public sealed class ExternalLoginResolver(AppDbContext db, UserSessions sessions, TimeProvider time)
{
    /// <param name="linkUserId">En modo vincular, el usuario que inició el vínculo (viene del estado protegido); null al entrar.</param>
    public async Task<ExternalLoginResult> ResolveAsync(ExternalIdentity identity, Guid? linkUserId, CancellationToken ct)
    {
        var now = time.GetUtcNow();
        var existing = await db.ExternalLogins
            .FirstOrDefaultAsync(l => l.Provider == identity.Provider && l.Subject == identity.Subject, ct);

        User? user;
        if (existing is not null)
        {
            // La cuenta ya está vinculada: manda el vínculo, no el correo (que pudo cambiar).
            if (linkUserId is not null && existing.UserId != linkUserId)
            {
                return ExternalLoginResult.Fail(ExternalLoginErrors.YaVinculada);
            }

            user = await db.Users.FirstAsync(u => u.Id == existing.UserId, ct);
            if (!await sessions.HasAccessAsync(user, ct))
            {
                return ExternalLoginResult.Fail(ExternalLoginErrors.SinAcceso);
            }

            existing.LastUsedAt = now;
        }
        else
        {
            if (linkUserId is not null)
            {
                // Vincular: a quien inició el vínculo, aunque el correo del proveedor sea otro.
                user = await db.Users.FirstOrDefaultAsync(u => u.Id == linkUserId, ct);
            }
            else
            {
                // Entrar por primera vez: solo por correo y solo si el proveedor lo verificó.
                if (!identity.EmailVerified)
                {
                    return ExternalLoginResult.Fail(ExternalLoginErrors.CorreoNoVerificado);
                }

                var email = AuthEndpoints.NormalizeEmail(identity.Email);
                user = email is null ? null : await db.Users.FirstOrDefaultAsync(u => u.Email == email, ct);
            }

            if (user is null || !await sessions.HasAccessAsync(user, ct))
            {
                return ExternalLoginResult.Fail(ExternalLoginErrors.SinAcceso);
            }

            // Una cuenta de cada proveedor por usuario: nunca se reemplaza la anterior en silencio.
            if (await db.ExternalLogins.AnyAsync(l => l.UserId == user.Id && l.Provider == identity.Provider, ct))
            {
                return ExternalLoginResult.Fail(ExternalLoginErrors.ProveedorYaVinculado);
            }

            db.ExternalLogins.Add(new ExternalLogin
            {
                UserId = user.Id,
                Provider = identity.Provider,
                Subject = identity.Subject,
                Email = identity.Email,
                CreatedAt = now,
                LastUsedAt = now,
            });
        }

        await db.SaveChangesAsync(ct);
        return new ExternalLoginResult(user, null);
    }
}
