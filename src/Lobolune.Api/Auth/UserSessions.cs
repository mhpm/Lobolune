using Microsoft.EntityFrameworkCore;
using Lobolune.Core.Domain;
using Lobolune.Infrastructure.Persistence;
using Lobolune.Infrastructure.Tenancy;

namespace Lobolune.Api.Auth;

/// <summary>Sesiones del panel compartidas por todos los métodos de acceso (enlace, contraseña, Google, Microsoft).</summary>
public sealed class UserSessions(AppDbContext db, TimeProvider time)
{
    /// <summary>Regla de acceso: dueño de la plataforma o miembro de al menos una empresa.</summary>
    public async Task<bool> HasAccessAsync(User user, CancellationToken ct) =>
        user.IsPlatformAdmin || await db.TenantMembers.AnyAsync(m => m.UserId == user.Id, ct);

    /// <summary>Abre una sesión: la guarda, limpia lo vencido del usuario y pone la cookie.</summary>
    public async Task StartAsync(HttpContext http, User user, CancellationToken ct)
    {
        var now = time.GetUtcNow();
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
    }

    /// <summary>Cierra todas las sesiones del usuario, salvo la indicada (la actual, p. ej. al cambiar la contraseña).</summary>
    public async Task RevokeAllAsync(Guid userId, string? keepTokenHash, CancellationToken ct) =>
        await db.UserSessions
            .Where(s => s.UserId == userId && (keepTokenHash == null || s.TokenHash != keepTokenHash))
            .ExecuteDeleteAsync(ct);

    /// <summary>
    /// Si la sesión que inició un vínculo con Google/Microsoft sigue abierta. Si se cerró entretanto
    /// (cerrar sesión, cambiar o restablecer la contraseña), el vínculo no debe completarse.
    /// </summary>
    public async Task<bool> IsLinkSessionAliveAsync(Guid userId, string? tokenHash, CancellationToken ct)
    {
        if (string.IsNullOrEmpty(tokenHash))
        {
            return false;
        }

        var now = time.GetUtcNow();
        return await db.UserSessions.AnyAsync(s => s.UserId == userId && s.TokenHash == tokenHash && s.ExpiresAt > now, ct);
    }

    /// <summary>Hash de la cookie de sesión de la petición, o null si no trae.</summary>
    public static string? CurrentTokenHash(HttpContext http) =>
        http.Request.Cookies.TryGetValue(SessionCookie.Name, out var token) && !string.IsNullOrEmpty(token)
            ? ApiKeys.Hash(token)
            : null;
}
