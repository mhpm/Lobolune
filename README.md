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
│   ├── Agent/                    # AgentService (orquestador), PromptBuilder, HumanReplyService
│   └── Knowledge/                # TextChunker
├── Lobolune.Infrastructure/  # Implementaciones
│   ├── Persistence/              # AppDbContext (filtros por tenant), ConversationStore, Migrations/
│   ├── Knowledge/                # RAG con pgvector
│   ├── AI/                       # AiClientFactory: único lugar que conoce al proveedor
│   ├── Tools/                    # Tools HTTP configurables por tenant
│   ├── Channels/                 # IChannelSender por canal (WhatsApp) y el dispatcher
│   ├── Email/                    # Cola de correos y transportes (log, SMTP)
│   ├── Escalation/               # Aviso al equipo de la empresa: correo y webhook
│   └── Tenancy/                  # TenantContext, generación y hash de API keys
└── Lobolune.Api/             # Host HTTP
    ├── Auth/                     # Sesiones del panel, roles y enlaces de acceso
    ├── Channels/                 # Cola y worker de mensajes entrantes (WhatsApp)
    ├── Tenancy/                  # Middleware que resuelve el tenant por X-Api-Key
    ├── Endpoints/                # /v1 (pública), /admin (panel), /auth, /channels
    ├── Development/              # Migraciones, datos demo, ERP y WhatsApp simulados (solo Development)
    └── wwwroot/                  # widget.js embebible, demo.html y el panel compilado (panel/)
└── Lobolune.Panel/           # Panel de administración (React + Vite), se compila en wwwroot/panel
```

## Flujo de un mensaje

1. El widget o un backend llama a `POST /v1/conversations/{id}/messages` con `X-Api-Key`.
2. `TenantResolutionMiddleware` resuelve el tenant: con `pk_` valida el origen, con `sk_` compara el hash.
3. `AgentService` carga el historial y busca en el conocimiento del tenant (pgvector).
4. `PromptBuilder` arma el system prompt con la persona, las reglas y el contexto.
5. El `IChatClient` con `UseFunctionInvocation()` llama al modelo y ejecuta las tools (APIs del cliente) que el modelo pida, hasta `MaxToolIterations` rondas.
6. Si el modelo llama a `escalar_a_humano`, la conversación pasa a `Escalated`: les llega un correo a las personas del equipo de esa empresa y se dispara su webhook, si tiene uno.

Por WhatsApp el inicio cambia: Meta llama a `POST /channels/whatsapp/webhook`, se verifica la firma, el mensaje entra a una cola y un worker lo pasa por los pasos 3 a 6. La respuesta sale por la API de WhatsApp en lugar de la respuesta HTTP.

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

Abre http://localhost:5080/panel/ o http://localhost:5080/demo.html para ver el chat como lo vería un cliente. Al arrancar se aplican las migraciones y, en Development, se crea el tenant **demo**:

| Dato | Valor |
|---|---|
| Clave pública (widget) | `pk_demo_local` |
| Clave secreta (servidor) | `sk_demo_local` |
| Clave de admin (dueño de la plataforma) | `dev-admin-key` |
| Dueño de la plataforma | `dueno@lobolune.local` |
| Administradora de la empresa demo | `admin@acme.local` |
| Agente de la empresa demo | `agente@acme.local` |
| WhatsApp simulado | Phone number ID `100200300400` |

Para entrar con un correo, escríbelo en el panel: en Development el enlace aparece en pantalla y en la consola de la API (no se envían correos). También puedes entrar con la clave de admin.

El tenant demo trae una tool `consultar_pedido` contra un ERP simulado (`/dev/mock-erp/orders/{id}`), un FAQ de ejemplo y un WhatsApp simulado: lo que el asistente o el equipo envían a WhatsApp queda en `GET /dev/mock-whatsapp/sent`, y un número que termina en `0000` simula la ventana de 24 horas vencida. Si arrancaste sin API key, el FAQ no se carga: configura la key y reinicia. En [requests.http](requests.http) hay ejemplos de las llamadas.

## Panel de administración

En `/panel/` se gestiona cada empresa sin tocar JSON:

- **Conocimiento:** subir PDF, Word, texto, Markdown, CSV o HTML (hasta 10 MB), pegar texto y ver en qué fragmentos se dividió cada documento.
- **Comportamiento:** persona, reglas, instrucciones adicionales, temas que siempre pasan a una persona, webhook de aviso y modelo.
- **Acciones:** las tools HTTP y la clave secreta que reciben tus APIs.
- **Apariencia:** título, bienvenida y color del widget, con vista previa.
- **Canales e integración:** dominios permitidos del chat, conexión de WhatsApp, claves y código listo para copiar (Next.js, HTML o servidor).
- **Equipo:** quién de la empresa entra al panel, con qué rol y quién recibe el correo de aviso.
- **Conversaciones:** bandeja de todos los canales para leer, responder como persona, devolver al asistente o cerrar. Se actualiza sola cada 10 segundos.
- **Probar el asistente:** chat de prueba con la configuración guardada, que muestra en qué documentos se basó.

La luna de cada empresa se llena con los pasos de configuración completados.

### Quién entra y qué ve

| Rol | Cómo entra | Qué puede hacer |
|---|---|---|
| Dueño de la plataforma | Enlace por correo, si su correo está en `Admin:OwnerEmails`; o la clave de admin (`Admin:ApiKey`) | Todo, en todas las empresas: crear empresas, pausarlas, ver modelos de IA |
| Administrador de una empresa | Enlace por correo | Configurar su asistente, canales y equipo. Solo ve su empresa |
| Agente de una empresa | Enlace por correo | Solo la bandeja de conversaciones de su empresa |

No hay contraseñas: la persona escribe su correo y recibe un enlace de un solo uso (20 minutos; las invitaciones duran 3 días). Al abrirlo queda una sesión de 30 días en una cookie `HttpOnly`. Una persona puede pertenecer a varias empresas con roles distintos.

## Equipo y escalaciones

Cada empresa atiende a sus propios clientes; el dueño de la plataforma no interviene.

1. El dueño crea la empresa en **Nueva empresa** y escribe el correo de su administrador: le llega la invitación en ese momento. Si lo deja vacío, puede invitarlo después desde la pestaña Equipo.
2. Ese administrador entra con el enlace e invita a su equipo de soporte como agentes.
3. Cuando el asistente escala una conversación, cada persona con "Avisar por correo" recibe un correo con el enlace directo a esa conversación.
4. Responden desde el panel. La respuesta llega por el mismo canal por el que escribió el cliente: el widget o WhatsApp.

Si la empresa prefiere atender desde su propio sistema (su ERP o su CRM), puede hacerlo con su clave secreta: listar las conversaciones escaladas, responder y cambiar su estado con la API `/v1` (ver tabla abajo). El webhook de escalación sigue disponible para avisar a Slack, a un CRM o a lo que usen.

## Canales

El agente es el mismo en todos los canales: mismos documentos, reglas, acciones y bandeja. Cada conversación guarda su `channel` (`web`, `api`, `whatsapp`).

- **Canales de consulta** (`web`, `api`): el cliente pide la respuesta y luego consulta el historial. No necesitan nada más.
- **Canales de envío** (`whatsapp`): Lobolune envía los mensajes. Cada uno implementa `IChannelSender`; `IChannelDispatcher` elige el correcto, y `HumanReplyService` lo usa tanto desde el panel como desde la API. Agregar Telegram, Instagram o correo es implementar un `IChannelSender` más, su webhook de entrada y su sección en el panel.

### WhatsApp

Usa la **WhatsApp Cloud API** de Meta. Cada empresa conecta su propio número desde el panel; todas comparten una sola URL de webhook (`/channels/whatsapp/webhook`) y los mensajes se enrutan por el Phone number ID. Guía completa: [docs/whatsapp.md](docs/whatsapp.md).

- La firma `X-Hub-Signature-256` se valida con el secreto de la app de cada conexión (o `WhatsApp:AppSecret` si todas usan una sola app de Meta).
- Los mensajes repetidos por Meta se descartan por su `wamid`.
- Un mismo cliente se procesa en orden; clientes distintos en paralelo.
- Si el cliente manda una imagen, un audio o una ubicación, el asistente le pide que lo escriba (todavía no procesa archivos).
- Fuera de la ventana de 24 horas WhatsApp rechaza los mensajes libres. El panel muestra el error en el mensaje que no se entregó.

El panel se compila solo la primera vez que compilas la API (si falta `wwwroot/panel/index.html`). Para recompilarlo tras cambios, `npm run build` en `src/Lobolune.Panel` o `dotnet build -p:BuildPanel=true`. Para desarrollarlo con recarga en caliente:

```bash
cd src/Lobolune.Panel && npm run dev
```

Abre http://localhost:5173/panel/ (redirige `/admin`, `/auth` y `/v1` a la API en el puerto 5080). Para entrar con correo en ese modo, abre el enlace cambiando el puerto a 5173, porque la cookie de sesión queda en el origen donde se canjea.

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

### Aplicaciones Next.js

Guía paso a paso en [docs/integracion-nextjs.md](docs/integracion-nextjs.md), con el patrón de token firmado para las acciones con la sesión del usuario. La pestaña Canales e integración del panel genera el código con las claves de cada empresa.

La configuración y el conocimiento de cada empresa viven en la base de datos de Lobolune; este repositorio no guarda nada de un cliente en particular.

### Respuestas humanas en el widget

Cuando una conversación está escalada, el widget consulta el historial cada 8 segundos mientras está abierto y muestra las respuestas del equipo con el nombre de quien respondió ("Marta, equipo de soporte"). Si el sitio fija el token del usuario antes de que cargue el widget, usa `window.LoboluneConfig = { userToken }`.

## API

Columna Auth: `pk/sk` clave pública o secreta, `sk` solo secreta. En `/admin`: **dueño** solo el dueño de la plataforma, **admin** administrador de esa empresa (o el dueño), **agente** cualquier miembro de esa empresa. El panel autentica con la cookie de sesión y el header `X-Lobolune-Panel: 1`; los scripts pueden usar `X-Admin-Key`.

| Método | Ruta | Auth | Descripción |
|---|---|---|---|
| GET | `/v1/widget/config` | pk/sk | Título, colores y bienvenida |
| POST | `/v1/conversations` | pk/sk | Crea una conversación |
| POST | `/v1/conversations/{id}/messages` | pk/sk | Envía un mensaje y devuelve la respuesta del agente |
| GET | `/v1/conversations/{id}/messages` | pk/sk | Historial |
| GET | `/v1/conversations?status=&channel=` | sk | Conversaciones de la empresa (ej. `Escalated`) |
| POST | `/v1/conversations/{id}/reply` | sk | Responde como persona (`message`, `authorName`); sale por el canal del cliente |
| PUT | `/v1/conversations/{id}/status` | sk | `Open`, `Escalated` o `Closed` |
| POST | `/auth/login-link` | público | Envía el enlace de acceso (misma respuesta exista o no el correo) |
| POST | `/auth/verify` | público | Canjea el enlace y crea la sesión |
| GET | `/auth/me` / POST `/auth/logout` | sesión | Quién soy y en qué empresas, cerrar sesión |
| GET | `/admin/tenants` | sesión | Empresas a las que pertenezco (todas para el dueño) |
| POST | `/admin/tenants` | dueño | Crea una empresa (devuelve las claves). Con `adminEmail` y `adminName` opcionales invita a su administrador |
| PUT | `/admin/tenants/{id}` | dueño | Cambia nombre o pausa/activa la empresa |
| PUT | `/admin/tenants/{id}/config` | admin | Actualiza la configuración (se valida) |
| PUT | `/admin/tenants/{id}/tools-secret` | admin | Secreto para las tools |
| POST | `/admin/tenants/{id}/keys/rotate` | admin | Rota las claves |
| POST/GET | `/admin/tenants/{id}/knowledge` | admin | Carga texto o lista documentos |
| POST | `/admin/tenants/{id}/knowledge/upload` | admin | Sube un archivo (multipart `file`, opcional `title`) |
| GET/DELETE | `/admin/tenants/{id}/knowledge/{docId}` | admin | Documento con sus fragmentos, o lo borra |
| GET/POST | `/admin/tenants/{id}/members` | admin | Equipo, o invita a alguien (`email`, `name`, `role`) |
| PUT/DELETE | `/admin/tenants/{id}/members/{userId}` | admin | Cambia rol o aviso, o quita a la persona (cada quien puede cambiar su propio aviso) |
| GET/PUT/DELETE | `/admin/tenants/{id}/channels/whatsapp` | admin | Conexión de WhatsApp de la empresa |
| GET | `/admin/tenants/{id}/conversations?status=` | agente | Conversaciones |
| GET | `/admin/tenants/{id}/conversations/{cid}` | agente | Resumen de una conversación |
| GET | `/admin/tenants/{id}/conversations/{cid}/messages` | agente | Historial, con autor y errores de entrega |
| PUT | `/admin/tenants/{id}/conversations/{cid}/status` | agente | `Open`, `Escalated` o `Closed` |
| POST | `/admin/tenants/{id}/conversations/{cid}/reply` | agente | Responde como persona del equipo |
| POST | `/admin/tenants/{id}/playground` | admin | Chat de prueba con la configuración guardada |
| GET | `/admin/ai/providers/{name}/models` | dueño | Modelos disponibles de un proveedor |
| GET/POST | `/channels/whatsapp/webhook` | firma de Meta | Verificación y mensajes entrantes de WhatsApp |

## Base de datos y migraciones

El esquema se maneja con migraciones de EF Core (`src/Lobolune.Infrastructure/Persistence/Migrations`) y se aplica solo al arrancar. Una base creada antes con `EnsureCreated` se adopta sin perder datos. Para agregar una migración después de cambiar el modelo:

```bash
dotnet tool restore
```

```bash
dotnet ef migrations add NombreDelCambio --project src/Lobolune.Infrastructure --startup-project src/Lobolune.Infrastructure --output-dir Persistence/Migrations
```

## Desplegar a producción

Lobolune se despliega como **un solo contenedor** (panel + API) más una base **PostgreSQL con pgvector**. El [Dockerfile](Dockerfile) compila el panel con Node, publica la API y deja una imagen solo con el runtime de ASP.NET. Sirve en cualquier hosting de contenedores: Railway, Render, Fly.io, Google Cloud Run, Azure Container Apps o un servidor propio.

No sirve en plataformas serverless (Vercel, Netlify Functions): la API tiene un worker en segundo plano para WhatsApp y las respuestas con acciones pueden tardar más que el límite de una función.

### 1. Base de datos

Cualquier PostgreSQL 15+ con la extensión `vector`: Neon, Supabase, Azure Database for PostgreSQL o Railway (plantilla con pgvector). Créala en la misma región que el contenedor: cada mensaje hace varias consultas.

No hay que crear tablas: las migraciones se aplican al arrancar. Si el usuario de la base no puede crear extensiones, ejecuta una vez `CREATE EXTENSION IF NOT EXISTS vector;`.

### 2. Contenedor

En el hosting, crea un servicio desde este repositorio con el `Dockerfile` de la raíz. La imagen:

- Escucha en `$PORT` si el hosting lo define, o en `8080`.
- Arranca en `Production`, sin datos de demo ni las rutas `/dev/*`.
- Toma la IP real y el https de los headers `X-Forwarded-*` del proxy del hosting (`ASPNETCORE_FORWARDEDHEADERS_ENABLED`). Sin esto, los límites por IP tratarían a todos los usuarios como uno solo y la cookie de sesión no saldría con `Secure`.
- Responde `GET /health` para el chequeo de salud.

Para probar la imagen en tu máquina:

```bash
docker build -t lobolune .
```

```bash
docker run --rm -p 8080:8080 --env-file prod.env lobolune
```

(`prod.env` con las variables de abajo; está en `.gitignore` y en `.dockerignore`.)

### 3. Variables de entorno

Van en el panel del hosting, nunca en el repositorio. En variables de entorno, el `:` de las claves se escribe `__`.

| Variable | Valor |
|---|---|
| `ConnectionStrings__Default` | La URL que da el proveedor (`postgresql://usuario:clave@host:5432/base`) o el formato `Host=…;Port=5432;Database=…;Username=…;Password=…`. También se lee `DATABASE_URL` |
| `AI__Providers__gemini__ApiKey` | Clave de Google AI Studio (plan de pago para datos reales) |
| `App__PublicBaseUrl` | URL pública, ej. `https://soporte.tudominio.com` |
| `Admin__OwnerEmails` | Tu correo de dueño de la plataforma |
| `Admin__ApiKey` | Clave de respaldo, larga y aleatoria |
| `Email__Provider` | `smtp` |
| `Email__From` | `Lobolune <soporte@tudominio.com>` |
| `Email__SmtpHost`, `Email__SmtpPort`, `Email__SmtpUser`, `Email__SmtpPassword` | Datos SMTP del proveedor de correo |

### 4. Después del primer arranque

1. Abre `https://tu-url/health`: debe responder `{"status":"ok"}`.
2. Entra a `/panel/` con tu correo (o con `Admin:ApiKey` si el correo aún no sale).
3. Crea una empresa, sube un documento y usa **Probar el asistente**.
4. En **Canales**, agrega el dominio del sitio donde irá el widget y prueba el chat ahí.
5. Si usas WhatsApp, apunta el webhook de Meta a `https://tu-url/channels/whatsapp/webhook`.

Hasta que se cifren los secretos y la cola de WhatsApp sea durable (ver [Pendiente antes de producción](#pendiente-antes-de-producción)), úsalo para pruebas y clientes piloto.

## Configuración para producción

Todas las claves, por si configuras con `appsettings` o un gestor de secretos en lugar de variables de entorno:

| Clave | Para qué |
|---|---|
| `ConnectionStrings:Default` | Conexión a PostgreSQL con pgvector |
| `AI:Providers:gemini:ApiKey` | Clave del proveedor de IA por defecto |
| `App:PublicBaseUrl` | URL pública de Lobolune, ej. `https://soporte.tudominio.com`. Se usa en los enlaces de los correos y en la URL del webhook de WhatsApp |
| `Email:Provider` | `smtp` en producción (`log` solo escribe los correos en la consola) |
| `Email:From` | Remitente, ej. `Lobolune <soporte@tudominio.com>` |
| `Email:SmtpHost`, `SmtpPort`, `SmtpUser`, `SmtpPassword`, `SmtpEnableSsl` | Servidor SMTP (Resend, SendGrid, Amazon SES, Gmail Workspace...) |
| `WhatsApp:AppSecret` | Opcional: secreto de la app de Meta si todas las empresas usan una sola app tuya |
| `Admin:OwnerEmails` | Tu correo (o varios) como dueño de la plataforma. Como variable de entorno: `Admin__OwnerEmails=tu@correo.com,otro@correo.com` |
| `Admin:ApiKey` | Clave de respaldo del dueño, para scripts o si el correo falla; larga y aleatoria |

Al arrancar fuera de Development, la API avisa en el log si falta `App:PublicBaseUrl` o si los correos no salen por SMTP. Las contraseñas van en variables de entorno o en un gestor de secretos, no en `appsettings.json`.

## Seguridad incluida

- Filtro global de EF Core por `TenantId` en conversaciones, mensajes y conocimiento.
- Claves secretas guardadas solo como hash SHA-256.
- La clave pública solo funciona desde `allowedOrigins`, con rate limiting por clave + IP.
- Los parámetros de las tools se escapan y el host final debe coincidir con el configurado (anti-SSRF básico). http solo se acepta contra localhost.
- El prompt trata documentos y respuestas de tools como datos, no como instrucciones.
- El widget renderiza con `textContent` (sin XSS desde el modelo).
- Panel: enlaces de acceso de un solo uso guardados como hash, sesión en cookie `HttpOnly` + `SameSite=Strict`, header obligatorio en peticiones que modifican datos, y 404 en lugar de 403 al pedir una empresa ajena. `/auth` tiene rate limiting por IP.
- WhatsApp: firma de Meta verificada en cada mensaje; el nombre de perfil del cliente se limpia antes de llegar al prompt.

## Pendiente antes de producción

- [ ] Cifrar `ToolsSecret` y los tokens de WhatsApp en reposo (Data Protection o Key Vault)
- [ ] Cola de mensajes entrantes durable (hoy es en memoria: si la API se reinicia con mensajes en cola, se pierden y Meta no los reintenta porque ya respondimos 200)
- [ ] Plantillas de WhatsApp para escribirle al cliente fuera de la ventana de 24 horas
- [ ] WhatsApp: imágenes, audios y documentos; webhooks de estado (entregado, leído)
- [ ] Streaming de respuestas (SSE o SignalR)
- [ ] Ingesta en segundo plano para archivos grandes, e ingesta de URLs
- [ ] Más canales (Telegram, Instagram, correo) sobre `IChannelSender`
- [ ] Avisos además del correo (push del navegador o del celular para el equipo)
- [ ] Métricas de costo por tenant y límites de uso por plan
- [ ] Set de preguntas de evaluación por tenant para validar el modelo antes de cada cambio
