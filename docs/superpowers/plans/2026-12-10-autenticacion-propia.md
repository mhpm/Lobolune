# Autenticación propia — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que al panel se entre con correo + contraseña, Google o Microsoft (además del enlace por correo actual), con "olvidé mi contraseña" y una página "Mi cuenta".

**Architecture:** Todo termina en la cookie de sesión actual (`lobolune_session`, tabla `user_sessions`). Las contraseñas usan `PasswordHasher<User>` sin ASP.NET Identity completo. Google y Microsoft usan los handlers `Google` y `OpenIdConnect` de ASP.NET Core con una cookie temporal `"External"`; un servicio `ExternalLoginResolver` (probado sin OAuth) decide a qué usuario corresponde la identidad externa.

**Tech Stack:** .NET 10, ASP.NET Core minimal APIs, EF Core 10 + Npgsql, xUnit + `WebApplicationFactory` + Testcontainers (PostgreSQL con pgvector), React 19 + Vite + shadcn.

**Spec:** `docs/superpowers/specs/2026-12-10-autenticacion-propia-design.md` (léelo antes de cualquier tarea).

## Global Constraints

- Todo texto visible y comentarios en español, con el tono del código existente; identificadores en inglés como hoy.
- Paquetes .NET en la misma línea de versión que los existentes (10.0.x). Antes de usar la API de un paquete nuevo, consulta su documentación actual.
- Sesión: la misma cookie `SessionCookie` (`HttpOnly`, `SameSite=Strict`, 30 días). Rutas con sesión que cambian datos exigen el header `X-Lobolune-Panel`.
- Regla de acceso en todas las vías: `IsPlatformAdmin` o al menos una fila en `tenant_members`.
- Contraseña: mínimo 10, máximo 128 caracteres, sin reglas de composición, distinta del correo (comparación sin mayúsculas).
- Bloqueo: 5 fallos seguidos → 15 min. Solo afecta `POST /auth/password-login`.
- Vidas de token: Login 20 min, Invite 3 días, PasswordReset 30 min.
- Mensaje de credenciales: exactamente `Correo o contraseña incorrectos.`; de bloqueo: exactamente `Demasiados intentos. Espera 15 minutos o usa '¿Olvidaste tu contraseña?'.`
- Tenant id de cuentas personales de Microsoft: `9188040d-6c67-4c5b-b112-36a304b66dad`.
- Códigos de error externos: `sin-acceso`, `correo-no-verificado`, `ya-vinculada`, `proveedor-ya-vinculado`, `cancelado`.
- Configuración: `Auth:Google:ClientId`, `Auth:Google:ClientSecret`, `Auth:Microsoft:ClientId`, `Auth:Microsoft:ClientSecret`. Un proveedor sin `ClientId` no se registra ni se muestra.
- Las pruebas de la API necesitan Docker corriendo (Testcontainers).

## Review Focus

1. **Correo con mayúsculas/espacios** en login con contraseña, reset y vínculo externo: debe normalizarse con `AuthEndpoints.NormalizeEmail` igual que hoy. Test en Task 4 (`PasswordLogin_NormalizesEmail`) y Task 6 (`Resolve_MatchesEmailCaseInsensitively`).
2. **Usuario sin membresías que sí tiene contraseña** (lo quitaron de todos los equipos): no entra por ninguna vía. Tests en Task 4 (`PasswordLogin_UserWithoutAccess_GenericError`) y Task 6 (`Resolve_ExistingLinkButNoAccess_SinAcceso`).
3. **Token de un propósito usado en otro endpoint** (reset en `/auth/verify`, login en reset): rechazado. Tests en Task 3 y Task 5.
4. **Reset reutilizado o vencido**: segundo uso falla y no cambia la contraseña. Test en Task 5 (`ResetConfirm_TokenUsedTwice_Fails`).
5. **Sesión de clave de administración en rutas de "Mi cuenta"**: no hay usuario → 400 con mensaje claro, no excepción. Test en Task 4 (`ChangePassword_WithAdminKey_400`).

---

## Estructura de archivos

| Archivo | Responsabilidad |
|---|---|
| `src/Lobolune.Core/Domain/User.cs` (mod) | `User` con campos de contraseña/bloqueo; `ExternalLogin`; `LoginTokenPurpose`; `LoginToken.Purpose` |
| `src/Lobolune.Infrastructure/Persistence/AppDbContext.cs` (mod) | Mapeo `external_logins`, `Purpose`, claves de Data Protection |
| `src/Lobolune.Infrastructure/Persistence/Migrations/*_PasswordsAndExternalLogins.cs` (nuevo) | Migración |
| `src/Lobolune.Api/Auth/UserSessions.cs` (nuevo) | Crear/revocar sesiones; regla de acceso compartida |
| `src/Lobolune.Api/Auth/Passwords.cs` (nuevo) | Política, hash, verificación con bloqueo |
| `src/Lobolune.Api/Auth/ExternalIdentity.cs` (nuevo) | Leer claims de Google/Microsoft → identidad normalizada |
| `src/Lobolune.Api/Auth/ExternalLoginResolver.cs` (nuevo) | Decidir usuario / vínculo / error |
| `src/Lobolune.Api/Auth/ExternalAuthSetup.cs` (nuevo) | Registro de `AddAuthentication`, Google, Microsoft, Data Protection |
| `src/Lobolune.Api/Auth/LoginLinks.cs` (mod) | Tokens con propósito; correo de reset; texto de invitación |
| `src/Lobolune.Api/Endpoints/AuthEndpoints.cs` (mod) | Endpoints de contraseña |
| `src/Lobolune.Api/Endpoints/ExternalAuthEndpoints.cs` (nuevo) | Endpoints de Google/Microsoft |
| `src/Lobolune.Api/Endpoints/Contracts.cs` (mod) | DTOs nuevos |
| `src/Lobolune.Api/RateLimitPolicies.cs` (mod) | Límite `Auth` configurable |
| `tests/Lobolune.Api.Tests/` (nuevo) | Pruebas de integración |
| `src/Lobolune.Panel/src/api.ts`, `App.tsx`, `pages/Login.tsx` (mod); `pages/ResetPassword.tsx`, `pages/Account.tsx`, `pages/SetPassword.tsx`, `authErrors.ts` (nuevos) | Panel |
| `docs/autenticacion.md` (nuevo), `pages/guideSections.ts` (mod) | Documentación |

---

### Task 1: Proyecto de pruebas y punto de partida

**Files:**
- Create: `tests/Lobolune.Api.Tests/Lobolune.Api.Tests.csproj`, `tests/Lobolune.Api.Tests/LoboluneFactory.cs`, `tests/Lobolune.Api.Tests/CapturingEmailSender.cs`, `tests/Lobolune.Api.Tests/TestData.cs`, `tests/Lobolune.Api.Tests/MagicLinkTests.cs`
- Modify: `Lobolune.slnx` (añadir el proyecto en carpeta `/tests/`), `src/Lobolune.Api/Program.cs` (al final: `public partial class Program;`), `src/Lobolune.Api/RateLimitPolicies.cs`

**Interfaces:**
- Produces:
  - `LoboluneFactory : WebApplicationFactory<Program>, IAsyncLifetime` — levanta `pgvector/pgvector:pg17` con Testcontainers; entorno `Testing`; config en memoria: `ConnectionStrings:Default` (del contenedor), `Admin:ApiKey = "test-admin-key"`, `Admin:OwnerEmails = ""`, `RateLimiting:AuthPermitPerMinute = 1000`, `App:PublicBaseUrl = "http://localhost"`. Sustituye `IEmailSender` por `CapturingEmailSender` (singleton). Si el arranque exige otra config (p. ej. IA), pon valores ficticios aquí.
  - `LoboluneFactory.CreatePanelClient() -> HttpClient` — con `X-Lobolune-Panel: 1`, sin seguir redirecciones, con manejo de cookies.
  - `CapturingEmailSender.Sent : IReadOnlyList<EmailMessage>`; `CapturingEmailSender.LastTokenFor(string email) -> string` — extrae el token del último correo a ese destinatario (el segmento final de la URL `#/acceder/<token>` o `#/restablecer/<token>`).
  - `TestData.CreateUserAsync(IServiceProvider sp, string email, bool withMembership = true, string? password = null, bool platformAdmin = false) -> Task<User>` — crea `Tenant` mínimo (slug/nombre únicos, `PublicKey`/`SecretKeyHash` con `ApiKeys`) y membresía `Agent` si `withMembership`; si `password`, usa `sp.GetRequiredService<Passwords>().Set(user, password)` (existe desde Task 4; hasta entonces el parámetro no se usa).
  - `RateLimitPolicies`: la política `Auth` lee `RateLimiting:AuthPermitPerMinute` (por defecto 10).
- Todas las clases de prueba comparten la fábrica con `[Collection("api")]` + `ICollectionFixture<LoboluneFactory>`; cada test usa correos únicos (`$"{Guid.NewGuid():N}@test.local"`).

- [ ] **Step 1: Crear el proyecto** (xUnit, `Microsoft.AspNetCore.Mvc.Testing` 10.0.x, `Testcontainers.PostgreSql`, referencia a `Lobolune.Api`), la fábrica, el capturador de correos, `TestData`, `public partial class Program;` y el límite configurable.
- [ ] **Step 2: Escribir el test de humo del flujo actual**

```csharp
[Fact] public async Task MagicLink_ExistingMember_GetsSession()
{
    var email = TestData.NewEmail();
    await TestData.CreateUserAsync(factory.Services, email);
    var client = factory.CreatePanelClient();
    (await client.PostAsJsonAsync("/auth/login-link", new { email })).EnsureSuccessStatusCode();
    var token = factory.Emails.LastTokenFor(email);
    Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsJsonAsync("/auth/verify", new { token })).StatusCode);
    var me = await client.GetFromJsonAsync<JsonElement>("/auth/me");
    Assert.Equal(email, me.GetProperty("user").GetProperty("email").GetString());
}
```

- [ ] **Step 3: Ejecutar** `dotnet test tests/Lobolune.Api.Tests` → PASS (comportamiento actual; si falla, se arregla la fábrica, no la API).
- [ ] **Step 4: Commit** `🧪 proyecto de pruebas de la API`

---

### Task 2: Modelo de datos y migración

**Files:**
- Modify: `src/Lobolune.Core/Domain/User.cs`, `src/Lobolune.Infrastructure/Persistence/AppDbContext.cs`, `src/Lobolune.Infrastructure/Lobolune.Infrastructure.csproj`
- Create: migración `PasswordsAndExternalLogins` (con `dotnet ef migrations add` desde `src/Lobolune.Infrastructure`, como las existentes)
- Test: `tests/Lobolune.Api.Tests/SchemaTests.cs`

**Interfaces:**
- Produces:
  - `User`: `string? PasswordHash`, `DateTimeOffset? PasswordChangedAt`, `int FailedLoginCount`, `DateTimeOffset? LockoutEndsAt`.
  - `enum LoginTokenPurpose { Login, Invite, PasswordReset }`; `LoginToken.Purpose` (default `Login`), guardado como string (`HasConversion<string>().HasMaxLength(20)`); la migración rellena las filas existentes con `'Login'`.
  - `sealed class ExternalLogin { Guid Id; Guid UserId; required string Provider; required string Subject; string? Email; DateTimeOffset CreatedAt; DateTimeOffset? LastUsedAt; }` → tabla `external_logins`, FK cascade a `users`, únicos `(Provider, Subject)` y `(UserId, Provider)`. `DbSet<ExternalLogin> ExternalLogins`.
  - `AppDbContext : IDataProtectionKeyContext` con `DbSet<DataProtectionKey> DataProtectionKeys` (paquete `Microsoft.AspNetCore.DataProtection.EntityFrameworkCore`).
  - `static class ExternalProviders { const string Google = "google"; const string Microsoft = "microsoft"; }` en `User.cs`.

- [ ] **Step 1: Test que falla**

```csharp
[Fact] public async Task ExternalLogin_SameProviderSubjectTwice_Throws()
{
    // dos usuarios, mismo (google, "sub-1") → DbUpdateException
}
[Fact] public async Task LoginToken_DefaultsToLoginPurpose() { /* nuevo LoginToken → Purpose == Login tras guardar y releer */ }
```

- [ ] **Step 2:** `dotnet test --filter SchemaTests` → falla al compilar.
- [ ] **Step 3:** Cambios de dominio, mapeo, paquete y migración.
- [ ] **Step 4:** `dotnet test` → todo PASS (la fábrica aplica la migración al arrancar).
- [ ] **Step 5: Commit** `🗃️ contraseñas, vínculos externos y propósito de tokens`

---

### Task 3: Sesiones compartidas y tokens con propósito

**Files:**
- Create: `src/Lobolune.Api/Auth/UserSessions.cs`
- Modify: `src/Lobolune.Api/Auth/LoginLinks.cs`, `src/Lobolune.Api/Endpoints/AuthEndpoints.cs`, `src/Lobolune.Api/Endpoints/Contracts.cs`, `src/Lobolune.Api/Endpoints/TeamEndpoints.cs` (sin cambio de firma, ya llama `SendInviteAsync`), `src/Lobolune.Api/Endpoints/AdminEndpoints.cs` (ídem), `src/Lobolune.Api/Program.cs`
- Test: `tests/Lobolune.Api.Tests/MagicLinkTests.cs`

**Interfaces:**
- Produces (`UserSessions`, scoped):
  - `Task<bool> HasAccessAsync(User user, CancellationToken ct)` — la regla de acceso (sustituye la lógica inline de `/auth/login-link`).
  - `Task StartAsync(HttpContext http, User user, CancellationToken ct)` — crea `UserSession`, pone `LastLoginAt`, limpia tokens/sesiones vencidos del usuario (lo que hoy hace `/auth/verify`), `SaveChanges`, `SessionCookie.Append`.
  - `Task RevokeAllAsync(Guid userId, string? keepTokenHash, CancellationToken ct)`.
  - `static string? CurrentTokenHash(HttpContext http)` — hash de la cookie de sesión de la petición, o null.
- Produces (`LoginLinks`):
  - `Task<(LoginToken Token, User User)?> RedeemAsync(string token, LoginTokenPurpose expected, CancellationToken ct)` — valida hash, propósito, no usado, no vencido; marca `UsedAt`; no guarda (lo hace quien llama). null si no vale.
  - `CreateAsync` privado pasa a recibir `LoginTokenPurpose`; invitación → `Invite`, login → `Login`.
  - Texto de invitación (spec, sección Correos): `Entra con este enlace y crea tu contraseña` + `, o usa {proveedores} con este mismo correo` solo si hay proveedores configurados (lee `IOptions<ExternalAuthOptions>` de Task 6; hasta entonces, sin la frase de proveedores).
- `POST /auth/verify` devuelve `200 VerifyLoginResponse(LoginTokenPurpose Purpose)`; acepta `Login` e `Invite`, rechaza `PasswordReset` con el mismo 400 actual.

- [ ] **Step 1: Tests que fallan**

```csharp
[Fact] public async Task Verify_InviteToken_ReturnsInvitePurpose() { /* invitar por POST /admin/tenants/{id}/members con X-Admin-Key; verify → 200, purpose == "Invite" */ }
[Fact] public async Task Verify_ResetToken_Rejected() { /* insertar LoginToken Purpose=PasswordReset; verify → 400 */ }
```
y ajustar `MagicLink_ExistingMember_GetsSession` a `200` + `purpose == "Login"`.
- [ ] **Step 2:** ejecutar → FAIL.
- [ ] **Step 3:** implementar; registrar `UserSessions` en `Program.cs`.
- [ ] **Step 4:** `dotnet test` → PASS.
- [ ] **Step 5: Commit** `♻️ sesiones compartidas y tokens con propósito`

---

### Task 4: Entrar y cambiar la contraseña

**Files:**
- Create: `src/Lobolune.Api/Auth/Passwords.cs`
- Modify: `src/Lobolune.Api/Endpoints/AuthEndpoints.cs`, `Contracts.cs`, `src/Lobolune.Api/Lobolune.Api.csproj` (paquete `Microsoft.Extensions.Identity.Core`), `tests/.../TestData.cs` (usar `Passwords.Hash`)
- Test: `tests/Lobolune.Api.Tests/PasswordTests.cs`

**Interfaces:**
- Produces (`Passwords`, singleton, recibe `TimeProvider`):
  - `static string? Validate(string? password, string email)` → mensaje de error en español o null. Mensajes: `La contraseña debe tener al menos 10 caracteres.`, `La contraseña no puede tener más de 128 caracteres.`, `La contraseña no puede ser tu correo.`
  - `string Hash(User user, string password)`.
  - `PasswordCheck Check(User? user, string password)` → `enum PasswordCheck { Ok, Wrong, LockedOut }`. Con `user == null` verifica contra un hash ficticio estático y devuelve `Wrong`. Actualiza `FailedLoginCount`/`LockoutEndsAt` en la entidad (no guarda); `SuccessRehashNeeded` re-hashea; `Ok` pone contador a 0 y `LockoutEndsAt = null`.
  - `void Set(User user, string password)` — hash, `PasswordChangedAt`, limpia bloqueo.
- Endpoints:
  - `POST /auth/password-login` `PasswordLoginRequest(string Email, string Password)`, rate limit `Auth`. Normaliza correo; usuario sin acceso o sin contraseña → `Wrong`. Respuestas: 204 + cookie (vía `UserSessions.StartAsync`) | 400 `Correo o contraseña incorrectos.` | 400 con el mensaje de bloqueo. Guarda cambios de contador siempre.
  - `POST /auth/password` `ChangePasswordRequest(string? CurrentPassword, string Password)`, `AdminAuthFilter`. Sin `principal.User` → 400 `Esta acción necesita entrar con tu correo, no con la clave de administración.`; si ya tiene contraseña, `CurrentPassword` obligatorio y correcto (si no → 400 `La contraseña actual no es correcta.`, no cuenta para el bloqueo); valida política (400 `ValidationProblem` en `password`); `Set`; `RevokeAllAsync(userId, CurrentTokenHash(http))`; 204.

- [ ] **Step 1: Tests que fallan**

```csharp
PasswordLogin_Correct_StartsSession          // 204, /auth/me trae el usuario
PasswordLogin_Wrong_GenericError             // 400, detail == "Correo o contraseña incorrectos."
PasswordLogin_UnknownEmail_GenericError      // mismo 400 y mismo detail
PasswordLogin_UserWithoutAccess_GenericError // withMembership:false, contraseña correcta → mismo 400
PasswordLogin_NormalizesEmail                // "  USER@X.test " entra
PasswordLogin_FiveFailures_LocksOut          // 5 malas → la 6ª con la correcta da el mensaje de bloqueo
PasswordLogin_LockoutDoesNotBlockMagicLink   // tras bloqueo, login-link + verify → 200
ChangePassword_RequiresCurrent               // con contraseña previa y sin current → 400
ChangePassword_TooShort_ValidationError      // "123456789" → 400, errors.password
ChangePassword_RevokesOtherSessions          // dos clientes con sesión; cambia en A → B recibe 401 en /auth/me, A sigue con 200
ChangePassword_WithAdminKey_400              // X-Admin-Key → 400 con el mensaje de clave de administración
```
- [ ] **Step 2:** ejecutar → FAIL.
- [ ] **Step 3:** implementar `Passwords` y los dos endpoints.
- [ ] **Step 4:** `dotnet test` → PASS.
- [ ] **Step 5: Commit** `✨ entrar y cambiar con contraseña`

---

### Task 5: Olvidé mi contraseña

**Files:**
- Modify: `src/Lobolune.Api/Auth/LoginLinks.cs`, `AuthEndpoints.cs`, `Contracts.cs`
- Test: `tests/Lobolune.Api.Tests/PasswordResetTests.cs`

**Interfaces:**
- Consumes: `LoginLinks.RedeemAsync`, `Passwords.Validate/Set`, `UserSessions.HasAccessAsync/StartAsync/RevokeAllAsync`.
- Produces:
  - `LoginLinks.SendPasswordResetAsync(User user, CancellationToken ct) -> Task<string>` — token `PasswordReset` 30 min, URL `PanelUrl($"restablecer/{token}")`. Asunto `Restablece tu contraseña de Lobolune`; cuerpo en el estilo de `SendLoginAsync` (vence en 30 minutos, un solo uso, "si no lo pediste, ignora este correo").
  - `POST /auth/password-reset` `PasswordResetRequest(string Email)`, rate limit `Auth`: misma respuesta genérica siempre (`LoginLinkResponse` con mensaje `Si el correo tiene acceso a Lobolune, te enviamos un enlace para elegir una contraseña nueva.`; `DevLink` solo en Development). Envía solo si existe y `HasAccessAsync`.
  - `POST /auth/password-reset/confirm` `PasswordResetConfirmRequest(string Token, string Password)`, rate limit `Auth`: valida política **antes** de canjear (para no gastar el token); token inválido → 400 `El enlace venció o ya se usó. Pide uno nuevo.`; sin acceso → mismo 400; `Set` + `RevokeAllAsync(userId, null)` + `StartAsync`; 204.

- [ ] **Step 1: Tests que fallan**

```csharp
Reset_UnknownEmail_SameResponseNoEmail
Reset_Confirm_SetsPasswordAndSession   // luego password-login con la nueva → 204
Reset_Confirm_RevokesExistingSessions
Reset_Confirm_ClearsLockout
Reset_Confirm_ShortPassword_TokenStillValid // 400 validation; reintento con buena → 204
ResetConfirm_TokenUsedTwice_Fails
ResetConfirm_LoginToken_Rejected       // token de login-link en confirm → 400
```
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** `dotnet test` → PASS.
- [ ] **Step 5: Commit** `✨ olvidé mi contraseña`

---

### Task 6: Google y Microsoft

**Files:**
- Create: `src/Lobolune.Api/Auth/ExternalIdentity.cs`, `src/Lobolune.Api/Auth/ExternalLoginResolver.cs`, `src/Lobolune.Api/Auth/ExternalAuthSetup.cs`, `src/Lobolune.Api/Endpoints/ExternalAuthEndpoints.cs`, `docs/autenticacion.md`
- Modify: `Program.cs`, `AuthEndpoints.cs` (`/auth/me`), `Contracts.cs`, `Lobolune.Api.csproj` (paquetes `Microsoft.AspNetCore.Authentication.Google`, `Microsoft.AspNetCore.Authentication.OpenIdConnect`), `appsettings.json` (sección `Auth` vacía), `LoginLinks.cs` (frase de proveedores en la invitación)
- Test: `tests/Lobolune.Api.Tests/ExternalIdentityTests.cs`, `ExternalLoginResolverTests.cs`, `ExternalEndpointsTests.cs`

**Interfaces:**
- Produces:
  - `sealed class ExternalAuthOptions { ProviderOptions Google; ProviderOptions Microsoft; bool IsGoogleEnabled; bool IsMicrosoftEnabled; }`, `ProviderOptions { string ClientId; string ClientSecret; }` ← sección `Auth`.
  - `sealed record ExternalIdentity(string Provider, string Subject, string? Email, bool EmailVerified)`; `static ExternalIdentity? ExternalIdentity.FromPrincipal(string provider, ClaimsPrincipal principal)`:
    - Google: `Subject` = `ClaimTypes.NameIdentifier`; `Email` = `ClaimTypes.Email`; `EmailVerified` = claim `email_verified` igual a `"true"` (sin mayúsculas). En el setup, mapear `email_verified` con `ClaimActions.MapJsonKey`.
    - Microsoft (OIDC con `MapInboundClaims = false`): `Subject` = `$"{tid}:{oid}"`; `Email` = `email`, si falta `preferred_username`; `EmailVerified` = `tid == 9188040d-…` **o** `xms_edov` ∈ {`true`, `1`} (sin mayúsculas).
    - Correo normalizado con `AuthEndpoints.NormalizeEmail`. null si falta `Subject`.
  - `ExternalLoginResolver` (scoped): `Task<ExternalLoginResult> ResolveAsync(ExternalIdentity identity, Guid? linkUserId, CancellationToken ct)`; `sealed record ExternalLoginResult(User? User, string? Error)`; constantes en `static class ExternalLoginErrors` con los cinco códigos. Reglas (spec, pasos 2–4): vínculo existente → su usuario (actualiza `LastUsedAt`); en modo link, si el `(Provider, Subject)` es de otro → `ya-vinculada`; usuario objetivo ya tiene otro vínculo de ese proveedor → `proveedor-ya-vinculado`; modo login sin vínculo: `!EmailVerified` → `correo-no-verificado`; sin usuario por correo → `sin-acceso`; al final, sin `HasAccessAsync` → `sin-acceso`. Crea el `ExternalLogin` cuando corresponde; guarda.
  - `ExternalAuthSetup.AddLoboluneExternalAuth(this IServiceCollection, IConfiguration)`: Data Protection `PersistKeysToDbContext<AppDbContext>()`; `AddAuthentication()` con cookie `"External"` (10 min, `SameSite=Lax`); `AddGoogle` (si habilitado; `SignInScheme = "External"`, scopes `openid email profile`, `CallbackPath = "/auth/external/google/callback"`); `AddOpenIdConnect("microsoft", …)` (si habilitado; authority `https://login.microsoftonline.com/common/v2.0`, `ResponseType = "code"`, `MapInboundClaims = false`, `CallbackPath = "/auth/external/microsoft/callback"`, scopes `openid email profile`, validación de issuer multi-tenant: issuer con la forma `https://login.microsoftonline.com/{tid}/v2.0` y `{tid}` igual al claim `tid`). Ambos: `OnRemoteFailure` → redirige a `/panel/#/?error=cancelado` y `HandleResponse()`. Las redirect URI se construyen con `App:PublicBaseUrl` (en `OnRedirectToIdentityProvider` / `OnRedirectToAuthorizationEndpoint`), no con el host de la petición.
  - Endpoints (`ExternalAuthEndpoints.MapExternalAuthApi`):
    - `GET /auth/providers` → `AuthProvidersResponse(bool Google, bool Microsoft)`.
    - `GET /auth/external/{provider}/login` (público) y `GET /auth/external/{provider}/link` (`AdminAuthFilter`, exige `principal.User`): challenge con `RedirectUri = "/auth/external/complete"` e `Items["provider"]`, `Items["mode"]` (`login`|`link`), `Items["linkUserId"]` en link. Proveedor desconocido o no habilitado → 404. (Es la forma de la spec `start?mode=`: dos rutas para que la de vínculo pase por el filtro de sesión.)
    - `GET /auth/external/complete`: `AuthenticateAsync("External")`, `SignOutAsync("External")`, `FromPrincipal`, `ResolveAsync`; éxito → `StartAsync` y redirige a `/panel/#/` (login) o `/panel/#/cuenta` (link); error → `/panel/#/?error=…` (login) o `/panel/#/cuenta?error=…` (link). Sin resultado externo → `cancelado`.
    - `DELETE /auth/external/{provider}` (`AdminAuthFilter`, exige usuario) → borra el vínculo de ese proveedor; 204 (también si no existía).
  - `/auth/me`: `MeUser(Guid Id, string Email, string Name, bool HasPassword, IReadOnlyList<MeExternalLogin> ExternalLogins)`, `MeExternalLogin(string Provider, string? Email)`.
  - `docs/autenticacion.md`: crear la app en Google Cloud (pantalla de consentimiento, redirect `{PublicBaseUrl}/auth/external/google/callback`) y en Microsoft Entra (cuentas "de cualquier directorio y personales", redirect `{PublicBaseUrl}/auth/external/microsoft/callback`, secreto de cliente, claim opcional `xms_edov` en el token de ID), dónde poner los secretos (user-secrets / variables de entorno `Auth__Google__ClientId`, …), y las cuatro vías de entrada con sus reglas.

- [ ] **Step 1: Tests que fallan** (resolver y parsing con identidades construidas a mano; endpoints con la fábrica)

```csharp
FromPrincipal_Google_VerifiedEmail
FromPrincipal_MicrosoftPersonal_TrustsEmail
FromPrincipal_MicrosoftWork_WithoutEdov_NotVerified
FromPrincipal_MicrosoftWork_EdovTrue_Verified
Resolve_FirstLogin_VerifiedEmail_LinksAndReturnsUser
Resolve_MatchesEmailCaseInsensitively
Resolve_UnverifiedEmail_CorreoNoVerificado
Resolve_UnknownEmail_SinAcceso
Resolve_ExistingLink_ReturnsUserEvenIfEmailChanged
Resolve_ExistingLinkButNoAccess_SinAcceso
Resolve_LinkMode_SubjectOwnedByOther_YaVinculada
Resolve_LinkMode_UserHasOtherGoogle_ProveedorYaVinculado
Resolve_LinkMode_DifferentEmail_Links
Providers_NoneConfigured_BothFalse
Me_IncludesHasPasswordAndExternalLogins
DeleteExternal_RemovesLink
ExternalLogin_UnknownProvider_404
```
- [ ] **Step 2:** FAIL. **Step 3:** implementar y escribir la guía. **Step 4:** `dotnet test` → PASS.
- [ ] **Step 5: Verificación manual (requiere credenciales reales; si no las hay, anotarlo como pendiente para el usuario):** con `Auth:Google:*` en user-secrets, `dotnet run` y entrar con Google desde `http://localhost:5080/panel/`.
- [ ] **Step 6: Commit** `✨ entrar con Google y Microsoft`

---

### Task 7: Panel

**Files:**
- Modify: `src/Lobolune.Panel/src/api.ts`, `src/Lobolune.Panel/src/App.tsx`, `src/Lobolune.Panel/src/pages/Login.tsx`, `src/Lobolune.Panel/src/pages/guideSections.ts` (+ contenido de la guía donde viven las secciones)
- Create: `src/Lobolune.Panel/src/pages/ResetPassword.tsx`, `src/Lobolune.Panel/src/pages/Account.tsx`, `src/Lobolune.Panel/src/pages/SetPassword.tsx`, `src/Lobolune.Panel/src/authErrors.ts`

**Interfaces:**
- Consumes: los endpoints de Tasks 3–6.
- Produces:
  - `api`: `providers()`, `passwordLogin(email, password)`, `changePassword(currentPassword | null, password)`, `requestPasswordReset(email)`, `confirmPasswordReset(token, password)`, `unlinkExternal(provider)`; `verify` devuelve `{ purpose: 'Login' | 'Invite' }`; `Me.user` añade `hasPassword: boolean` y `externalLogins: { provider: 'google' | 'microsoft'; email: string | null }[]`. Los inicios externos son navegaciones (`window.location.href = '/auth/external/google/login'`), no `fetch`.
  - Rutas: `parseRoute` separa la query del hash antes de partir por `/`; nuevas rutas `{ page: 'reset'; token }` (`#/restablecer/<token>`) y `{ page: 'account' }` (`#/cuenta`). `readHashError(): string | null` lee `?error=` del hash.
  - `authErrors.ts`: `authErrorMessage(code: string): string` con estos textos exactos:
    - `sin-acceso`: `Ese correo no tiene acceso a Lobolune. Pide a un administrador de tu empresa que te invite.`
    - `correo-no-verificado`: `Microsoft no confirmó que ese correo sea tuyo. Entra con tu contraseña o con un enlace por correo y vincula Microsoft desde Mi cuenta.`
    - `ya-vinculada`: `Esa cuenta ya está vinculada a otro usuario de Lobolune.`
    - `proveedor-ya-vinculado`: `Ya tienes otra cuenta de ese proveedor vinculada. Desvincúlala primero desde Mi cuenta.`
    - `cancelado`: `No se completó el inicio de sesión con el proveedor.`
    - otro: `No se pudo iniciar sesión. Intenta de nuevo.`
- Comportamiento:
  - **Login** (maqueta de la spec): botones de proveedor solo si `providers()` los marca; formulario correo + contraseña; enlace "¿Olvidaste tu contraseña?" que cambia a un formulario de solo correo (con la pantalla "Revisa tu correo" y el `devLink` como hoy); "Enviarme un enlace por correo" conserva el flujo actual; "Clave de administración" se queda. Muestra `authErrorMessage(readHashError())` y limpia la query. Al entrar por proveedor o contraseña, `setAdminKey(null)`.
  - **SetPassword**: tras `verify` con `purpose === 'Invite'`, si `!me.user.hasPassword && externalLogins.length === 0`, mostrar "Crea tu contraseña" (contraseña + confirmación, botones Google/Microsoft que van a `/auth/external/{p}/link`, botón "Omitir por ahora").
  - **ResetPassword**: contraseña + confirmación; éxito → `go('/')` y `loadMe()`; errores del API mostrados tal cual.
  - **Account** (`#/cuenta`, acceso desde el menú de usuario existente): crear/cambiar contraseña (pide la actual si `hasPassword`); lista Google/Microsoft (solo configurados) con "Vincular" (navega a `/auth/external/{p}/link`) o "Desvincular" + correo vinculado; muestra el `?error=`. Con clave de administración (`me.user === null`) explica que no aplica.
  - Validación de cliente igual a la del servidor (10–128, distinta del correo) solo como ayuda; el servidor manda.
  - Guía: sección `acceso` ("Cómo entrar", grupo `Empieza aquí`) con las cuatro vías y "Mi cuenta".

- [ ] **Step 1:** implementar.
- [ ] **Step 2:** `npm run lint` y `npm run build` en `src/Lobolune.Panel` → sin errores.
- [ ] **Step 3: Verificación en el navegador** (`dotnet run` de la API con la base de docker-compose + `npm run dev`): entrar con enlace (Development muestra el enlace), crear contraseña en "Mi cuenta", salir, entrar con contraseña, 5 intentos malos → mensaje de bloqueo, "olvidé mi contraseña" → enlace dev → nueva contraseña → entra; invitar a alguien desde Equipo → abrir su enlace → aparece "Crea tu contraseña"; abrir `#/?error=sin-acceso` → aviso correcto. Capturas de cada pantalla nueva.
- [ ] **Step 4: Commit** `✨ panel: contraseña, proveedores y mi cuenta`
