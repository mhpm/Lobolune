using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace Lobolune.Infrastructure.Channels.WhatsApp;

/// <summary>Mensaje entrante de WhatsApp, ya extraído del webhook de Meta.</summary>
public sealed record WhatsAppInbound(
    string PhoneNumberId,
    string From,
    string? ContactName,
    string MessageId,
    string Type,
    string? Text);

/// <summary>Lectura y validación del webhook de la WhatsApp Cloud API.</summary>
public static class WhatsAppWebhook
{
    /// <summary>Extrae los mensajes de todos los entry/changes. Ignora estados (entregado, leído...).</summary>
    public static IReadOnlyList<WhatsAppInbound> Parse(string json)
    {
        var result = new List<WhatsAppInbound>();
        using var doc = JsonDocument.Parse(json);
        if (!doc.RootElement.TryGetProperty("entry", out var entries))
        {
            return result;
        }

        foreach (var entry in entries.EnumerateArray())
        {
            if (!entry.TryGetProperty("changes", out var changes))
            {
                continue;
            }

            foreach (var change in changes.EnumerateArray())
            {
                if (!change.TryGetProperty("value", out var value)
                    || !value.TryGetProperty("metadata", out var metadata)
                    || !value.TryGetProperty("messages", out var messages))
                {
                    continue;
                }

                var phoneNumberId = metadata.GetProperty("phone_number_id").GetString()!;
                var names = new Dictionary<string, string>();
                if (value.TryGetProperty("contacts", out var contacts))
                {
                    foreach (var contact in contacts.EnumerateArray())
                    {
                        if (contact.TryGetProperty("wa_id", out var waId)
                            && contact.TryGetProperty("profile", out var profile)
                            && profile.TryGetProperty("name", out var name))
                        {
                            names[waId.GetString()!] = name.GetString()!;
                        }
                    }
                }

                foreach (var message in messages.EnumerateArray())
                {
                    var from = message.GetProperty("from").GetString()!;
                    var type = message.GetProperty("type").GetString() ?? "unknown";
                    result.Add(new WhatsAppInbound(
                        phoneNumberId,
                        from,
                        names.GetValueOrDefault(from),
                        message.GetProperty("id").GetString()!,
                        type,
                        ReadText(message, type)));
                }
            }
        }

        return result;
    }

    /// <summary>Texto del mensaje: texto normal, o el título elegido en botones y listas interactivas.</summary>
    private static string? ReadText(JsonElement message, string type) => type switch
    {
        "text" => message.GetProperty("text").GetProperty("body").GetString(),
        "button" => message.GetProperty("button").GetProperty("text").GetString(),
        "interactive" when message.GetProperty("interactive").TryGetProperty("button_reply", out var b) => b.GetProperty("title").GetString(),
        "interactive" when message.GetProperty("interactive").TryGetProperty("list_reply", out var l) => l.GetProperty("title").GetString(),
        _ => null,
    };

    /// <summary>Valida X-Hub-Signature-256 ("sha256=" + HMAC-SHA256 del cuerpo con el secreto de la app).</summary>
    public static bool IsSignatureValid(byte[] body, string? signatureHeader, string appSecret)
    {
        const string prefix = "sha256=";
        if (string.IsNullOrEmpty(signatureHeader) || !signatureHeader.StartsWith(prefix, StringComparison.Ordinal))
        {
            return false;
        }

        byte[] provided;
        try
        {
            provided = Convert.FromHexString(signatureHeader[prefix.Length..]);
        }
        catch (FormatException)
        {
            return false;
        }

        var expected = HMACSHA256.HashData(Encoding.UTF8.GetBytes(appSecret), body);
        return CryptographicOperations.FixedTimeEquals(expected, provided);
    }
}
