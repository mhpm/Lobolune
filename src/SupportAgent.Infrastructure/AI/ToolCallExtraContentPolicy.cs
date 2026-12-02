using System.ClientModel;
using System.ClientModel.Primitives;
using System.Collections.Concurrent;
using System.Text.Json.Nodes;

namespace SupportAgent.Infrastructure.AI;

/// <summary>
/// Conserva el campo no estándar <c>extra_content</c> de las tool calls entre peticiones.
/// <para>
/// Gemini (en su endpoint compatible con OpenAI) devuelve en cada tool call una
/// <c>extra_content.google.thought_signature</c> y exige recibirla de vuelta cuando se le
/// reenvía esa tool call junto con su resultado; si falta, responde HTTP 400. El adaptador
/// de Microsoft.Extensions.AI descarta ese campo, así que esta política lo guarda al recibir
/// la respuesta y lo reinyecta en la siguiente petición, por id de tool call.
/// </para>
/// Para proveedores que no envían <c>extra_content</c>, no hace nada.
/// </summary>
public sealed class ToolCallExtraContentPolicy : PipelinePolicy
{
    private static readonly TimeSpan EntryLifetime = TimeSpan.FromMinutes(15);

    private readonly ConcurrentDictionary<string, (JsonNode Content, DateTimeOffset StoredAt)> _byToolCallId = new();

    public override void Process(PipelineMessage message, IReadOnlyList<PipelinePolicy> pipeline, int currentIndex)
    {
        InjectIntoRequest(message);
        ProcessNext(message, pipeline, currentIndex);
        CaptureFromResponse(message);
    }

    public override async ValueTask ProcessAsync(PipelineMessage message, IReadOnlyList<PipelinePolicy> pipeline, int currentIndex)
    {
        InjectIntoRequest(message);
        await ProcessNextAsync(message, pipeline, currentIndex);
        CaptureFromResponse(message);
    }

    private void InjectIntoRequest(PipelineMessage message)
    {
        if (_byToolCallId.IsEmpty || message.Request.Content is null)
        {
            return;
        }

        using var buffer = new MemoryStream();
        message.Request.Content.WriteTo(buffer);
        if (JsonNode.Parse(buffer.ToArray()) is not JsonObject body || body["messages"] is not JsonArray messages)
        {
            return;
        }

        var changed = false;
        foreach (var toolCall in ToolCalls(messages))
        {
            if (toolCall["extra_content"] is null &&
                toolCall["id"]?.GetValue<string>() is { } id &&
                _byToolCallId.TryGetValue(id, out var entry))
            {
                toolCall["extra_content"] = entry.Content.DeepClone();
                changed = true;
            }
        }

        if (changed)
        {
            message.Request.Content = BinaryContent.Create(BinaryData.FromString(body.ToJsonString()));
        }
    }

    private void CaptureFromResponse(PipelineMessage message)
    {
        if (message.Response is not { IsError: false } response || message.BufferResponse is false)
        {
            return;
        }

        JsonNode? body;
        try
        {
            body = JsonNode.Parse(response.Content.ToMemory().Span);
        }
        catch (System.Text.Json.JsonException)
        {
            return;
        }

        if (body?["choices"] is not JsonArray choices)
        {
            return;
        }

        var now = DateTimeOffset.UtcNow;
        foreach (var choice in choices)
        {
            if (choice?["message"]?["tool_calls"] is not JsonArray toolCalls)
            {
                continue;
            }

            foreach (var toolCall in toolCalls)
            {
                if (toolCall?["extra_content"] is { } extra && toolCall["id"]?.GetValue<string>() is { } id)
                {
                    _byToolCallId[id] = (extra.DeepClone(), now);
                }
            }
        }

        foreach (var (id, entry) in _byToolCallId)
        {
            if (now - entry.StoredAt > EntryLifetime)
            {
                _byToolCallId.TryRemove(id, out _);
            }
        }
    }

    private static IEnumerable<JsonObject> ToolCalls(JsonArray messages) =>
        messages
            .OfType<JsonObject>()
            .Where(m => m["role"]?.GetValue<string>() == "assistant")
            .Select(m => m["tool_calls"])
            .OfType<JsonArray>()
            .SelectMany(calls => calls.OfType<JsonObject>());
}
