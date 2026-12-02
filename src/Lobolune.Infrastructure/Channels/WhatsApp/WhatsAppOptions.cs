namespace Lobolune.Infrastructure.Channels.WhatsApp;

public sealed class WhatsAppOptions
{
    public const string SectionName = "WhatsApp";

    /// <summary>URL base de la Graph API de Meta, con versión.</summary>
    public string GraphBaseUrl { get; set; } = "https://graph.facebook.com/v23.0";

    /// <summary>
    /// Opcional, para cuando todas las empresas usan una sola app de Meta (modo proveedor de tecnología):
    /// secreto de esa app para validar firmas. Si cada empresa usa su propia app, va en su conexión.
    /// </summary>
    public string? AppSecret { get; set; }

    /// <summary>Opcional, mismo caso: token de verificación del webhook compartido.</summary>
    public string? VerifyToken { get; set; }
}
