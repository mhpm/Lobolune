using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.AI;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Pgvector.EntityFrameworkCore;
using Lobolune.Core.Abstractions;
using Lobolune.Infrastructure.AI;
using Lobolune.Infrastructure.Channels;
using Lobolune.Infrastructure.Channels.WhatsApp;
using Lobolune.Infrastructure.Email;
using Lobolune.Infrastructure.Escalation;
using Lobolune.Infrastructure.Knowledge;
using Lobolune.Infrastructure.Persistence;
using Lobolune.Infrastructure.Tenancy;
using Lobolune.Infrastructure.Tools;

namespace Lobolune.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddLoboluneInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("Default")
            ?? throw new InvalidOperationException("Falta ConnectionStrings:Default.");

        services.Configure<AiOptions>(configuration.GetSection(AiOptions.SectionName));
        services.Configure<PlatformOptions>(configuration.GetSection(PlatformOptions.SectionName));
        services.Configure<EmailOptions>(configuration.GetSection(EmailOptions.SectionName));
        services.Configure<WhatsAppOptions>(configuration.GetSection(WhatsAppOptions.SectionName));
        services.AddSingleton(TimeProvider.System);

        services.AddDbContext<AppDbContext>(options =>
            options.UseNpgsql(connectionString, npgsql => npgsql.UseVector()));

        services.AddScoped<ITenantContext, TenantContext>();
        services.AddScoped<IConversationStore, ConversationStore>();
        services.AddScoped<IKnowledgeBase, PgVectorKnowledgeBase>();

        services.AddSingleton<AiClientFactory>();
        services.AddSingleton<IChatClientProvider>(sp => sp.GetRequiredService<AiClientFactory>());
        services.AddSingleton<IEmbeddingGenerator<string, Embedding<float>>>(sp =>
            sp.GetRequiredService<AiClientFactory>().CreateEmbeddingGenerator());

        services.AddSingleton<IToolFactory, HttpToolFactory>();

        // Aviso de escalamiento: webhook de la empresa + correo a su equipo.
        services.AddSingleton<WebhookEscalationNotifier>();
        services.AddScoped<IEscalationNotifier, EscalationNotifier>();

        // Correo: se encola y lo envía un worker en segundo plano.
        services.AddSingleton<QueuedEmailSender>();
        services.AddSingleton<IEmailSender>(sp => sp.GetRequiredService<QueuedEmailSender>());
        services.AddHostedService<EmailDeliveryWorker>();
        if (string.Equals(configuration["Email:Provider"], "smtp", StringComparison.OrdinalIgnoreCase))
        {
            services.AddSingleton<IEmailTransport, SmtpEmailTransport>();
        }
        else
        {
            services.AddSingleton<IEmailTransport, LogEmailTransport>();
        }

        // Canales: cada canal "push" registra su IChannelSender.
        services.AddScoped<IChannelDispatcher, ChannelDispatcher>();
        services.AddScoped<IChannelSender, WhatsAppSender>();

        services.AddHttpClient(HttpToolFactory.ClientName, c => c.Timeout = TimeSpan.FromSeconds(15));
        services.AddHttpClient(WebhookEscalationNotifier.ClientName, c => c.Timeout = TimeSpan.FromSeconds(10));
        services.AddHttpClient(WhatsAppSender.ClientName, c => c.Timeout = TimeSpan.FromSeconds(15));

        return services;
    }
}
