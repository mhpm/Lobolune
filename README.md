# Lobolune

> El lobo bajo la luna: el que vigila de noche para que tu equipo pueda descansar.

**Lobolune** es un agente de soporte y atención al cliente 24/7, **multi-tenant** e **independiente del proyecto**. Cada empresa, ERP o software (tenant) tiene su propia configuración, base de conocimiento y herramientas. Los proyectos se integran con un widget o por API REST.

- **.NET 10** (ASP.NET Core, Minimal APIs)
- **Microsoft.Extensions.AI** (`IChatClient`, `IEmbeddingGenerator`): el proveedor de IA se elige por configuración y por tenant
- **PostgreSQL + pgvector** con EF Core: datos y embeddings en un solo lugar, con filtro global por tenant

## Estructura

```
src/
├── Lobolune.Core/            # Dominio y lógica, sin dependencias de infraestructura
│   ├── Domain/                   # Tenant, TenantConfig, Conversation, KnowledgeDocument, validador
│   ├── Abstractions/             # Interfaces (ITenantContext, IKnowledgeBase, IToolFactory...)
│   ├── Agent/                    # AgentService (orquestador) y PromptBuilder
│   └── Knowledge/                # TextChunker
├── Lobolune.Infrastructure/  # Implementaciones
│   ├── Persistence/              # AppDbContext (filtros por tenant), ConversationStore
│   ├── Knowledge/                # RAG con pgvector
│   ├── AI/                       # AiClientFactory: único lugar que conoce al proveedor
│   ├── Tools/                    # Tools HTTP configurables por tenant
│   ├── Escalation/               # Handoff a humano por webhook
│   └── Tenancy/                  # TenantContext, generación y hash de API keys
└── Lobolune.Api/             # Host HTTP
    ├── Tenancy/                  # Middleware que resuelve el tenant por X-Api-Key
    ├── Endpoints/                # /v1 (pública) y /admin (plataforma)
    ├── Development/              # Esquema, tenant demo, ERP simulado (solo Development)
    └── wwwroot/                  # widget.js embebible + demo.html
```

## Flujo de un mensaje

1. El widget o un backend llama a `POST /v1/conversations/{id}/messages` con `X-Api-Key`.
2. `TenantResolutionMiddleware` resuelve el tenant: con `pk_` valida el origen, con `sk_` compara el hash.
3. `AgentService` carga el historial y busca en el conocimiento del tenant (pgvector).
4. `PromptBuilder` arma el system prompt con la persona, las reglas y el contexto.
5. El `IChatClient` con `UseFunctionInvocation()` llama al modelo y ejecuta las tools (APIs del cliente) que el modelo pida, hasta `MaxToolIterations` rondas.
6. Si el modelo llama a `escalar_a_humano`, la conversación pasa a `Escalated` y se dispara el webhook del tenant.

## Correr en local

Requisitos: .NET SDK 10, Docker y una API key de Google AI Studio (gratis, https://aistudio.google.com/apikey) o de otro proveedor compatible.

```bash
docker compose up -d
```

```bash
dotnet user-secrets set "AI:Providers:gemini:ApiKey" "TU_API_KEY" --project src/Lobolune.Api
```

```bash
dotnet run --project src/Lobolune.Api
```

Abre http://localhost:5080/demo.html y prueba el chat. En Development se crea el tenant **demo**:

| Dato | Valor |
|---|---|
| Clave pública (widget) | `pk_demo_local` |
| Clave secreta (servidor) | `sk_demo_local` |
| Clave de admin | `dev-admin-key` |

El tenant demo trae una tool `consultar_pedido` contra un ERP simulado (`/dev/mock-erp/orders/{id}`) y un FAQ de ejemplo. Si arrancaste sin API key, el FAQ no se carga: configura la key y reinicia. En [requests.http](requests.http) hay ejemplos de todas las llamadas.

## Proveedor y modelo de IA

Cualquier proveedor **compatible con la API de OpenAI** funciona sin tocar código. Basta agregarlo en `AI:Providers` con su `Endpoint`:

```json
"AI": {
  "DefaultProvider": "gemini",
  "DefaultChatModel": "gemini-flash-lite-latest",
  "FallbackChatModel": "gemini-3.5-flash",
  "RequestTimeoutSeconds": 30,
  "Providers": {
    "gemini":   { "ApiKey": "...", "Endpoint": "https://generativelanguage.googleapis.com/v1beta/openai/" },
    "openai":   { "ApiKey": "..." },
    "deepseek": { "ApiKey": "...", "Endpoint": "https://api.deepseek.com/v1" },
    "ollama":   { "ApiKey": "ollama", "Endpoint": "http://localhost:11434/v1" }
  }
}
```

Por defecto usa **Gemini** (Google AI Studio tiene un nivel gratuito con límites por minuto y por día). Cada tenant puede usar otro proveedor o modelo en su config (`llm.provider`, `llm.model`). Si esos campos quedan vacíos, se usan los valores por defecto.

- **Modelo de respaldo:** si el modelo principal falla (sobrecarga 503, cuota, timeout), cada llamada se repite con `FallbackChatModel` ([FallbackChatClient.cs](src/Lobolune.Infrastructure/AI/FallbackChatClient.cs)). Solo aplica a los tenants que usan el modelo por defecto.
- **Firmas de Gemini:** Gemini 3 exige recibir de vuelta la `thought_signature` de cada tool call, y Microsoft.Extensions.AI la descarta. [ToolCallExtraContentPolicy.cs](src/Lobolune.Infrastructure/AI/ToolCallExtraContentPolicy.cs) la guarda y la reinyecta en el pipeline HTTP. Con otros proveedores no hace nada. No cubre respuestas en streaming; hay que extenderla cuando se agregue streaming.
- En pruebas del nivel gratuito, `gemini-flash-latest` respondía 503 con frecuencia y `gemini-flash-lite-latest` respondía en 1 a 3 segundos.

Para ver los ids exactos de modelos que ofrece un proveedor con tu clave:

```http
GET /admin/ai/providers/gemini/models
X-Admin-Key: dev-admin-key
```

> **Nivel gratuito de Gemini:** sirve para desarrollo y demos. Según los términos de Google, el contenido del nivel gratuito puede usarse para mejorar sus productos. Para datos reales de clientes en producción, activa la facturación (nivel de pago), que no tiene ese uso.

Los embeddings se guardan con 1536 dimensiones (`KnowledgeChunk.EmbeddingDimensions`) y se piden al modelo con el parámetro `dimensions`. Si el modelo devuelve otro tamaño, la carga falla con un mensaje claro. En ese caso, ajusta la constante y recrea la tabla `knowledge_chunks`.

## Integración

### ERP en .NET (u otro backend)

Desde el servidor, con la **clave secreta**:

```http
POST /v1/conversations                       X-Api-Key: sk_...
POST /v1/conversations/{id}/messages         X-Api-Key: sk_...   X-End-User-Token: <token del usuario>
```

O con el widget en sus pantallas:

```html
<script src="https://TU-AGENTE/widget.js" data-key="pk_..." data-user-token="..." async></script>
```

Para que el agente consulte datos del ERP, el ERP expone endpoints y estos se registran como `tools` en la config del tenant:

```json
{
  "name": "consultar_factura",
  "description": "Obtiene el estado y el monto de una factura por su folio.",
  "method": "GET",
  "url": "https://erp.cliente.com/api/invoices/{folio}",
  "auth": "EndUserToken",
  "parameters": [{ "name": "folio", "type": "string", "description": "Folio de la factura" }]
}
```

- `auth: "TenantSecret"`: el agente envía `Authorization: Bearer <ToolsSecret del tenant>`.
- `auth: "EndUserToken"`: reenvía el token del usuario logueado. El ERP aplica sus propios permisos, así el agente nunca ve datos que ese usuario no podría ver.
- `requiresConfirmation: true`: para acciones que modifican datos. El agente pide confirmación antes de ejecutarlas.

### MultiplyNet (Next.js)

Opción rápida, el widget:

```tsx
import Script from "next/script";

<Script src="https://TU-AGENTE/widget.js" data-key="pk_..." strategy="lazyOnload" />
```

Opción con UI propia: un Route Handler que usa la clave secreta en el servidor, para que nunca llegue al navegador:

```ts
// app/api/support/route.ts
export async function POST(req: Request) {
  const { conversationId, message } = await req.json();
  const res = await fetch(`${process.env.LOBOLUNE_URL}/v1/conversations/${conversationId}/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Api-Key": process.env.LOBOLUNE_SECRET_KEY!,
    },
    body: JSON.stringify({ message }),
  });
  return Response.json(await res.json(), { status: res.status });
}
```

## API

| Método | Ruta | Auth | Descripción |
|---|---|---|---|
| GET | `/v1/widget/config` | pk/sk | Título, colores y bienvenida |
| POST | `/v1/conversations` | pk/sk | Crea una conversación |
| POST | `/v1/conversations/{id}/messages` | pk/sk | Envía un mensaje y devuelve la respuesta del agente |
| GET | `/v1/conversations/{id}/messages` | pk/sk | Historial |
| GET/POST | `/admin/tenants` | admin | Lista o crea tenants (devuelve las claves) |
| PUT | `/admin/tenants/{id}/config` | admin | Actualiza la configuración (se valida) |
| PUT | `/admin/tenants/{id}/tools-secret` | admin | Secreto para las tools |
| POST | `/admin/tenants/{id}/keys/rotate` | admin | Rota las claves |
| POST/GET | `/admin/tenants/{id}/knowledge` | admin | Carga o lista documentos |
| DELETE | `/admin/tenants/{id}/knowledge/{docId}` | admin | Borra un documento |
| GET | `/admin/tenants/{id}/conversations?status=` | admin | Conversaciones (ej. `Escalated`) |
| GET | `/admin/ai/providers/{name}/models` | admin | Modelos disponibles de un proveedor |
| POST | `/admin/tenants/{id}/conversations/{cid}/close` | admin | Cierra una conversación |

## Seguridad incluida

- Filtro global de EF Core por `TenantId` en conversaciones, mensajes y conocimiento.
- Claves secretas guardadas solo como hash SHA-256.
- La clave pública solo funciona desde `allowedOrigins`, con rate limiting por clave + IP.
- Los parámetros de las tools se escapan y el host final debe coincidir con el configurado (anti-SSRF básico). http solo se acepta contra localhost.
- El prompt trata documentos y respuestas de tools como datos, no como instrucciones.
- El widget renderiza con `textContent` (sin XSS desde el modelo).

## Pendiente antes de producción

- [ ] Migraciones de EF Core en lugar de `EnsureCreated`
- [ ] Cifrar `ToolsSecret` en reposo (Data Protection o Key Vault)
- [ ] Streaming de respuestas (SSE o SignalR)
- [ ] Panel de administración web y bandeja para que los humanos respondan conversaciones escaladas
- [ ] Ingesta de PDF/Word/URLs en segundo plano (hoy se carga texto)
- [ ] Canales adicionales (WhatsApp, email)
- [ ] Métricas de costo por tenant y límites de uso por plan
- [ ] Set de preguntas de evaluación por tenant para validar el modelo antes de cada cambio
