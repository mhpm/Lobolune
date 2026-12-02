using Microsoft.EntityFrameworkCore;
using Lobolune.Api.Endpoints;
using Lobolune.Core.Domain;
using Lobolune.Infrastructure.Persistence;

namespace Lobolune.Api.Auth;

/// <summary>
/// Da acceso de dueño de la plataforma a los correos de <c>Admin:OwnerEmails</c>.
/// Así el dueño entra con su correo, como cualquier persona, sin compartir la clave de admin.
/// </summary>
public static class PlatformOwners
{
    public static async Task EnsureAsync(IServiceProvider services, IConfiguration configuration, ILogger logger)
    {
        var emails = ReadEmails(configuration, logger);
        if (emails.Count == 0)
        {
            return;
        }

        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var existing = await db.Users.Where(u => emails.Contains(u.Email)).ToListAsync();
        foreach (var email in emails)
        {
            var user = existing.FirstOrDefault(u => u.Email == email);
            if (user is null)
            {
                db.Users.Add(new User { Email = email, IsPlatformAdmin = true });
                logger.LogInformation("Dueño de la plataforma creado: {Email}", email);
            }
            else if (!user.IsPlatformAdmin)
            {
                user.IsPlatformAdmin = true;
                logger.LogInformation("{Email} ahora es dueño de la plataforma.", email);
            }
        }

        await db.SaveChangesAsync();
    }

    /// <summary>Acepta un arreglo en JSON o una lista separada por comas (cómodo en variables de entorno).</summary>
    private static List<string> ReadEmails(IConfiguration configuration, ILogger logger)
    {
        var section = configuration.GetSection("Admin:OwnerEmails");
        var raw = section.Value is { } single
            ? single.Split([',', ';'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            : section.GetChildren().Select(c => c.Value ?? "");

        var emails = new List<string>();
        foreach (var value in raw.Where(v => !string.IsNullOrWhiteSpace(v)))
        {
            if (AuthEndpoints.NormalizeEmail(value) is { } email)
            {
                if (!emails.Contains(email)) emails.Add(email);
            }
            else
            {
                logger.LogWarning("Admin:OwnerEmails tiene un correo no válido y se ignora: {Value}", value);
            }
        }

        return emails;
    }
}
