# Entrar al panel: contraseña, Google y Microsoft

Al panel de Lobolune se entra de cuatro formas. Todas terminan en la misma sesión (30 días) y todas exigen lo mismo: ser el dueño de la plataforma o estar en el equipo de al menos una empresa.

| Vía | Qué hace falta configurar |
|---|---|
| Correo + contraseña | Nada. |
| Enlace por correo ("Enviarme un enlace por correo") | El correo saliente (SMTP), como hasta ahora. |
| Continuar con Google | Una app OAuth en Google Cloud (sección 1). |
| Continuar con Microsoft | Una app en Microsoft Entra (sección 2). |

La **clave de administración** (`X-Admin-Key`) sigue existiendo para scripts y para el primer acceso.

Los botones de Google y Microsoft solo aparecen si su `ClientId` está configurado. Sin configurar nada, el panel funciona igual que antes con contraseña y enlace.

## Antes de empezar

- `App:PublicBaseUrl` debe ser la dirección pública de Lobolune, por ejemplo `https://lobolune.tu-dominio.com` (sin `/` al final). Con ella se arman las direcciones de vuelta que se registran en Google y Microsoft; si no coinciden letra por letra, el proveedor rechaza la entrada.
- Las direcciones de vuelta son:
  - Google: `{PublicBaseUrl}/auth/external/google/callback`
  - Microsoft: `{PublicBaseUrl}/auth/external/microsoft/callback`
- En producción tienen que ser **https**. Google y Microsoft solo aceptan `http` para `localhost`.

Ejemplo: con `PublicBaseUrl = https://lobolune.tu-dominio.com`, la de Google es `https://lobolune.tu-dominio.com/auth/external/google/callback`.

## 1. Crear la app en Google Cloud

1. Entra a https://console.cloud.google.com con la cuenta de Google de la empresa y crea un proyecto (arriba, selector de proyectos > **Proyecto nuevo**). Nombre sugerido: `Lobolune`.
2. Ve a **APIs y servicios > Pantalla de consentimiento de OAuth** (en la consola nueva se llama **Google Auth Platform**) y pulsa **Comenzar**:
   - **Nombre de la app**: `Lobolune` (es lo que verá la gente al elegir su cuenta).
   - **Correo de asistencia**: un correo tuyo.
   - **Público**: **Externo** (para que entren personas de cualquier empresa).
   - **Información de contacto**: tu correo. Acepta la política y **Crear**.
3. En **Acceso a los datos** no hace falta agregar nada: Lobolune solo pide `openid`, `email` y `profile`, que Google no considera sensibles.
4. En **Público**, pulsa **Publicar app** para pasarla a "En producción". Mientras está en "Prueba", solo pueden entrar las cuentas que agregues como usuarios de prueba.
5. Ve a **Clientes > Crear cliente**:
   - **Tipo de aplicación**: **Aplicación web**.
   - **Nombre**: `Lobolune panel`.
   - **URIs de redireccionamiento autorizados > Agregar URI**: `https://TU-LOBOLUNE/auth/external/google/callback`. Si también vas a probar en tu computadora, agrega `http://localhost:5080/auth/external/google/callback`.
   - **Crear**.
6. Copia el **ID de cliente** y el **Secreto del cliente**. Guarda el secreto en un gestor de contraseñas: Google puede no volver a mostrarlo (si lo pierdes, crea otro secreto en el mismo cliente).

## 2. Crear la app en Microsoft Entra

Sirve para cuentas personales (outlook.com, hotmail.com, live.com) y para cuentas de trabajo o escuela (Microsoft 365) de cualquier empresa.

1. Entra a https://entra.microsoft.com con una cuenta de Microsoft. Si tu cuenta es personal y no tienes directorio, la primera vez Azure te pide crear uno gratuito.
2. Ve a **Identidad > Aplicaciones > Registros de aplicaciones > Nuevo registro**:
   - **Nombre**: `Lobolune`.
   - **Tipos de cuenta compatibles**: **Cuentas en cualquier directorio organizativo (cualquier inquilino de Microsoft Entra ID: multiinquilino) y cuentas de Microsoft personales (como Skype o Xbox)**. Es la opción de "cualquier directorio y personales"; con otra, una parte de la gente no podrá entrar.
   - **URI de redirección**: plataforma **Web**, `https://TU-LOBOLUNE/auth/external/microsoft/callback`.
   - **Registrar**.
3. En la página de la app, copia el **Id. de aplicación (cliente)**. Ese es el `ClientId`.
4. Si también vas a probar en tu computadora: **Autenticación > Web > Agregar URI**: `http://localhost:5080/auth/external/microsoft/callback` y **Guardar**.
5. **Certificados y secretos > Secretos de cliente > Nuevo secreto de cliente**: descripción `Lobolune`, vencimiento el más largo que ofrezca (24 meses). Copia la columna **Valor** (no el "Id. de secreto"); Microsoft no la vuelve a mostrar. Ese es el `ClientSecret`.
   - Anota en tu calendario la fecha de vencimiento: cuando el secreto vence, nadie puede entrar con Microsoft hasta que crees uno nuevo y lo pongas en la configuración.
6. **Configuración de token > Agregar notificación opcional**:
   - **Tipo de token**: **Id.**
   - Marca `email` y `xms_edov` y pulsa **Agregar**. Si pregunta por el permiso de correo de Microsoft Graph, acepta.
   - `xms_edov` le dice a Lobolune si Microsoft comprobó que el correo de una cuenta de trabajo pertenece de verdad a esa empresa. Sin él, las cuentas de trabajo no pueden entrar la primera vez por correo (ver "Reglas" abajo). Microsoft solo lo manda si también va el claim `email`.

## 3. Poner las claves en Lobolune

Son cuatro valores; un proveedor sin `ClientId` simplemente no aparece.

| Clave | Variable de entorno (Docker, servidor) |
|---|---|
| `Auth:Google:ClientId` | `Auth__Google__ClientId` |
| `Auth:Google:ClientSecret` | `Auth__Google__ClientSecret` |
| `Auth:Microsoft:ClientId` | `Auth__Microsoft__ClientId` |
| `Auth:Microsoft:ClientSecret` | `Auth__Microsoft__ClientSecret` |

Nunca los escribas en `appsettings.json` (ese archivo va al repositorio).

**En tu computadora** (user-secrets, quedan fuera del repositorio), desde la carpeta del proyecto:

```bash
dotnet user-secrets set "Auth:Google:ClientId" "123-abc.apps.googleusercontent.com" --project src/Lobolune.Api
dotnet user-secrets set "Auth:Google:ClientSecret" "GOCSPX-..." --project src/Lobolune.Api
dotnet user-secrets set "Auth:Microsoft:ClientId" "00000000-0000-0000-0000-000000000000" --project src/Lobolune.Api
dotnet user-secrets set "Auth:Microsoft:ClientSecret" "el-valor-del-secreto" --project src/Lobolune.Api
```

**En el servidor**: agrega las variables de entorno de la tabla (con doble guion bajo) donde ya pones las demás, por ejemplo en el `environment:` del servicio de Lobolune en Docker Compose.

Reinicia Lobolune después de cambiarlas.

## 4. Probar

1. Abre el panel (`http://localhost:5080/panel/` en tu computadora, o tu URL pública). Deben verse los botones **Continuar con Google** y/o **Continuar con Microsoft**.
2. Entra con una cuenta cuyo correo ya esté en el equipo de alguna empresa. La primera vez Google o Microsoft piden permiso para compartir tu nombre y correo con Lobolune.
3. Ya dentro, en **Mi cuenta** se ve el proveedor vinculado.

Si trabajas el panel con Vite (`npm run dev`, puerto 5173), la vuelta del proveedor llega a la dirección de `App:PublicBaseUrl` (5080) y termina en el panel compilado de ese puerto. Para terminar en Vite, pon `App:PublicBaseUrl` en `http://localhost:5173` (Vite pasa `/auth` a la API) y registra también `http://localhost:5173/auth/external/.../callback` en Google y Microsoft.

## Reglas

- **Nadie se registra solo.** Google y Microsoft nunca crean usuarios: la persona tiene que haber sido invitada antes (o ser el dueño de la plataforma).
- **Primera vez con un proveedor**: Lobolune busca a la persona por el correo de la cuenta, y solo si el proveedor garantiza ese correo:
  - Google: correo verificado por Google.
  - Microsoft, cuenta personal: se acepta el correo.
  - Microsoft, cuenta de trabajo o escuela: solo si llega `xms_edov` en verdadero (paso 2.6). El administrador de una empresa puede poner cualquier correo a sus usuarios; sin esa comprobación alguien podría hacerse pasar por otra persona.
  Si coincide, la cuenta del proveedor queda **vinculada**.
- **Las siguientes veces** manda el vínculo, no el correo: si la persona cambia el correo en Google o Microsoft, sigue entrando.
- **Vincular desde Mi cuenta**: con la sesión abierta (por cualquier vía), la persona puede vincular su Google o Microsoft aunque tenga otro correo (por ejemplo su Gmail personal). Es la salida para cuentas de trabajo de Microsoft sin `xms_edov`. Desvincular también se hace ahí.
- **Una cuenta de cada proveedor por persona**, y una cuenta de proveedor solo puede estar vinculada a una persona. Nunca se reemplaza un vínculo sin avisar: para cambiarlo, primero se desvincula.
- **Quitar a alguien del equipo corta todas las vías** (contraseña, enlace, Google y Microsoft). Ojo: si alguien deja la empresa pero sigue en el equipo, puede seguir entrando con un Google o Microsoft personal creado con el correo de la empresa. Hay que quitarle la membresía.
- **Restablecer la contraseña desvincula Google y Microsoft y cierra todas las sesiones** (también anula los demás enlaces pendientes y cualquier vínculo a medias). Si hace falta, se vuelven a vincular desde Mi cuenta.
- **El bloqueo por intentos** (5 contraseñas malas seguidas = 15 minutos) solo afecta a la contraseña. Mientras tanto la persona puede entrar con enlace, Google o Microsoft, o restablecer la contraseña.
- **Invitaciones**: el correo dice "Entra con este enlace y crea tu contraseña, o usa Google o Microsoft con este mismo correo" (nombra solo los proveedores configurados).

### Avisos que ve la persona

Cuando algo falla, el panel vuelve a la pantalla de entrar (o a Mi cuenta si estaba vinculando) con uno de estos códigos:

| Código | Qué pasó | Qué hacer |
|---|---|---|
| `sin-acceso` | No hay nadie en ningún equipo con ese correo, o ya no tiene acceso. | Pedir que la inviten, o entrar con el correo con el que la invitaron. |
| `correo-no-verificado` | El proveedor no confirmó que el correo sea de esa persona (correo sin verificar en Google, o cuenta de trabajo de Microsoft sin `xms_edov`). | Entrar con contraseña o enlace y vincular la cuenta desde Mi cuenta. |
| `ya-vinculada` | Esa cuenta de Google/Microsoft ya está vinculada a otra persona. | Desvincularla desde la sesión de esa otra persona. |
| `proveedor-ya-vinculado` | La persona ya tiene otra cuenta de ese proveedor vinculada. | Desvincular la anterior en Mi cuenta y volver a vincular. |
| `cancelado` | Canceló en Google/Microsoft, tardó demasiado o la vuelta no fue válida. | Volver a intentar. |

## Problemas comunes

- **Google dice `redirect_uri_mismatch`** o **Microsoft dice `AADSTS50011`**: la dirección de vuelta registrada no es exactamente `{PublicBaseUrl}/auth/external/{google|microsoft}/callback`. Revisa `https` contra `http`, el puerto y que `PublicBaseUrl` no termine en `/`.
- **Google solo deja entrar a algunas cuentas**: la app sigue "En prueba" (paso 1.4).
- **Microsoft pide "aprobación del administrador"** a gente de alguna empresa: esa empresa no deja a sus empleados autorizar apps por su cuenta. Su administrador de Microsoft 365 tiene que aprobar Lobolune una vez, o la persona entra con contraseña o enlace.
- **Nadie puede entrar con Microsoft de un día para otro**: venció el secreto de cliente (paso 2.5).
- **Todos ven `cancelado` justo después de un despliegue con varias copias de Lobolune**: Lobolune guarda sus claves de cifrado en la tabla `data_protection_keys` de la base; todas las copias deben usar la misma base. No borres esa tabla.
