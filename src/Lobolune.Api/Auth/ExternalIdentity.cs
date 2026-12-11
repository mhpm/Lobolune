using System.Security.Claims;
using Lobolune.Api.Endpoints;
using Lobolune.Core.Domain;

namespace Lobolune.Api.Auth;

/// <summary>
/// Quién volvió de Google o Microsoft. <see cref="Subject"/> identifica a la persona en el proveedor
/// y no cambia; el correo solo sirve para el primer vínculo y solo si el proveedor lo garantiza.
/// </summary>
public sealed record ExternalIdentity(string Provider, string Subject, string? Email, bool EmailVerified)
{
    /// <summary>Tenant de Microsoft de las cuentas personales (outlook.com, hotmail.com...).</summary>
    public const string MicrosoftPersonalTenant = "9188040d-6c67-4c5b-b112-36a304b66dad";

    /// <summary>Lee la identidad de los claims que dejó el handler. null si falta el identificador.</summary>
    public static ExternalIdentity? FromPrincipal(string provider, ClaimsPrincipal principal) => provider switch
    {
        ExternalProviders.Google => FromGoogle(principal),
        ExternalProviders.Microsoft => FromMicrosoft(principal),
        _ => null,
    };

    private static ExternalIdentity? FromGoogle(ClaimsPrincipal principal)
    {
        var subject = Value(principal, ClaimTypes.NameIdentifier);
        if (subject is null)
        {
            return null;
        }

        // El handler mapea el booleano JSON con ToString() ("True"); se compara sin mayúsculas.
        var verified = string.Equals(Value(principal, "email_verified"), "true", StringComparison.OrdinalIgnoreCase);
        return new ExternalIdentity(ExternalProviders.Google, subject, AuthEndpoints.NormalizeEmail(Value(principal, ClaimTypes.Email)), verified);
    }

    private static ExternalIdentity? FromMicrosoft(ClaimsPrincipal principal)
    {
        // Con MapInboundClaims = false los claims llegan con su nombre del token (tid, oid, email...).
        var tenantId = Value(principal, "tid");
        var objectId = Value(principal, "oid");
        if (tenantId is null || objectId is null)
        {
            return null;
        }

        var email = Value(principal, "email") ?? Value(principal, "preferred_username");

        // Cuentas personales: Microsoft verifica el correo. Trabajo/escuela: el correo lo edita el
        // administrador del directorio, así que solo vale con el claim opcional xms_edov.
        var edov = Value(principal, "xms_edov");
        var verified = string.Equals(tenantId, MicrosoftPersonalTenant, StringComparison.OrdinalIgnoreCase)
            || string.Equals(edov, "true", StringComparison.OrdinalIgnoreCase)
            || edov == "1";

        return new ExternalIdentity(ExternalProviders.Microsoft, $"{tenantId}:{objectId}", AuthEndpoints.NormalizeEmail(email), verified);
    }

    private static string? Value(ClaimsPrincipal principal, string type) =>
        principal.FindFirst(type)?.Value is { Length: > 0 } value ? value : null;
}
