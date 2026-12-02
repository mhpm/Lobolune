using System.Security.Cryptography;
using System.Text;

namespace Lobolune.Infrastructure.Tenancy;

public static class ApiKeys
{
    public const string PublicPrefix = "pk_";
    public const string SecretPrefix = "sk_";

    public static string NewPublicKey() => PublicPrefix + RandomToken();

    public static string NewSecretKey() => SecretPrefix + RandomToken();

    /// <summary>Las claves secretas nunca se guardan en texto plano, solo su hash.</summary>
    public static string Hash(string key) =>
        Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(key)));

    /// <summary>Token aleatorio apto para URL: enlaces de acceso, sesiones, tokens de verificación.</summary>
    public static string RandomToken(int bytes = 24) =>
        Convert.ToBase64String(RandomNumberGenerator.GetBytes(bytes))
            .Replace('+', '-')
            .Replace('/', '_')
            .TrimEnd('=');
}
