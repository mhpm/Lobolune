using Microsoft.Extensions.Configuration;
using Npgsql;

namespace Lobolune.Infrastructure.Persistence;

/// <summary>
/// Lee la conexión a PostgreSQL. Acepta el formato de Npgsql (Host=…;Database=…) y también
/// la URL que dan Render, Neon, Supabase o Railway (postgresql://usuario:clave@host:puerto/base).
/// </summary>
public static class DatabaseConnection
{
    private const string Missing =
        "Falta la conexión a PostgreSQL. Define la variable de entorno ConnectionStrings__Default " +
        "(o DATABASE_URL) con la URL de la base, ej. postgresql://usuario:clave@host:5432/base, " +
        "o en formato Host=…;Database=…;Username=…;Password=…";

    public static string Resolve(IConfiguration configuration)
    {
        var value = configuration.GetConnectionString("Default");
        if (string.IsNullOrWhiteSpace(value))
        {
            value = configuration["DATABASE_URL"];
        }

        if (string.IsNullOrWhiteSpace(value))
        {
            throw new InvalidOperationException(Missing);
        }

        return Normalize(value.Trim().Trim('"', '\''));
    }

    public static string Normalize(string value)
    {
        if (value.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase)
            || value.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase))
        {
            return FromUrl(value);
        }

        NpgsqlConnectionStringBuilder builder;
        try
        {
            builder = new NpgsqlConnectionStringBuilder(value);
        }
        catch (ArgumentException e)
        {
            throw new InvalidOperationException($"La conexión a PostgreSQL no tiene un formato válido: {e.Message} {Missing}");
        }

        if (string.IsNullOrWhiteSpace(builder.Host))
        {
            throw new InvalidOperationException($"La conexión a PostgreSQL no indica el servidor (Host). {Missing}");
        }

        return builder.ConnectionString;
    }

    private static string FromUrl(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || string.IsNullOrEmpty(uri.Host))
        {
            throw new InvalidOperationException($"La URL de PostgreSQL no es válida. {Missing}");
        }

        var credentials = uri.UserInfo.Split(':', 2);
        var builder = new NpgsqlConnectionStringBuilder
        {
            Host = uri.Host,
            Port = uri.IsDefaultPort || uri.Port <= 0 ? 5432 : uri.Port,
            Database = Uri.UnescapeDataString(uri.AbsolutePath.TrimStart('/')),
            Username = Uri.UnescapeDataString(credentials[0]),
            Password = credentials.Length > 1 ? Uri.UnescapeDataString(credentials[1]) : null,
        };

        // Parámetros de la URL: sslmode=require es el más común en los hostings.
        foreach (var pair in uri.Query.TrimStart('?').Split('&', StringSplitOptions.RemoveEmptyEntries))
        {
            var parts = pair.Split('=', 2);
            var key = Uri.UnescapeDataString(parts[0]);
            var value = parts.Length > 1 ? Uri.UnescapeDataString(parts[1]) : "";
            if (key.Equals("sslmode", StringComparison.OrdinalIgnoreCase) && Enum.TryParse<SslMode>(value, ignoreCase: true, out var ssl))
            {
                builder.SslMode = ssl;
            }
        }

        return builder.ConnectionString;
    }
}
