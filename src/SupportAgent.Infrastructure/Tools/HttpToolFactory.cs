using Microsoft.Extensions.AI;
using Microsoft.Extensions.Logging;
using SupportAgent.Core.Abstractions;
using SupportAgent.Core.Domain;

namespace SupportAgent.Infrastructure.Tools;

public sealed class HttpToolFactory(IHttpClientFactory httpClientFactory, ILogger<HttpApiFunction> logger) : IToolFactory
{
    public const string ClientName = "tools";

    public IReadOnlyList<AITool> CreateTools(Tenant tenant, ToolInvocationContext context) =>
        tenant.Config.Tools
            .Select(definition => (AITool)new HttpApiFunction(
                definition,
                tenant,
                context,
                httpClientFactory.CreateClient(ClientName),
                logger))
            .ToList();
}
