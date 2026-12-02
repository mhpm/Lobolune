using Microsoft.EntityFrameworkCore;
using Lobolune.Core.Abstractions;
using Lobolune.Core.Domain;
using Lobolune.Infrastructure.Persistence;
using Lobolune.Infrastructure.Tenancy;

namespace Lobolune.Api.Tenancy;

/// <summary>
/// Resuelve el tenant de cada petición a /v1 a partir del header X-Api-Key:
/// <list type="bullet">
/// <item>pk_... (pública, va en el widget): solo se acepta desde los orígenes permitidos del tenant.</item>
/// <item>sk_... (secreta, servidor a servidor): se compara por hash.</item>
/// </list>
/// </summary>
public sealed class TenantResolutionMiddleware(RequestDelegate next, ILogger<TenantResolutionMiddleware> logger)
{
    public const string ApiKeyHeader = "X-Api-Key";

    public async Task InvokeAsync(HttpContext context, AppDbContext db, ITenantContext tenantContext)
    {
        if (!context.Request.Path.StartsWithSegments("/v1") || HttpMethods.IsOptions(context.Request.Method))
        {
            await next(context);
            return;
        }

        var key = context.Request.Headers[ApiKeyHeader].ToString();
        Tenant? tenant = null;

        if (key.StartsWith(ApiKeys.PublicPrefix, StringComparison.Ordinal))
        {
            tenant = await db.Tenants.AsNoTracking().FirstOrDefaultAsync(t => t.PublicKey == key && t.IsActive, context.RequestAborted);
            if (tenant is not null && !IsOriginAllowed(context.Request, tenant.Config))
            {
                logger.LogWarning("Tenant {Tenant}: origen no permitido {Origin}", tenant.Slug, RequestOrigin(context.Request));
                await Reject(context, StatusCodes.Status403Forbidden, "Origen no permitido para esta clave pública.");
                return;
            }
        }
        else if (key.StartsWith(ApiKeys.SecretPrefix, StringComparison.Ordinal))
        {
            var hash = ApiKeys.Hash(key);
            tenant = await db.Tenants.AsNoTracking().FirstOrDefaultAsync(t => t.SecretKeyHash == hash && t.IsActive, context.RequestAborted);
        }

        if (tenant is null)
        {
            await Reject(context, StatusCodes.Status401Unauthorized, "API key inválida o ausente.");
            return;
        }

        tenantContext.Set(tenant);
        context.Items[UsesSecretKeyItem] = key.StartsWith(ApiKeys.SecretPrefix, StringComparison.Ordinal);
        await next(context);
    }

    public const string UsesSecretKeyItem = "lobolune.secretKey";

    public static bool UsesSecretKey(HttpContext context) => context.Items[UsesSecretKeyItem] is true;

    private static bool IsOriginAllowed(HttpRequest request, TenantConfig config)
    {
        if (config.AllowedOrigins.Contains("*"))
        {
            return true;
        }

        var origin = RequestOrigin(request);
        return origin is not null
            && config.AllowedOrigins.Any(o => string.Equals(o.TrimEnd('/'), origin, StringComparison.OrdinalIgnoreCase));
    }

    /// <summary>Origin, o el origen del Referer (los GET del mismo origen no envían Origin).</summary>
    private static string? RequestOrigin(HttpRequest request)
    {
        var origin = request.Headers.Origin.ToString();
        if (!string.IsNullOrEmpty(origin))
        {
            return origin.TrimEnd('/');
        }

        return Uri.TryCreate(request.Headers.Referer.ToString(), UriKind.Absolute, out var referer)
            ? referer.GetLeftPart(UriPartial.Authority)
            : null;
    }

    private static Task Reject(HttpContext context, int status, string detail) =>
        Results.Problem(detail: detail, statusCode: status).ExecuteAsync(context);
}
