using System.Security.Cryptography;
using System.Text;

namespace SupportAgent.Infrastructure.Tenancy;

public static class ApiKeys
{
    public const string PublicPrefix = "pk_";
    public const string SecretPrefix = "sk_";

    public static string NewPublicKey() => PublicPrefix + RandomToken();

    public static string NewSecretKey() => SecretPrefix + RandomToken();

    /// <summary>Las claves secretas nunca se guardan en texto plano, solo su hash.</summary>
    public static string Hash(string key) =>
        Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(key)));

    private static string RandomToken() =>
        Convert.ToBase64String(RandomNumberGenerator.GetBytes(24))
            .Replace('+', '-')
            .Replace('/', '_')
            .TrimEnd('=');
}
