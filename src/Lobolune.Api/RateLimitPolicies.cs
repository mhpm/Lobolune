using System.Threading.RateLimiting;
using Lobolune.Api.Tenancy;

namespace Lobolune.Api;

public static class RateLimitPolicies
{
    public const string PerApiKey = "per-api-key";

    /// <summary>Pedir enlaces de acceso: pocos por minuto por IP, para no usar Lobolune para enviar spam.</summary>
    public const string Auth = "auth";

    /// <summary>
    /// Límite por API key + IP. La clave pública es visible en el widget, así que esto
    /// es lo que evita que alguien la use para generar costo de IA sin control.
    /// </summary>
    public static IServiceCollection AddLoboluneRateLimiting(this IServiceCollection services, IConfiguration configuration)
    {
        var perMinute = configuration.GetValue("RateLimiting:PermitPerMinute", 30);
        var authPermit = configuration.GetValue("RateLimiting:AuthPermitPerMinute", 10);

        return services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.AddPolicy(PerApiKey, context =>
            {
                var key = context.Request.Headers[TenantResolutionMiddleware.ApiKeyHeader].ToString();
                var ip = context.Connection.RemoteIpAddress?.ToString() ?? "unknown";
                return RateLimitPartition.GetFixedWindowLimiter($"{key}|{ip}", _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = perMinute,
                    Window = TimeSpan.FromMinutes(1),
                    QueueLimit = 0,
                });
            });
            options.AddPolicy(Auth, context =>
                RateLimitPartition.GetFixedWindowLimiter(
                    $"{context.Request.Path}|{context.Connection.RemoteIpAddress}",
                    _ => new FixedWindowRateLimiterOptions { PermitLimit = authPermit, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
        });
    }
}
