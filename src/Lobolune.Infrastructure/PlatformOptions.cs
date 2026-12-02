namespace Lobolune.Infrastructure;

public sealed class PlatformOptions
{
    public const string SectionName = "App";

    /// <summary>URL pública de Lobolune, para los enlaces de los correos y la URL del webhook de WhatsApp.</summary>
    public string PublicBaseUrl { get; set; } = "http://localhost:5080";

    public string PanelUrl(string hashPath) => $"{PublicBaseUrl.TrimEnd('/')}/panel/#/{hashPath.TrimStart('/')}";
}
