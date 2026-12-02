# Conectar WhatsApp

Con esto, el asistente de una empresa contesta en su número de WhatsApp Business con los mismos documentos, reglas y acciones que en el chat del sitio. Lo que escala llega a la misma bandeja del panel y el equipo responde desde ahí: el cliente lo recibe en su WhatsApp.

Se usa la **WhatsApp Cloud API** de Meta (la oficial, sin intermediarios). La conexión se hace por empresa desde el panel, pestaña **Canales e integración**, sección WhatsApp.

## Antes de empezar

- Lobolune publicado en una URL **https** accesible desde internet (Meta no llama a `localhost`). `App:PublicBaseUrl` debe apuntar a esa URL.
- Una cuenta de Meta Business de la empresa y un número de teléfono que **no** esté usando la app normal de WhatsApp ni WhatsApp Business del celular. Si lo está, hay que borrarlo de esa app primero.

## 1. Crear la app en Meta

1. Entra a https://developers.facebook.com/apps y crea una app de tipo **Empresa** (Business).
2. Agrega el producto **WhatsApp** y vincula la cuenta de Meta Business.
3. En **WhatsApp > Configuración de la API**, agrega y verifica el número de la empresa.
4. Copia el **Phone number ID** (identificador del número, no el número en sí).

## 2. Token permanente

El token que aparece en "Configuración de la API" dura 24 horas: sirve para probar, no para producción.

1. En https://business.facebook.com/settings ve a **Usuarios > Usuarios del sistema** y crea uno con rol Administrador.
2. **Asignar activos**: dale la app con control total.
3. **Generar token** para esa app, sin vencimiento, con los permisos `whatsapp_business_messaging` y `whatsapp_business_management`.
4. Copia el token. Meta no lo vuelve a mostrar.

## 3. Secreto de la app

En la app de Meta, **Configuración de la app > Básica > Clave secreta de la app**. Lobolune lo usa para comprobar que cada mensaje viene de Meta y no de alguien que conoce la URL.

## 4. Conectar en el panel

En **Canales e integración > WhatsApp** llena:

| Campo | Valor |
|---|---|
| Phone number ID | El del paso 1 |
| Número (para mostrar) | El número como lo ve la gente, ej. `+52 55 1234 5678` |
| Token de acceso | El del paso 2 |
| Secreto de la app | El del paso 3 |

Guarda. Aparecen la **URL de devolución de llamada** y el **token de verificación**.

## 5. Webhook en Meta

1. En la app de Meta, **WhatsApp > Configuración > Webhook > Editar**.
2. Pega la URL (`https://TU-LOBOLUNE/channels/whatsapp/webhook`) y el token de verificación que muestra el panel.
3. **Verificar y guardar**. Si falla, revisa que la URL sea pública con https y que copiaste el token completo.
4. En **Campos del webhook**, suscríbete a `messages`.

Escribe al número desde tu WhatsApp. El asistente debe responder en unos segundos y la conversación aparece en la bandeja del panel con el nombre y el número del cliente.

## Cómo se comporta

- **Ventana de 24 horas.** WhatsApp solo deja enviar mensajes libres dentro de las 24 horas siguientes al último mensaje del cliente. Si el equipo responde después, el mensaje no se entrega y el panel lo marca con el motivo. Para escribir fuera de esa ventana se necesitan plantillas aprobadas por Meta (todavía no implementado).
- **Escalación.** Cuando el asistente pasa la conversación a una persona, le avisa al cliente una sola vez. Mientras espera, los mensajes nuevos del cliente se guardan sin respuesta automática, y el equipo recibe el correo de aviso.
- **Archivos.** Si el cliente manda una imagen, un audio, un documento o una ubicación, se guarda como `[Imagen]`, `[Audio]`, etc., y el asistente le pide que escriba su consulta.
- **Conversaciones.** Una conversación por número de cliente. Si se cerró, el siguiente mensaje abre una nueva.
- **Mensajes largos.** Se parten en trozos de 4000 caracteres (WhatsApp acepta hasta 4096).
- **Pausa.** Desmarcar "Responder por WhatsApp" hace que los mensajes se ignoren sin desconectar el número.

## Acciones (tools) por WhatsApp

En WhatsApp no hay sesión del usuario como en el sitio, así que las acciones con `auth: "EndUserToken"` no reciben token. Para WhatsApp conviene:

- Usar `auth: "TenantSecret"` en las acciones que el asistente pueda usar por ese canal.
- Que la API de la empresa identifique al cliente por su número de teléfono. El asistente lo conoce (está en su contexto) y puede pasarlo como parámetro, por ejemplo `GET /api/pedidos?telefono={telefono}`.
- No exponer por WhatsApp acciones que muestren datos sensibles solo con el número, si la empresa no verifica identidad de otra forma.

## Varias empresas, una o varias apps de Meta

- **Cada empresa con su propia app de Meta** (lo normal): cada una pone su token y su secreto en el panel.
- **Una sola app tuya para todas** (si eres proveedor de tecnología de Meta): pon el secreto una vez en `WhatsApp:AppSecret` y deja vacío el de cada empresa.

En ambos casos la URL del webhook es la misma; Lobolune enruta cada mensaje a su empresa por el Phone number ID.

## Probar sin Meta (desarrollo)

En Development la empresa demo trae un WhatsApp simulado (Phone number ID `100200300400`). Los envíos van a `/dev/mock-whatsapp` en lugar de Meta y se pueden ver en `GET /dev/mock-whatsapp/sent`. Para simular un mensaje entrante, envía al webhook un JSON con la forma del de Meta y la cabecera `X-Hub-Signature-256: sha256=<HMAC-SHA256 del cuerpo con demo-whatsapp-app-secret>`. Un número de cliente que termine en `0000` simula la ventana de 24 horas vencida.
