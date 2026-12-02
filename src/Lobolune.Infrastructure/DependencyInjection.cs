using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.AI;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Pgvector.EntityFrameworkCore;
using Lobolune.Core.Abstractions;
using Lobolune.Infrastructure.AI;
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
        services.AddSingleton<IEscalationNotifier, WebhookEscalationNotifier>();

        services.AddHttpClient(HttpToolFactory.ClientName, c => c.Timeout = TimeSpan.FromSeconds(15));
        services.AddHttpClient(WebhookEscalationNotifier.ClientName, c => c.Timeout = TimeSpan.FromSeconds(10));

        return services;
    }
}
