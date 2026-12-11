using Microsoft.AspNetCore.Identity;
using Lobolune.Core.Domain;

namespace Lobolune.Api.Auth;

public enum PasswordCheck
{
    Ok,
    Wrong,
    LockedOut,
}

/// <summary>Política, hash (PBKDF2 de ASP.NET Identity) y bloqueo por intentos fallidos. Singleton.</summary>
public sealed class Passwords(TimeProvider time)
{
    public const int MinLength = 10;
    public const int MaxLength = 128;
    public const int MaxFailures = 5;
    public static readonly TimeSpan LockoutDuration = TimeSpan.FromMinutes(15);

    private readonly PasswordHasher<User> _hasher = new();

    // Hash ficticio calculado una sola vez: verificar contra él cuesta lo mismo que contra uno real.
    private static readonly Lazy<string> DummyHash = new(() =>
        new PasswordHasher<User>().HashPassword(new User { Email = "dummy@lobolune.invalid" }, "dummy-password-not-used"));

    /// <summary>Mensaje de error en español si la contraseña no cumple la política; null si vale.</summary>
    public static string? Validate(string? password, string email)
    {
        if (string.IsNullOrEmpty(password) || password.Length < MinLength)
        {
            return $"La contraseña debe tener al menos {MinLength} caracteres.";
        }

        if (password.Length > MaxLength)
        {
            return $"La contraseña no puede tener más de {MaxLength} caracteres.";
        }

        if (string.Equals(password.Trim(), email.Trim(), StringComparison.OrdinalIgnoreCase))
        {
            return "La contraseña no puede ser tu correo.";
        }

        return null;
    }

    public string Hash(User user, string password) => _hasher.HashPassword(user, password);

    /// <summary>
    /// Verifica la contraseña y actualiza el contador de fallos y el bloqueo en la entidad (no guarda).
    /// Con <paramref name="user"/> nulo gasta el mismo tiempo contra un hash ficticio y devuelve <see cref="PasswordCheck.Wrong"/>.
    /// </summary>
    public PasswordCheck Check(User? user, string password)
    {
        if (user is null || user.PasswordHash is null)
        {
            _hasher.VerifyHashedPassword(new User { Email = "dummy@lobolune.invalid" }, DummyHash.Value, password);
            return PasswordCheck.Wrong;
        }

        var now = time.GetUtcNow();
        if (user.LockoutEndsAt is { } until)
        {
            if (until > now)
            {
                return PasswordCheck.LockedOut;
            }

            // El bloqueo ya venció: se empieza de cero.
            user.LockoutEndsAt = null;
            user.FailedLoginCount = 0;
        }

        var result = _hasher.VerifyHashedPassword(user, user.PasswordHash, password);
        if (result == PasswordVerificationResult.Failed)
        {
            user.FailedLoginCount++;
            if (user.FailedLoginCount >= MaxFailures)
            {
                user.LockoutEndsAt = now.Add(LockoutDuration);
            }

            return PasswordCheck.Wrong;
        }

        if (result == PasswordVerificationResult.SuccessRehashNeeded)
        {
            user.PasswordHash = _hasher.HashPassword(user, password);
        }

        user.FailedLoginCount = 0;
        user.LockoutEndsAt = null;
        return PasswordCheck.Ok;
    }

    /// <summary>Comprueba la contraseña sin tocar el contador de fallos ni el bloqueo.</summary>
    public bool Matches(User user, string password) =>
        user.PasswordHash is not null
        && _hasher.VerifyHashedPassword(user, user.PasswordHash, password) != PasswordVerificationResult.Failed;

    /// <summary>Guarda una contraseña nueva y limpia el bloqueo (no guarda en la base).</summary>
    public void Set(User user, string password)
    {
        user.PasswordHash = Hash(user, password);
        user.PasswordChangedAt = time.GetUtcNow();
        user.FailedLoginCount = 0;
        user.LockoutEndsAt = null;
    }
}
