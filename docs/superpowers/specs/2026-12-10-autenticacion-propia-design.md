# Autenticación propia: contraseña, Google y Microsoft

Fecha: 2026-12-10 · Estado: borrador para aprobación

## Intención

Hoy al panel de Lobolune se entra solo con un enlace de un solo uso por correo (sin contraseña).
Se quiere que las personas entren también con **correo + contraseña** y con **Google** o **Microsoft**,
y que puedan **recuperar su contraseña** solas.

La autenticación se hace dentro de Lobolune (ASP.NET Core), sin un servicio externo de identidad:
Lobolune ya tiene usuarios, sesiones, invitaciones, correo y límites de intentos, y los permisos
(empresa + rol) viven en su base de datos. Un proveedor externo obligaría a sincronizar dos sistemas
de usuarios y a depender de un tercero para el acceso de los clientes del producto.

## Objetivos

- Entrar con correo + contraseña.
- Entrar con Google y con Microsoft (cuentas personales y de trabajo/escuela).
- "Olvidé mi contraseña" por correo.
- Crear contraseña al aceptar una invitación (o elegir Google/Microsoft).
- Cambiar la contraseña y ver/vincular/desvincular Google y Microsoft desde el panel.
- **Se mantiene** el enlace por correo como cuarta forma de entrar ("Enviarme un enlace por correo").
- **Se mantiene** la clave de administración (`X-Admin-Key`) para scripts.

## No objetivos (por ahora)

- Registro público: sigue siendo **solo por invitación**. Google/Microsoft nunca crean usuarios.
- 2FA, passkeys, SSO empresarial (SAML, Okta, OIDC por cliente).
- Login de los usuarios finales del widget (eso es `EndUserToken`, no cambia).
- Usar ASP.NET Core Identity completo (sus tablas y `UserManager` duplicarían `User`/`UserSession`).

## Anti-objetivos (sería un fracaso aunque funcione)

- Que alguien entre a la cuenta de otra persona por un correo no verificado de un proveedor
  (en particular el correo editable de cuentas de trabajo de Microsoft).
- Que la pantalla de login revele qué correos tienen cuenta (más allá del caso de bloqueo, ver abajo).
- Que una persona sin membresía (o sin ser dueña de la plataforma) pueda entrar por cualquiera de las vías.
  La membresía se crea al invitar y dura hasta que la quitan; no se añade estado de "invitación aceptada".
- Romper a quienes hoy entran con enlace.

## Enfoques considerados

1. **Stack Auth (Hexclave)**: pantallas, contraseña, OAuth, 2FA y passkeys hechos. Descartado:
   dos fuentes de usuarios a sincronizar, invitaciones incómodas (se invita en Lobolune y la persona
   se registra en el tercero), dependencia externa para el acceso de clientes, y en producción igual
   exige crear las apps OAuth propias. Sin SDK .NET.
2. **ASP.NET Core Identity completo**: descartado por duplicar el modelo de usuarios y sesiones que ya existe.
3. **Elegido: piezas sueltas de ASP.NET Core sobre el modelo actual.**
   `PasswordHasher<User>` (paquete `Microsoft.Extensions.Identity.Core`) para las contraseñas,
   y los handlers `Google` y `OpenIdConnect` de ASP.NET Core para los proveedores,
   terminando siempre en la **misma cookie de sesión** que existe hoy (`lobolune_session`).

## Diseño

### Pantalla de login (panel, `#/`)

```
[ Continuar con Google ]        ← solo si está configurado
[ Continuar con Microsoft ]     ← solo si está configurado
────────── o ──────────
Correo      [            ]
Contraseña  [            ]   ¿Olvidaste tu contraseña?
[ Entrar ]
Enviarme un enlace por correo   ← el flujo actual
Clave de administración         ← el enlace discreto actual
```

Páginas nuevas del panel (rutas hash, como las actuales):
- `#/restablecer/<token>`: elegir contraseña nueva (desde "olvidé mi contraseña").
- `#/cuenta`: mi cuenta — cambiar/crear contraseña, proveedores vinculados (vincular/desvincular).
- Tras canjear una **invitación** (`#/acceder/<token>` con propósito Invite) y si el usuario no tiene
  contraseña ni proveedor: paso "Crea tu contraseña" con botones de Google/Microsoft y "Omitir por ahora".
- Errores que vuelven del proveedor: `#/?error=<codigo>` mostrado como aviso en la pantalla de login.

### Modelo de datos (migración EF nueva)

- `User`: `PasswordHash` (string, null = sin contraseña), `PasswordChangedAt`, `FailedLoginCount` (int),
  `LockoutEndsAt` (nullable).
- `ExternalLogin` (tabla nueva): `Id`, `UserId` (FK cascade), `Provider` (`google` | `microsoft`),
  `Subject`, `Email` (el que vino al vincular, informativo), `CreatedAt`, `LastUsedAt`.
  Índice único `(Provider, Subject)`; índice único `(UserId, Provider)` (una cuenta de cada proveedor por usuario).
  - Google: `Subject` = claim `sub`.
  - Microsoft: `Subject` = `tid` + `:` + `oid` (estable por persona; `sub` cambia por app).
- `LoginToken`: columna `Purpose` (`Login` | `Invite` | `PasswordReset`). Los existentes quedan como `Login`.
  Cada token sirve solo para su propósito: `/auth/verify` rechaza `PasswordReset` y el restablecimiento solo acepta `PasswordReset`.
  Vida: Login 20 min (como hoy), Invite 3 días (como hoy), PasswordReset 30 min.

### Reglas de acceso (todas las vías)

Una persona "tiene acceso" si `IsPlatformAdmin` o tiene al menos una membresía (regla actual de `/auth/login-link`).
Toda vía nueva la exige; sin acceso → mismo error genérico que credenciales incorrectas.

### Contraseña

- Mínimo 10 caracteres, máximo 128, sin reglas de composición; no puede ser igual al correo.
- Hash con `PasswordHasher<User>`; si `VerifyHashedPassword` devuelve `SuccessRehashNeeded`, se re-hashea.
- Si el correo no existe, se ejecuta igualmente una verificación contra un hash ficticio (tiempo constante aproximado).
- Bloqueo por usuario: 5 fallos seguidos → `LockoutEndsAt = ahora + 15 min`; éxito o restablecimiento lo reinician.
  Solo bloquea la vía de contraseña: enlace por correo, Google, Microsoft y restablecimiento siguen funcionando.
- Mensajes: siempre "Correo o contraseña incorrectos." salvo bloqueo:
  "Demasiados intentos. Espera 15 minutos o usa '¿Olvidaste tu contraseña?'".
  Decisión: revelar el bloqueo tras 5 intentos es aceptable (ya hay límite por IP) a cambio de no dejar a la persona confundida.
- Se sigue aplicando la política de rate limit `Auth` existente (10/min por ruta+IP) a todos los endpoints nuevos públicos.

### Endpoints nuevos / cambiados (`/auth`)

| Método y ruta | Quién | Qué hace |
|---|---|---|
| `GET /auth/providers` | público | `{ google: bool, microsoft: bool }` según configuración |
| `POST /auth/password-login` `{email,password}` | público | valida, crea sesión (cookie), 204 |
| `POST /auth/password-reset` `{email}` | público | respuesta genérica; si hay acceso, envía enlace `#/restablecer/<token>` (en Development devuelve el enlace, como hoy) |
| `POST /auth/password-reset/confirm` `{token,password}` | público | fija contraseña, borra **todas** las sesiones del usuario, limpia bloqueo, crea sesión nueva |
| `POST /auth/password` `{currentPassword?, password}` | sesión | crear o cambiar; `currentPassword` obligatorio si ya tiene una; borra las demás sesiones (no la actual) |
| `GET /auth/external/{provider}/start?mode=login\|link` | público / sesión para `link` | inicia el challenge del proveedor |
| `GET /auth/external/complete` | callback | resuelve el usuario, crea sesión o vincula, redirige al panel |
| `DELETE /auth/external/{provider}` | sesión | desvincula (siempre permitido: el enlace por correo sigue disponible) |
| `GET /auth/me` | sesión | se añade `hasPassword` y `externalLogins: [{provider, email}]` |
| `POST /auth/verify` | público | además devuelve `{ purpose }` para que el panel muestre el paso "Crea tu contraseña" tras una invitación |

Las rutas con sesión que cambian datos siguen exigiendo el header `X-Lobolune-Panel` (regla actual de `AdminAuthFilter`).
Las de "Mi cuenta" requieren un **usuario** (con la clave de administración no hay usuario → 400/403).

### Google y Microsoft

- `AddAuthentication()` con un esquema de cookie temporal `"External"` (vida ~10 min) como `SignInScheme` de:
  - `AddGoogle(...)`: scopes `openid email profile`.
  - `AddOpenIdConnect("microsoft", ...)`: authority `https://login.microsoftonline.com/common/v2.0`
    (personales + trabajo/escuela), `ResponseType = code`, validación de issuer adaptada a multi-tenant.
- Callback del handler: `/auth/external/{provider}/callback` (lo que se registra en Google/Microsoft
  como redirect URI, con `App:PublicBaseUrl` delante). Tras él, `/auth/external/complete`:
  1. Lee la identidad del esquema `External` y lo cierra.
  2. Busca `ExternalLogin (Provider, Subject)` → ese usuario.
  3. Si no existe y `mode=login`: busca un usuario por correo **solo si el correo está verificado** (abajo).
     Si lo encuentra y tiene acceso, crea el `ExternalLogin`. Si no, error `sin-acceso`.
  4. Si `mode=link`: el id del usuario se guardó en `AuthenticationProperties.Items` al iniciar
     (el inicio es same-site y sí lleva la cookie `SameSite=Strict`; el callback no la lleva).
     Se vincula a ese usuario aunque el correo del proveedor sea otro. Si el `(Provider, Subject)`
     ya pertenece a otro usuario → error `ya-vinculada`.
  5. Crea la sesión con el mismo código que `/auth/verify` (extraerlo a un servicio compartido),
     actualiza `LastLoginAt`, redirige a `/panel/#/` (o `#/cuenta` si fue `link`).
  Errores → redirección a `/panel/#/?error=<codigo>` en `mode=login` y a `/panel/#/cuenta?error=<codigo>` en `mode=link`
  (`sin-acceso`, `correo-no-verificado`, `ya-vinculada`, `proveedor-ya-vinculado`, `cancelado`).
  `proveedor-ya-vinculado`: el usuario ya tiene otra cuenta de ese proveedor vinculada; nunca se reemplaza un vínculo en silencio.
- La redirect URI se construye con `App:PublicBaseUrl`, no con la petición (en desarrollo Vite en 5173 hace proxy de `/auth` a la API en 5080).
- Tras entrar por un proveedor, el panel borra cualquier clave de administración guardada, igual que con el enlace por correo.
- **Correo verificado** (solo para el primer vínculo por correo en `mode=login`):
  - Google: claim `email_verified == true`.
  - Microsoft cuenta personal (`tid == 9188040d-6c67-4c5b-b112-36a304b66dad`): se acepta el correo.
  - Microsoft trabajo/escuela: exige el claim opcional `xms_edov == true` (se configura en el registro de la app;
    queda en la guía). Sin él → `correo-no-verificado`, con el mensaje de entrar por otra vía y vincular desde "Mi cuenta".
  - Riesgo aceptado: una cuenta personal de Google o Microsoft puede crearse con un correo de empresa.
    Quien deja una empresa podría seguir entrando así **si nadie le quita la membresía**. La protección es
    la misma que hoy con el enlace por correo: quitar a la persona del equipo corta todas las vías.
- Los proveedores sin `ClientId` configurado no se registran ni se muestran.
- Configuración: `Auth:Google:ClientId`, `Auth:Google:ClientSecret`, `Auth:Microsoft:ClientId`,
  `Auth:Microsoft:ClientSecret` (user-secrets en desarrollo, variables de entorno en Docker).
- Data Protection: las claves deben persistir (el estado OAuth y la cookie `External` dependen de ellas);
  si hoy no persisten en Docker, persistirlas en la base o en un volumen.

### Correos

- "Restablece tu contraseña" (nuevo), en el estilo de `LoginLinks`.
- El correo de invitación cambia el texto: "Entra con este enlace y crea tu contraseña, o usa Google/Microsoft
  con este mismo correo" (menciona solo los proveedores configurados).
- `LoginLinks` pasa a crear tokens con propósito y genera la URL según el propósito.

### Documentación

- `docs/autenticacion.md`: crear la app OAuth en Google Cloud y en Microsoft Entra (redirect URIs,
  claim `xms_edov`, dónde poner los secretos), y cómo se comportan las cuatro vías.
- Sección breve en la guía del panel (`guideSections.ts`) sobre cómo entrar.

### Pruebas

No hay proyecto de pruebas hoy. Decisión: crear `Lobolune.Api.Tests` (xUnit + `WebApplicationFactory`)
y cubrir al menos los flujos de contraseña, restablecimiento, bloqueo, regla de acceso y la resolución
de usuario de `/auth/external/complete` (con una identidad externa simulada, sin llamar a Google/Microsoft).
La base de pruebas (Postgres en contenedor u otra) la elige quien construya.

## Lo que queda a criterio de quien construya

- Nombres exactos de clases/servicios, y cómo extraer la creación de sesión compartida.
- Diseño visual fino de las pantallas, siguiendo los componentes shadcn existentes y `AuthLayout`.
- Dónde poner el acceso a "Mi cuenta" en la navegación del panel.
- Cómo persistir las claves de Data Protection.
- La infraestructura de la base para pruebas.
