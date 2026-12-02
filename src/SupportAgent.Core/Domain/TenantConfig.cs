namespace SupportAgent.Core.Domain;

/// <summary>
/// Configuración del agente para un tenant. Se guarda como JSON (jsonb), así que
/// agregar opciones nuevas no requiere migraciones.
/// </summary>
public sealed class TenantConfig
{
    public PersonaSettings Persona { get; set; } = new();

    /// <summary>Reglas de negocio obligatorias, en lenguaje natural.</summary>
    public List<string> Rules { get; set; } = [];

    public LlmSettings Llm { get; set; } = new();

    /// <summary>Acciones sobre los sistemas del cliente (APIs HTTP) que el agente puede ejecutar.</summary>
    public List<ToolDefinition> Tools { get; set; } = [];

    public EscalationSettings Escalation { get; set; } = new();

    public WidgetSettings Widget { get; set; } = new();

    /// <summary>
    /// Orígenes (https://app.cliente.com) desde los que se acepta la clave pública.
    /// Sin orígenes configurados, la clave pública queda deshabilitada.
    /// </summary>
    public List<string> AllowedOrigins { get; set; } = [];

    /// <summary>Cuántos fragmentos de conocimiento se agregan al prompt.</summary>
    public int KnowledgeResults { get; set; } = 5;
}

public sealed class PersonaSettings
{
    public string AssistantName { get; set; } = "Asistente";

    /// <summary>Si está vacío se usa el nombre del tenant.</summary>
    public string CompanyName { get; set; } = "";

    public string Tone { get; set; } = "amable, claro y profesional";

    public string Language { get; set; } = "es";

    /// <summary>Instrucciones libres adicionales para este tenant.</summary>
    public string? ExtraInstructions { get; set; }
}

public sealed class LlmSettings
{
    /// <summary>Nombre del proveedor en AI:Providers (openai, deepseek, ollama...). Vacío = el default.</summary>
    public string Provider { get; set; } = "";

    /// <summary>Modelo. Vacío = AI:DefaultChatModel.</summary>
    public string Model { get; set; } = "";

    public float? Temperature { get; set; } = 0.2f;

    public int MaxOutputTokens { get; set; } = 800;
}

public enum ToolAuth
{
    /// <summary>Sin autenticación.</summary>
    None,

    /// <summary>Bearer con <see cref="Tenant.ToolsSecret"/> (servicio a servicio).</summary>
    TenantSecret,

    /// <summary>Bearer con el token del usuario final que llega en X-End-User-Token.</summary>
    EndUserToken,
}

/// <summary>
/// Una API del cliente expuesta al agente como herramienta. Los parámetros cuyo nombre
/// aparece en la URL como {nombre} van en la ruta; el resto va en el query string
/// (GET/DELETE) o en un body JSON (POST/PUT/PATCH).
/// </summary>
public sealed class ToolDefinition
{
    public string Name { get; set; } = "";

    /// <summary>Cuándo usarla; el modelo decide en base a este texto.</summary>
    public string Description { get; set; } = "";

    public string Method { get; set; } = "GET";

    /// <summary>Ej: https://api.cliente.com/orders/{order_id}</summary>
    public string Url { get; set; } = "";

    public ToolAuth Auth { get; set; } = ToolAuth.None;

    public List<ToolParameter> Parameters { get; set; } = [];

    /// <summary>Si modifica datos: el agente debe pedir confirmación explícita antes de usarla.</summary>
    public bool RequiresConfirmation { get; set; }

    public Dictionary<string, string> Headers { get; set; } = [];
}

public sealed class ToolParameter
{
    public string Name { get; set; } = "";

    /// <summary>string, number, integer o boolean.</summary>
    public string Type { get; set; } = "string";

    public string Description { get; set; } = "";

    public bool Required { get; set; } = true;
}

public sealed class EscalationSettings
{
    /// <summary>Se llama con un POST JSON cuando una conversación pasa a un humano.</summary>
    public string? WebhookUrl { get; set; }

    public string HandoffMessage { get; set; } =
        "Te comunico con una persona de nuestro equipo. Te responderán por este mismo medio lo antes posible.";

    public string PendingHumanMessage { get; set; } =
        "Tu caso ya está con una persona de nuestro equipo. Recibimos tu mensaje y te responderán pronto.";

    /// <summary>Temas que siempre se derivan a un humano (ej: "reclamos legales").</summary>
    public List<string> AlwaysEscalateTopics { get; set; } = [];
}

public sealed class WidgetSettings
{
    public string Title { get; set; } = "Soporte";

    public string WelcomeMessage { get; set; } = "¡Hola! ¿En qué te puedo ayudar?";

    public string PrimaryColor { get; set; } = "#2563eb";
}
