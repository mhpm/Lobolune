using System.Net;
using System.Net.Mail;
using System.Threading.Channels;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Lobolune.Core.Abstractions;

namespace Lobolune.Infrastructure.Email;

public sealed class EmailOptions
{
    public const string SectionName = "Email";

    /// <summary>"log" (solo escribe el correo en el log, para desarrollo) o "smtp".</summary>
    public string Provider { get; set; } = "log";

    public string From { get; set; } = "Lobolune <no-reply@lobolune.local>";

    public string? SmtpHost { get; set; }

    public int SmtpPort { get; set; } = 587;

    public string? SmtpUser { get; set; }

    public string? SmtpPassword { get; set; }

    public bool SmtpEnableSsl { get; set; } = true;
}

/// <summary>Transporte real del correo. El resto del código usa <see cref="IEmailSender"/>, que encola.</summary>
public interface IEmailTransport
{
    Task SendAsync(EmailMessage message, CancellationToken cancellationToken);
}

/// <summary>Encola el correo y regresa al momento: un SMTP lento no retrasa la respuesta del chat.</summary>
public sealed class QueuedEmailSender : IEmailSender
{
    private readonly Channel<EmailMessage> _queue = Channel.CreateUnbounded<EmailMessage>();

    internal ChannelReader<EmailMessage> Reader => _queue.Reader;

    public Task SendAsync(EmailMessage message, CancellationToken cancellationToken) =>
        _queue.Writer.WriteAsync(message, cancellationToken).AsTask();
}

public sealed class EmailDeliveryWorker(
    QueuedEmailSender queue,
    IServiceProvider services,
    ILogger<EmailDeliveryWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var message in queue.Reader.ReadAllAsync(stoppingToken))
        {
            try
            {
                await services.GetRequiredService<IEmailTransport>().SendAsync(message, stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogError(ex, "No se pudo enviar el correo a {To}: {Subject}", message.To, message.Subject);
            }
        }
    }
}

public sealed class LogEmailTransport(ILogger<LogEmailTransport> logger) : IEmailTransport
{
    public Task SendAsync(EmailMessage message, CancellationToken cancellationToken)
    {
        logger.LogInformation("Correo (no enviado, Email:Provider=log) para {To}\nAsunto: {Subject}\n{Text}", message.To, message.Subject, message.Text);
        return Task.CompletedTask;
    }
}

/// <summary>SMTP: sirve con Resend, SendGrid, Amazon SES, Google Workspace o el servidor de correo propio.</summary>
public sealed class SmtpEmailTransport(IOptions<EmailOptions> options) : IEmailTransport
{
    public async Task SendAsync(EmailMessage message, CancellationToken cancellationToken)
    {
        var o = options.Value;
        using var client = new SmtpClient(o.SmtpHost, o.SmtpPort) { EnableSsl = o.SmtpEnableSsl };
        if (!string.IsNullOrEmpty(o.SmtpUser))
        {
            client.Credentials = new NetworkCredential(o.SmtpUser, o.SmtpPassword);
        }

        using var mail = new MailMessage { From = new MailAddress(o.From), Subject = message.Subject, Body = message.Text };
        mail.To.Add(message.To);
        if (message.Html is not null)
        {
            mail.AlternateViews.Add(AlternateView.CreateAlternateViewFromString(message.Html, null, "text/html"));
        }

        await client.SendMailAsync(mail, cancellationToken);
    }
}
