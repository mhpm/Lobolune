using Microsoft.Extensions.Options;
using Lobolune.Core.Abstractions;
using Lobolune.Core.Domain;
using Lobolune.Infrastructure;
using Lobolune.Infrastructure.Persistence;
using Lobolune.Infrastructure.Tenancy;

namespace Lobolune.Api.Auth;

/// <summary>Crea enlaces de acceso de un solo uso y los envía por correo.</summary>
public sealed class LoginLinks(AppDbContext db, IEmailSender email, IOptions<PlatformOptions> platform, TimeProvider time)
{
    public static readonly TimeSpan LoginLifetime = TimeSpan.FromMinutes(20);
    public static readonly TimeSpan InviteLifetime = TimeSpan.FromDays(3);

    /// <summary>Devuelve el enlace (para mostrarlo en Development). El correo se envía en segundo plano.</summary>
    public async Task<string> SendLoginAsync(User user, CancellationToken ct)
    {
        var link = await CreateAsync(user, LoginLifetime, ct);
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
        var link = await CreateAsync(user, InviteLifetime, ct);
        var what = role == TenantRole.Admin
            ? "configurar su asistente y atender las conversaciones que pasan a una persona"
            : "atender las conversaciones que el asistente pasa a una persona";

        await email.SendAsync(new EmailMessage(
            user.Email,
            $"{invitedBy} te invitó al equipo de {tenant.Name}",
            $"""
            Hola{Greeting(user)}:

            {invitedBy} te dio acceso a {tenant.Name} en Lobolune para {what}.

            Entra con este enlace (vence en {InviteLifetime.TotalDays:0} días):
            {link}

            Después puedes pedir un enlace nuevo cuando quieras desde {platform.Value.PanelUrl("")} con tu correo.
            """), ct);
        return link;
    }

    private async Task<string> CreateAsync(User user, TimeSpan lifetime, CancellationToken ct)
    {
        var token = ApiKeys.RandomToken(32);
        db.LoginTokens.Add(new LoginToken
        {
            UserId = user.Id,
            TokenHash = ApiKeys.Hash(token),
            ExpiresAt = time.GetUtcNow().Add(lifetime),
        });
        await db.SaveChangesAsync(ct);

        // En el fragmento (#) el token no viaja al servidor ni queda en logs de proxies.
        // El panel lo canjea con POST: los antivirus de correo que abren enlaces no lo consumen.
        return platform.Value.PanelUrl($"acceder/{token}");
    }

    private static string Greeting(User user) => string.IsNullOrWhiteSpace(user.Name) ? "" : $" {user.Name}";
}
