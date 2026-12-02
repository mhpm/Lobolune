namespace SupportAgent.Infrastructure.AI;

/// <summary>Sección "AI" de la configuración.</summary>
public sealed class AiOptions
{
    public const string SectionName = "AI";

    /// <summary>Proveedor usado cuando el tenant no define uno.</summary>
    public string DefaultProvider { get; set; } = "openai";

    public string DefaultChatModel { get; set; } = "gemini-flash-lite-latest";

    /// <summary>Modelo (del mismo proveedor) al que se recurre si el principal falla. Vacío = sin respaldo.</summary>
    public string FallbackChatModel { get; set; } = "";

    /// <summary>Tiempo máximo de espera por intento HTTP al proveedor.</summary>
    public int RequestTimeoutSeconds { get; set; } = 30;

    public string EmbeddingProvider { get; set; } = "openai";

    public string EmbeddingModel { get; set; } = "text-embedding-3-small";

    /// <summary>Máximo de rondas modelo → tool → modelo por mensaje (protege costo y bucles).</summary>
    public int MaxToolIterations { get; set; } = 5;

    /// <summary>
    /// Proveedores compatibles con la API de OpenAI, por nombre. Para OpenAI basta la ApiKey;
    /// para otros (DeepSeek, Fireworks, Gemini, Ollama...) se indica también su Endpoint.
    /// </summary>
    public Dictionary<string, AiProviderOptions> Providers { get; set; } = new(StringComparer.OrdinalIgnoreCase);
}

public sealed class AiProviderOptions
{
    public string? ApiKey { get; set; }

    /// <summary>Vacío = https://api.openai.com/v1</summary>
    public string? Endpoint { get; set; }
}
