# Integrar Lobolune en una aplicación Next.js

Esta guía deja a una aplicación con su propio asistente: responde con los documentos y reglas de la empresa, consulta datos del usuario con su sesión y pasa a una persona cuando hace falta.

Todo se hace en el panel (`https://TU-LOBOLUNE/panel/`) salvo los pasos 4 y 5, que tocan el código de la aplicación. La configuración y el conocimiento de cada empresa quedan en la base de datos de Lobolune; la aplicación solo guarda la clave pública, la URL de Lobolune y, si usa acciones, el código de sus endpoints.

## 1. Crear la empresa

En el panel, **Nueva empresa**: nombre, identificador, nombre del asistente y el correo de quien lo va a administrar del lado de la empresa (recibe un enlace para entrar).

Al crearla aparecen dos claves. **Guarda la secreta (`sk_...`) en ese momento**: no se vuelve a mostrar. Si se pierde, en Canales e integración puedes generar claves nuevas (las anteriores dejan de funcionar).

| Clave | Dónde va |
|---|---|
| Pública `pk_...` | En el navegador, en el widget |
| Secreta `sk_...` | Solo en variables de entorno del servidor, si usas la opción B del paso 5 o atiendes desde tu propio sistema |

## 2. Cargar el conocimiento

Pestaña **Conocimiento**. Arrastra los archivos (PDF, Word, Markdown, texto, CSV o HTML, hasta 10 MB cada uno).

Qué conviene subir:

- Qué es el producto y qué hace cada módulo, con los nombres que ve el usuario en pantalla.
- Guías paso a paso de lo que soporte explica seguido.
- Planes, precios, límites y qué incluye cada uno.
- Políticas: reembolsos, cancelaciones, privacidad, términos.

Consejos:

- Un documento por tema funciona mejor que un PDF gigante con todo.
- Escribe solo lo que el producto hace de verdad: el asistente repite lo que digan los documentos.
- Si un documento cambia, bórralo y súbelo de nuevo.
- Usa **Ver contenido** para revisar cómo quedó dividido. Si un PDF escaneado no tiene texto, el panel lo rechaza: conviértelo a texto primero.
- Prueba con **Probar el asistente**: debajo de cada respuesta aparece en qué documentos se basó.

## 3. Comportamiento y apariencia

Pestaña **Comportamiento**:

- **Personalidad:** nombre, tono e idioma.
- **Reglas:** una por línea, en lenguaje natural. Conviene incluir:
  - De qué temas sí ayuda y qué hace con los demás.
  - "Responde solo con la información de los documentos o de las acciones; si no sabes, ofrece pasar con una persona."
  - Qué datos personales nunca comparte.
  - Qué no puede hacer (pagos, cambios de plan, borrar datos) y que eso pasa a una persona.
  - Cuándo debe consultar una acción en lugar de suponer.
- **Pasar a una persona:** temas que siempre escalan (pagos, cuentas bloqueadas, quejas...), los mensajes que ve el usuario y, si quieres, un webhook (Slack, n8n, Zapier o un endpoint propio).

Pestaña **Apariencia**: título, bienvenida y color del widget.

Los cambios aplican al siguiente mensaje, sin reiniciar nada.

## 4. Acciones con la sesión del usuario (opcional)

Una acción es un endpoint de la aplicación que el asistente puede llamar, por ejemplo para consultar el plan del usuario o el estado de un pedido.

### El token del usuario

Con **"Con la sesión del usuario"**, Lobolune reenvía el token que la aplicación le dio al widget en `Authorization: Bearer <token>`. No uses la cookie de sesión de la aplicación ni el token de tu proveedor de autenticación: emite uno propio, corto y firmado, solo para esto.

```ts
// src/lib/lobolune.ts
import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';

const SECRET = process.env.LOBOLUNE_TOKEN_SECRET!; // 32+ caracteres, solo en el servidor

const sign = (payload: string) => createHmac('sha256', SECRET).update(payload).digest('base64url');

export function createAssistantToken(data: { sub: string; accountId: string }) {
  const payload = Buffer.from(
    JSON.stringify({ ...data, exp: Math.floor(Date.now() / 1000) + 60 * 60 * 12 }),
  ).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

export function readAssistantToken(req: Request) {
  const token = req.headers.get('authorization')?.replace('Bearer ', '') ?? '';
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  return data.exp > Date.now() / 1000 ? (data as { sub: string; accountId: string }) : null;
}
```

Lobolune nunca conoce `LOBOLUNE_TOKEN_SECRET`, así que no puede fabricar tokens.

### El endpoint

```ts
// src/app/api/asistente/mi-cuenta/route.ts
import { readAssistantToken } from '@/lib/lobolune';

export async function GET(req: Request) {
  const session = readAssistantToken(req);
  if (!session) return Response.json({ error: 'Sesión vencida: recarga la página.' }, { status: 401 });

  // Vuelve a comprobar en tu base que el usuario siga teniendo acceso a esa cuenta.
  const account = await getAccountForUser(session.sub, session.accountId);
  if (!account) return Response.json({ error: 'Sin acceso.' }, { status: 403 });

  // Devuelve solo lo que el asistente necesita: la respuesta viaja al proveedor de IA.
  return Response.json({ plan: account.plan, limites: account.limits, uso: account.usage });
}
```

### Registrarla en el panel

Pestaña **Acciones**:

| Campo | Ejemplo |
|---|---|
| Nombre | `mi_cuenta` |
| Cuándo usarla | Qué devuelve y en qué preguntas usarla. El asistente decide con este texto. |
| Método | GET |
| URL | `https://app.tuempresa.com/api/asistente/mi-cuenta` |
| Cómo se identifica ante tu sistema | Con la sesión del usuario |

Para acciones que no dependen del usuario (ej. estado del servicio), usa **"Con la clave secreta de la empresa"**: Lobolune envía la clave que guardes en esa pestaña y tu endpoint la compara con una variable de entorno.

Las URLs deben ser https (http solo contra localhost, para desarrollo) y el dominio queda fijo: el asistente solo puede cambiar los datos marcados con `{nombre}` en la ruta y los parámetros que declares.

## 5. Instalar el chat

En **Canales e integración → Chat en el sitio: dominios**, agrega el dominio de producción y `http://localhost:3000` para desarrollo. Sin esto, el widget recibe un 403.

### Opción A: el widget (recomendada)

Variables de entorno de la aplicación:

```env
NEXT_PUBLIC_LOBOLUNE_URL=https://TU-LOBOLUNE
NEXT_PUBLIC_LOBOLUNE_PUBLIC_KEY=pk_...
LOBOLUNE_TOKEN_SECRET=...   # solo si usas acciones con la sesión del usuario
```

Un componente de cliente que carga el widget y le pasa el token:

```tsx
// src/components/LoboluneScript.tsx
'use client';
import Script from 'next/script';
import { useEffect } from 'react';

declare global {
  interface Window {
    Lobolune?: { setUserToken(token: string | null): void; open(): void; reset(): void };
    LoboluneConfig?: { userToken?: string | null };
  }
}

export function LoboluneScript({ userToken }: { userToken: string | null }) {
  useEffect(() => {
    window.LoboluneConfig = { userToken }; // por si el widget aún no cargó
    window.Lobolune?.setUserToken(userToken);
  }, [userToken]);

  return (
    <Script
      src={`${process.env.NEXT_PUBLIC_LOBOLUNE_URL}/widget.js`}
      data-key={process.env.NEXT_PUBLIC_LOBOLUNE_PUBLIC_KEY}
      strategy="lazyOnload"
    />
  );
}
```

En el layout de las páginas con sesión (componente de servidor, así el secreto no llega al navegador):

```tsx
const token = createAssistantToken({ sub: user.id, accountId: account.id });
// ...
<LoboluneScript userToken={token} />
```

Al cerrar sesión, llama a `window.Lobolune?.reset()` para que el siguiente usuario no vea la conversación anterior.

### Opción B: tu propia interfaz de chat

Llama a Lobolune desde el servidor con la clave secreta, para que nunca llegue al navegador:

```ts
// src/app/api/soporte/chat/route.ts
export async function POST(req: Request) {
  const { conversationId, message } = await req.json();
  const userToken = /* createAssistantToken(...) si hay sesión */ null;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Api-Key': process.env.LOBOLUNE_SECRET_KEY!,
    ...(userToken ? { 'X-End-User-Token': userToken } : {}),
  };

  const id =
    conversationId ??
    (await (await fetch(`${process.env.LOBOLUNE_URL}/v1/conversations`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ channel: 'web' }),
    })).json()).conversationId;

  const res = await fetch(`${process.env.LOBOLUNE_URL}/v1/conversations/${id}/messages`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ message }),
  });
  return Response.json({ conversationId: id, ...(await res.json()) }, { status: res.status });
}
```

La respuesta trae `reply` y `escalated`. Si `escalated` es `true`, muestra que una persona va a continuar y consulta `GET /v1/conversations/{id}/messages` cada pocos segundos para mostrar los mensajes con `role: "human"`.

## 6. Invitar al equipo de soporte

Pestaña **Equipo**. El administrador que pusiste al crear la empresa ya aparece ahí. Invita por correo a quienes van a atender:

- **Agente:** solo ve y responde conversaciones.
- **Administrador:** además configura el asistente, los canales y el equipo.

Cada persona recibe un enlace para entrar, sin contraseña. Con "Avisar por correo" activado, le llega un correo cada vez que el asistente pasa una conversación a una persona. Sin nadie en el equipo, nadie se entera de lo que escala.

## 7. Atender lo que escala

En la pestaña **Conversaciones**, el filtro "Esperan a una persona" muestra los chats escalados. Desde ahí:

- **Responder:** el usuario lo ve en el widget en unos segundos, con el nombre de quien respondió. Si la conversación aún estaba con el asistente, responder la toma.
- **Devolver al asistente:** cuando el tema quedó resuelto.
- **Cerrar:** termina la conversación.

Para atender desde el sistema de la empresa, usa la clave secreta desde el servidor: `GET /v1/conversations?status=Escalated`, `POST /v1/conversations/{id}/reply` y `PUT /v1/conversations/{id}/status`.

## 8. WhatsApp (opcional)

Para que el mismo asistente atienda también por WhatsApp, sigue [whatsapp.md](whatsapp.md). Las conversaciones llegan a la misma bandeja.

## Lista de verificación antes de abrirlo a usuarios

- [ ] Dominios de producción en Canales e integración, y URLs https en las acciones.
- [ ] Documentos revisados (sobre todo precios y límites) y probados con preguntas reales.
- [ ] Reglas revisadas, sobre todo las de dinero, cuentas y datos personales.
- [ ] Al menos una persona en Equipo con "Avisar por correo", y el aviso probado.
- [ ] `App:PublicBaseUrl` y SMTP configurados en Lobolune.
- [ ] `LOBOLUNE_TOKEN_SECRET` distinto en producción y guardado como secreto.
- [ ] Acciones probadas desde el chat dentro de la aplicación, con un usuario con sesión.
- [ ] Clave de IA en un plan de pago si vas a manejar datos reales de usuarios (el nivel gratuito de Gemini puede usar el contenido para mejorar sus productos).
