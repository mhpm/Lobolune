using Microsoft.Extensions.AI;
using Microsoft.Extensions.Logging;
using Lobolune.Core.Abstractions;
using Lobolune.Core.Domain;

namespace Lobolune.Core.Agent;

/// <summary>
/// Orquestador: recibe un mensaje del usuario y produce la respuesta del agente.
/// Es independiente del canal (widget, WhatsApp, email...) y del proveedor de IA.
/// </summary>
public sealed class AgentService(
    ITenantContext tenantContext,
    IConversationStore conversations,
    IKnowledgeBase knowledge,
    IChatClientProvider chatClients,
    IToolFactory toolFactory,
    IEscalationNotifier escalationNotifier,
    TimeProvider timeProvider,
    ILogger<AgentService> logger)
{
    private const int HistoryLimit = 20;

    private const string FallbackReply =
        "Lo siento, tuve un problema para procesar tu mensaje. ¿Puedes intentarlo de nuevo en unos minutos?";

    public async Task<AgentReply> HandleMessageAsync(
        Guid conversationId,
        string userMessage,
        string? endUserToken,
        CancellationToken cancellationToken,
        string? externalMessageId = null)
    {
        var tenant = tenantContext.RequiredTenant;
        var conversation = await conversations.GetAsync(conversationId, cancellationToken)
            ?? throw new ConversationNotFoundException(conversationId);

        // 1. Si ya está con un humano, el agente no responde: solo guarda el mensaje.
        if (conversation.Status == ConversationStatus.Escalated)
        {
            await conversations.AddMessageAsync(conversation, MessageRoles.User, userMessage, cancellationToken, externalMessageId: externalMessageId);
            return new AgentReply(tenant.Config.Escalation.PendingHumanMessage, Escalated: true, Sources: [], WaitingForHuman: true);
        }

        if (conversation.Status == ConversationStatus.Closed)
        {
            await conversations.SetStatusAsync(conversation, ConversationStatus.Open, cancellationToken);
        }

        // 2. Contexto: historial previo + conocimiento relevante del tenant.
        var history = await conversations.GetRecentMessagesAsync(conversationId, HistoryLimit, cancellationToken);
        await conversations.AddMessageAsync(conversation, MessageRoles.User, userMessage, cancellationToken, externalMessageId: externalMessageId);

        var snippets = await knowledge.SearchAsync(userMessage, tenant.Config.KnowledgeResults, cancellationToken);

        // 3. Herramientas: las del tenant + la de escalar a humano.
        string? escalationReason = null;
        var tools = new List<AITool>(toolFactory.CreateTools(tenant, new ToolInvocationContext(endUserToken)))
        {
            AIFunctionFactory.Create(
                (string motivo) =>
                {
                    escalationReason = motivo;
                    return "Escalamiento registrado. Informa al usuario que una persona del equipo continuará la atención.";
                },
                PromptBuilder.EscalationToolName,
                "Deriva la conversación a una persona del equipo de soporte. Indica el motivo en pocas palabras."),
        };

        // 4. Prompt.
        var messages = new List<ChatMessage>
        {
            // Un solo mensaje de sistema: algunos proveedores compatibles no aceptan varios.
            new(ChatRole.System,
                PromptBuilder.BuildSystemPrompt(tenant, snippets, timeProvider.GetUtcNow())
                + PromptBuilder.BuildChannelContext(conversation)),
        };
        messages.AddRange(history.Select(m =>
            new ChatMessage(m.Role is MessageRoles.Assistant or MessageRoles.Human ? ChatRole.Assistant : ChatRole.User, m.Content)));
        messages.Add(new ChatMessage(ChatRole.User, userMessage));

        var llm = tenant.Config.Llm;
        var options = new ChatOptions
        {
            Tools = tools,
            ToolMode = ChatToolMode.Auto,
            Temperature = llm.Temperature,
            MaxOutputTokens = llm.MaxOutputTokens,
        };

        // 5. LLM + bucle de tools (lo resuelve FunctionInvokingChatClient).
        string reply;
        try
        {
            var response = await chatClients.GetChatClient(llm).GetResponseAsync(messages, options, cancellationToken);
            reply = response.Text.Trim();

            logger.LogInformation(
                "Tenant {Tenant} conversación {Conversation}: tokens entrada={Input} salida={Output}",
                tenant.Slug,
                conversationId,
                response.Usage?.InputTokenCount,
                response.Usage?.OutputTokenCount);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogError(ex, "Error del proveedor de IA para el tenant {Tenant}", tenant.Slug);

            // Si el modelo ya decidió escalar antes de fallar, el usuario recibe el aviso de handoff.
            reply = escalationReason is null ? FallbackReply : tenant.Config.Escalation.HandoffMessage;
        }

        if (string.IsNullOrWhiteSpace(reply))
        {
            reply = escalationReason is null ? FallbackReply : tenant.Config.Escalation.HandoffMessage;
        }

        await conversations.AddMessageAsync(conversation, MessageRoles.Assistant, reply, cancellationToken);

        // 6. Handoff a humano.
        if (escalationReason is not null)
        {
            await conversations.SetStatusAsync(conversation, ConversationStatus.Escalated, cancellationToken);
            await escalationNotifier.NotifyAsync(tenant, conversation, escalationReason, userMessage, cancellationToken);
        }

        var sources = snippets.Select(s => s.Title).Distinct().ToList();
        return new AgentReply(reply, escalationReason is not null, sources);
    }
}
