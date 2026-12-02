using System.Text.RegularExpressions;

namespace SupportAgent.Core.Domain;

public static partial class TenantConfigValidator
{
    private static readonly string[] AllowedMethods = ["GET", "POST", "PUT", "PATCH", "DELETE"];
    private static readonly string[] AllowedTypes = ["string", "number", "integer", "boolean"];

    /// <summary>Devuelve los errores de la configuración; vacío si es válida.</summary>
    public static IReadOnlyList<string> Validate(TenantConfig config)
    {
        var errors = new List<string>();

        if (config.KnowledgeResults is < 0 or > 20)
        {
            errors.Add("knowledgeResults debe estar entre 0 y 20.");
        }

        foreach (var origin in config.AllowedOrigins)
        {
            if (origin != "*" && !Uri.TryCreate(origin, UriKind.Absolute, out _))
            {
                errors.Add($"allowedOrigins: '{origin}' no es una URL válida.");
            }
        }

        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var tool in config.Tools)
        {
            var prefix = $"tools[{tool.Name}]";
            if (!ToolName().IsMatch(tool.Name))
            {
                errors.Add($"{prefix}: el nombre debe tener solo letras, números, '_' o '-' (máx. 64).");
            }

            if (!names.Add(tool.Name))
            {
                errors.Add($"{prefix}: nombre duplicado.");
            }

            if (string.IsNullOrWhiteSpace(tool.Description))
            {
                errors.Add($"{prefix}: falta la descripción (el modelo la usa para decidir cuándo llamarla).");
            }

            if (!AllowedMethods.Contains(tool.Method.ToUpperInvariant()))
            {
                errors.Add($"{prefix}: método '{tool.Method}' no soportado.");
            }

            var sampleUrl = Placeholder().Replace(tool.Url, "x");
            if (!Uri.TryCreate(sampleUrl, UriKind.Absolute, out var uri) || uri.Scheme is not ("https" or "http"))
            {
                errors.Add($"{prefix}: la URL debe ser absoluta http(s).");
            }
            else if (Authority(tool.Url).Contains('{'))
            {
                errors.Add($"{prefix}: el host de la URL no puede tener parámetros.");
            }

            foreach (var parameter in tool.Parameters)
            {
                if (!ToolName().IsMatch(parameter.Name))
                {
                    errors.Add($"{prefix}: parámetro '{parameter.Name}' con nombre inválido.");
                }

                if (!AllowedTypes.Contains(parameter.Type))
                {
                    errors.Add($"{prefix}: parámetro '{parameter.Name}' con tipo '{parameter.Type}' no soportado.");
                }
            }
        }

        return errors;
    }

    /// <summary>La parte "esquema://host:puerto" de una URL plantilla, sin interpretar los {parámetros}.</summary>
    public static string Authority(string urlTemplate)
    {
        var schemeEnd = urlTemplate.IndexOf("://", StringComparison.Ordinal);
        var start = schemeEnd < 0 ? 0 : schemeEnd + 3;
        var end = urlTemplate.IndexOfAny(['/', '?', '#'], start);
        return end < 0 ? urlTemplate : urlTemplate[..end];
    }

    [GeneratedRegex("^[a-zA-Z0-9_-]{1,64}$")]
    private static partial Regex ToolName();

    [GeneratedRegex(@"\{[^}]+\}")]
    private static partial Regex Placeholder();
}
