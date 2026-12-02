using System.ClientModel;
using System.ClientModel.Primitives;
using System.Collections.Concurrent;
using Microsoft.Extensions.AI;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using OpenAI;
using SupportAgent.Core.Abstractions;
using SupportAgent.Core.Domain;
using SupportAgent.Infrastructure.Persistence;

namespace SupportAgent.Infrastructure.AI;

/// <summary>
/// Crea los clientes de IA detrás de las abstracciones de Microsoft.Extensions.AI.
/// Es el único lugar que conoce al proveedor concreto: el resto del código usa
/// <see cref="IChatClient"/> e <see cref="IEmbeddingGenerator{TInput,TEmbedding}"/>.
/// </summary>
public sealed class AiClientFactory(IOptions<AiOptions> options, ILoggerFactory loggerFactory) : IChatClientProvider
{
    private readonly ConcurrentDictionary<string, OpenAIClient> _providers = new(StringComparer.OrdinalIgnoreCase);
    private readonly ConcurrentDictionary<(string Provider, string Model), IChatClient> _chatClients = new();

    public IChatClient GetChatClient(LlmSettings settings)
    {
        var ai = options.Value;
        var provider = string.IsNullOrWhiteSpace(settings.Provider) ? ai.DefaultProvider : settings.Provider;
        var model = string.IsNullOrWhiteSpace(settings.Model) ? ai.DefaultChatModel : settings.Model;

        return _chatClients.GetOrAdd((provider, model), key =>
        {
            var client = GetProvider(key.Provider).GetChatClient(key.Model).AsIChatClient();

            // El respaldo solo aplica al modelo por defecto del proveedor por defecto: si un tenant
            // eligió explícitamente otro modelo, se respeta su elección.
            var useFallback = !string.IsNullOrWhiteSpace(ai.FallbackChatModel)
                && string.Equals(key.Provider, ai.DefaultProvider, StringComparison.OrdinalIgnoreCase)
                && key.Model != ai.FallbackChatModel;

            if (useFallback)
            {
                client = new FallbackChatClient(
                    client,
                    GetProvider(key.Provider).GetChatClient(ai.FallbackChatModel).AsIChatClient(),
                    loggerFactory.CreateLogger<FallbackChatClient>());
            }

            return new ChatClientBuilder(client)
                .UseFunctionInvocation(loggerFactory, f => f.MaximumIterationsPerRequest = ai.MaxToolIterations)
                .Build();
        });
    }

    public IEmbeddingGenerator<string, Embedding<float>> CreateEmbeddingGenerator()
    {
        var ai = options.Value;
        return GetProvider(ai.EmbeddingProvider)
            .GetEmbeddingClient(ai.EmbeddingModel)
            .AsIEmbeddingGenerator(KnowledgeChunk.EmbeddingDimensions);
    }

    /// <summary>Ids de modelos que expone un proveedor (para elegir el modelo exacto en la config).</summary>
    public async Task<IReadOnlyList<string>> ListModelsAsync(string providerName, CancellationToken cancellationToken)
    {
        var models = await GetProvider(providerName).GetOpenAIModelClient().GetModelsAsync(cancellationToken);
        return models.Value.Select(m => m.Id).Order().ToList();
    }

    private OpenAIClient GetProvider(string name) => _providers.GetOrAdd(name, n =>
    {
        if (!options.Value.Providers.TryGetValue(n, out var provider) || string.IsNullOrWhiteSpace(provider.ApiKey))
        {
            throw new InvalidOperationException(
                $"El proveedor de IA '{n}' no está configurado. Define AI:Providers:{n}:ApiKey " +
                "(y AI:Providers:{n}:Endpoint si no es OpenAI).");
        }

        var clientOptions = new OpenAIClientOptions
        {
            NetworkTimeout = TimeSpan.FromSeconds(options.Value.RequestTimeoutSeconds),
        };
        clientOptions.AddPolicy(new ToolCallExtraContentPolicy(), PipelinePosition.PerCall);
        if (!string.IsNullOrWhiteSpace(provider.Endpoint))
        {
            clientOptions.Endpoint = new Uri(provider.Endpoint);
        }

        return new OpenAIClient(new ApiKeyCredential(provider.ApiKey), clientOptions);
    });
}
