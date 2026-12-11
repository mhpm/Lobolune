using System.Collections.Concurrent;
using System.Text.RegularExpressions;
using Lobolune.Core.Abstractions;

namespace Lobolune.Api.Tests;

/// <summary>Guarda los correos en memoria para que las pruebas lean los enlaces que el sistema enviaría.</summary>
public sealed partial class CapturingEmailSender : IEmailSender
{
    private readonly ConcurrentQueue<EmailMessage> _sent = new();

    public IReadOnlyList<EmailMessage> Sent => _sent.ToArray();

    public Task SendAsync(EmailMessage message, CancellationToken cancellationToken)
    {
        _sent.Enqueue(message);
        return Task.CompletedTask;
    }

    /// <summary>Token del último correo enviado a ese destinatario (último segmento de #/acceder/ o #/restablecer/).</summary>
    public string LastTokenFor(string email)
    {
        var message = Sent.LastOrDefault(m => string.Equals(m.To, email, StringComparison.OrdinalIgnoreCase))
            ?? throw new InvalidOperationException($"No se envió ningún correo a {email}.");
        var match = TokenUrl().Match(message.Text);
        if (!match.Success && message.Html is not null)
            match = TokenUrl().Match(message.Html);
        return match.Success
            ? match.Groups[1].Value
            : throw new InvalidOperationException($"El correo a {email} no contiene un enlace con token.");
    }

    [GeneratedRegex(@"#/(?:acceder|restablecer)/([A-Za-z0-9_\-]+)")]
    private static partial Regex TokenUrl();
}
