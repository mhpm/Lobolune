using Microsoft.Extensions.AI;
using Microsoft.Extensions.Logging;

namespace SupportAgent.Infrastructure.AI;

/// <summary>
/// Si el modelo principal falla (sobrecarga 503, cuota agotada, timeout), repite la llamada con
/// el modelo de respaldo. Va debajo de la invocación de funciones, así que aplica a cada
/// llamada individual al modelo dentro del bucle de tools.
/// </summary>
public sealed class FallbackChatClient(IChatClient primary, IChatClient fallback, ILogger logger)
    : DelegatingChatClient(primary)
{
    public override async Task<ChatResponse> GetResponseAsync(
        IEnumerable<ChatMessage> messages,
        ChatOptions? options = null,
        CancellationToken cancellationToken = default)
    {
        var history = messages as IList<ChatMessage> ?? messages.ToList();
        try
        {
            return await base.GetResponseAsync(history, options, cancellationToken);
        }
        catch (Exception ex) when (ex is not OperationCanceledException || !cancellationToken.IsCancellationRequested)
        {
            logger.LogWarning("El modelo principal falló ({Error}); usando el modelo de respaldo", ex.GetBaseException().Message);
            return await fallback.GetResponseAsync(history, options, cancellationToken);
        }
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            fallback.Dispose();
        }

        base.Dispose(disposing);
    }
}
