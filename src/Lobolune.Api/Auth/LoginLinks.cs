using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Lobolune.Core.Abstractions;
using Lobolune.Core.Domain;
using Lobolune.Infrastructure;
using Lobolune.Infrastructure.Persistence;
using Lobolune.Infrastructure.Tenancy;

namespace Lobolune.Api.Auth;

/// <summary>Crea enlaces de acceso de un solo uso y los envía por correo.</summary>
public sealed class LoginLinks(
    AppDbContext db,
    IEmailSender email,
    IOptions<PlatformOptions> platform,
    IOptions<ExternalAuthOptions> externalAuth,
    TimeProvider time)
{
    public static readonly TimeSpan LoginLifetime = TimeSpan.FromMinutes(20);
    public static readonly TimeSpan InviteLifetime = TimeSpan.FromDays(3);
    public static readonly TimeSpan PasswordResetLifetime = TimeSpan.FromMinutes(30);

    /// <summary>Devuelve el enlace (para mostrarlo en Development). El correo se envía en segundo plano.</summary>
    public async Task<string> SendLoginAsync(User user, CancellationToken ct)
    {
        var link = await CreateAsync(user, LoginLifetime, LoginTokenPurpose.Login, ct);
        await email.SendAsync(new EmailMessage(
            user.Email,
            "Tu enlace para entrar a Lobolune",
            $"""
            Hola{Greeting(user)}:

            Entra al panel con este enlace. Vence en {LoginLifetime.TotalMinutes:0} minutos y solo sirve una vez.

            {link}

            Si no lo pediste, ignora este correo.
            """), ct);
        return link;
    }

    public async Task<string> SendInviteAsync(User user, Tenant tenant, TenantRole role, string invitedBy, CancellationToken ct)
    {
        var link = await CreateAsync(user, InviteLifetime, LoginTokenPurpose.Invite, ct);
        var what = role == TenantRole.Admin
            ? "configurar su asistente y atender las conversaciones que pasan a una persona"
            : "atender las conversaciones que el asistente pasa a una persona";
        var providers = ProvidersPhrase(externalAuth.Value);

        await email.SendAsync(new EmailMessage(
            user.Email,
            $"{invitedBy} te invitó al equipo de {tenant.Name}",
            $"""
            Hola{Greeting(user)}:

            {invitedBy} te dio acceso a {tenant.Name} en Lobolune para {what}.

            Entra con este enlace y crea tu contraseña{providers} (el enlace vence en {InviteLifetime.TotalDays:0} días):
            {link}

            Después puedes pedir un enlace nuevo cuando quieras desde {platform.Value.PanelUrl("")} con tu correo.
            """), ct);
        return link;
    }

    public async Task<string> SendPasswordResetAsync(User user, CancellationToken ct)
    {
        var token = await CreateTokenAsync(user, PasswordResetLifetime, LoginTokenPurpose.PasswordReset, ct);
        var link = platform.Value.PanelUrl($"restablecer/{token}");
        await email.SendAsync(new EmailMessage(
            user.Email,
            "Restablece tu contraseña de Lobolune",
            $"""
            Hola{Greeting(user)}:

            Elige una contraseña nueva con este enlace. Vence en {PasswordResetLifetime.TotalMinutes:0} minutos y solo sirve una vez.

            {link}

            Si no lo pediste, ignora este correo.
            """), ct);
        return link;
    }

    /// <summary>
    /// Busca, sin consumirlo, a quien pertenece un enlace vigente de ese propósito. null si no vale.
    /// Sirve para validar antes de gastar el enlace.
    /// </summary>
    public async Task<User?> FindUserForTokenAsync(string token, LoginTokenPurpose purpose, CancellationToken ct)
    {
        var now = time.GetUtcNow();
        var hash = ApiKeys.Hash(token ?? "");
        return await db.LoginTokens
            .Where(t => t.TokenHash == hash && t.Purpose == purpose && t.UsedAt == null && t.ExpiresAt > now)
            .Join(db.Users, t => t.UserId, u => u.Id, (t, u) => u)
            .FirstOrDefaultAsync(ct);
    }

    /// <summary>
    /// Consume un enlace de forma atómica: solo si el hash existe, el propósito está permitido, no se usó y no venció.
    /// Dos canjes simultáneos del mismo enlace no pueden ganar los dos. Un enlace rechazado queda sin consumir.
    /// null si no vale.
    /// </summary>
    public async Task<(LoginToken Token, User User)?> RedeemAsync(string token, CancellationToken ct, params LoginTokenPurpose[] allowed)
    {
        var now = time.GetUtcNow();
        var hash = ApiKeys.Hash(token ?? "");
        var consumed = await db.LoginTokens
            .Where(t => t.TokenHash == hash && t.UsedAt == null && t.ExpiresAt > now && allowed.Contains(t.Purpose))
            .ExecuteUpdateAsync(set => set.SetProperty(t => t.UsedAt, now), ct);
        if (consumed != 1)
        {
            return null;
        }

        var login = await db.LoginTokens.AsNoTracking().FirstAsync(t => t.TokenHash == hash, ct);
        var user = await db.Users.FirstAsync(u => u.Id == login.UserId, ct);
        return (login, user);
    }

    private async Task<string> CreateAsync(User user, TimeSpan lifetime, LoginTokenPurpose purpose, CancellationToken ct)
    {
        var token = await CreateTokenAsync(user, lifetime, purpose, ct);

        // En el fragmento (#) el token no viaja al servidor ni queda en logs de proxies.
        // El panel lo canjea con POST: los antivirus de correo que abren enlaces no lo consumen.
        return platform.Value.PanelUrl($"acceder/{token}");
    }

    private async Task<string> CreateTokenAsync(User user, TimeSpan lifetime, LoginTokenPurpose purpose, CancellationToken ct)
    {
        var token = ApiKeys.RandomToken(32);
        db.LoginTokens.Add(new LoginToken
        {
            UserId = user.Id,
            TokenHash = ApiKeys.Hash(token),
            Purpose = purpose,
            ExpiresAt = time.GetUtcNow().Add(lifetime),
        });
        await db.SaveChangesAsync(ct);
        return token;
    }

    /// <summary>", o usa Google o Microsoft con este mismo correo", solo con los proveedores configurados.</summary>
    private static string ProvidersPhrase(ExternalAuthOptions options)
    {
        var names = new List<string>();
        if (options.IsGoogleEnabled)
        {
            names.Add("Google");
        }

        if (options.IsMicrosoftEnabled)
        {
            names.Add("Microsoft");
        }

        return names.Count == 0 ? "" : $", o usa {string.Join(" o ", names)} con este mismo correo";
    }

    private static string Greeting(User user) => string.IsNullOrWhiteSpace(user.Name) ? "" : $" {user.Name}";
}
