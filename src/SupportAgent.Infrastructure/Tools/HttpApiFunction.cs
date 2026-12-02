using System.Globalization;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.AI;
using Microsoft.Extensions.Logging;
using SupportAgent.Core.Abstractions;
using SupportAgent.Core.Domain;

namespace SupportAgent.Infrastructure.Tools;

/// <summary>
/// Una <see cref="ToolDefinition"/> del tenant expuesta al modelo como función.
/// Cuando el modelo la llama, hace la petición HTTP a la API del cliente y le devuelve la respuesta.
/// </summary>
public sealed class HttpApiFunction : AIFunction
{
    private const int MaxResponseChars = 6000;

    private readonly ToolDefinition _definition;
    private readonly Tenant _tenant;
    private readonly ToolInvocationContext _context;
    private readonly HttpClient _http;
    private readonly ILogger _logger;
    private readonly JsonElement _schema;

    public HttpApiFunction(
        ToolDefinition definition,
        Tenant tenant,
        ToolInvocationContext context,
        HttpClient http,
        ILogger logger)
    {
        _definition = definition;
        _tenant = tenant;
        _context = context;
        _http = http;
        _logger = logger;
        _schema = BuildSchema(definition);
    }

    public override string Name => _definition.Name;

    public override string Description => _definition.RequiresConfirmation
        ? $"{_definition.Description} IMPORTANTE: modifica datos; úsala solo después de que el usuario confirme explícitamente."
        : _definition.Description;

    public override JsonElement JsonSchema => _schema;

    protected override async ValueTask<object?> InvokeCoreAsync(
        AIFunctionArguments arguments,
        CancellationToken cancellationToken)
    {
        if (_definition.Auth == ToolAuth.EndUserToken && string.IsNullOrEmpty(_context.EndUserToken))
        {
            return "No se pudo consultar: el usuario no ha iniciado sesión. Pídele que inicie sesión en la plataforma.";
        }

        if (_definition.Auth == ToolAuth.TenantSecret && string.IsNullOrEmpty(_tenant.ToolsSecret))
        {
            _logger.LogWarning("Tenant {Tenant}: la tool {Tool} requiere ToolsSecret y no está configurado", _tenant.Slug, Name);
            return "La herramienta no está disponible en este momento.";
        }

        var values = new Dictionary<string, object?>(StringComparer.OrdinalIgnoreCase);
        foreach (var parameter in _definition.Parameters)
        {
            if (arguments.TryGetValue(parameter.Name, out var value) && value is not null)
            {
                values[parameter.Name] = value;
            }
            else if (parameter.Required)
            {
                return $"Falta el dato '{parameter.Name}'. Pídeselo al usuario.";
            }
        }

        // Parámetros {nombre} de la URL: siempre escapados, así no pueden alterar el host ni la ruta.
        var url = _definition.Url;
        var remaining = new Dictionary<string, object?>(values, StringComparer.OrdinalIgnoreCase);
        foreach (var (name, value) in values)
        {
            var placeholder = "{" + name + "}";
            if (url.Contains(placeholder, StringComparison.OrdinalIgnoreCase))
            {
                url = url.Replace(placeholder, Uri.EscapeDataString(ToText(value)), StringComparison.OrdinalIgnoreCase);
                remaining.Remove(name);
            }
        }

        var method = new HttpMethod(_definition.Method.ToUpperInvariant());
        HttpContent? content = null;
        if (method == HttpMethod.Get || method == HttpMethod.Delete)
        {
            if (remaining.Count > 0)
            {
                var query = string.Join("&", remaining.Select(kv =>
                    $"{Uri.EscapeDataString(kv.Key)}={Uri.EscapeDataString(ToText(kv.Value))}"));
                url += (url.Contains('?') ? "&" : "?") + query;
            }
        }
        else
        {
            content = JsonContent.Create(remaining);
        }

        if (!IsAllowedTarget(url))
        {
            _logger.LogWarning("Tenant {Tenant}: URL de la tool {Tool} rechazada", _tenant.Slug, Name);
            return "La herramienta no está disponible en este momento.";
        }

        using var request = new HttpRequestMessage(method, url) { Content = content };
        foreach (var (header, value) in _definition.Headers)
        {
            request.Headers.TryAddWithoutValidation(header, value);
        }

        request.Headers.Authorization = _definition.Auth switch
        {
            ToolAuth.TenantSecret => new AuthenticationHeaderValue("Bearer", _tenant.ToolsSecret),
            ToolAuth.EndUserToken => new AuthenticationHeaderValue("Bearer", _context.EndUserToken),
            _ => request.Headers.Authorization,
        };

        try
        {
            using var response = await _http.SendAsync(request, cancellationToken);
            var body = Truncate(await response.Content.ReadAsStringAsync(cancellationToken), MaxResponseChars);

            _logger.LogInformation(
                "Tenant {Tenant}: tool {Tool} {Method} → HTTP {Status}",
                _tenant.Slug,
                Name,
                method,
                (int)response.StatusCode);

            return response.IsSuccessStatusCode
                ? body
                : $"La herramienta respondió con error HTTP {(int)response.StatusCode}. Detalle: {Truncate(body, 500)}";
        }
        catch (Exception ex) when (ex is HttpRequestException || (ex is TaskCanceledException && !cancellationToken.IsCancellationRequested))
        {
            _logger.LogWarning(ex, "Tenant {Tenant}: la tool {Tool} falló", _tenant.Slug, Name);
            return "La herramienta no está disponible en este momento. Ofrece al usuario intentarlo más tarde o hablar con una persona.";
        }
    }

    /// <summary>El host final debe ser el de la plantilla configurada; http solo se permite contra localhost.</summary>
    private bool IsAllowedTarget(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var target) ||
            !Uri.TryCreate(TenantConfigValidator.Authority(_definition.Url), UriKind.Absolute, out var expected))
        {
            return false;
        }

        var sameAuthority = string.Equals(target.Host, expected.Host, StringComparison.OrdinalIgnoreCase)
            && target.Port == expected.Port
            && target.Scheme == expected.Scheme;

        return sameAuthority && (target.Scheme == Uri.UriSchemeHttps || target.IsLoopback);
    }

    private static JsonElement BuildSchema(ToolDefinition definition)
    {
        var properties = new JsonObject();
        foreach (var parameter in definition.Parameters)
        {
            properties[parameter.Name] = new JsonObject
            {
                ["type"] = parameter.Type,
                ["description"] = parameter.Description,
            };
        }

        var required = new JsonArray();
        foreach (var parameter in definition.Parameters.Where(p => p.Required))
        {
            required.Add(parameter.Name);
        }

        var schema = new JsonObject
        {
            ["type"] = "object",
            ["properties"] = properties,
            ["required"] = required,
        };

        return JsonSerializer.SerializeToElement(schema);
    }

    private static string ToText(object? value) => value switch
    {
        null => "",
        JsonElement { ValueKind: JsonValueKind.String } e => e.GetString() ?? "",
        JsonElement e => e.GetRawText(),
        _ => Convert.ToString(value, CultureInfo.InvariantCulture) ?? "",
    };

    private static string Truncate(string text, int max) =>
        text.Length <= max ? text : string.Concat(text.AsSpan(0, max), "…");
}
