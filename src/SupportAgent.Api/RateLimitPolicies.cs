using System.Threading.RateLimiting;
using SupportAgent.Api.Tenancy;

namespace SupportAgent.Api;

public static class RateLimitPolicies
{
    public const string PerApiKey = "per-api-key";

    /// <summary>
    /// Límite por API key + IP. La clave pública es visible en el widget, así que esto
    /// es lo que evita que alguien la use para generar costo de IA sin control.
    /// </summary>
    public static IServiceCollection AddSupportAgentRateLimiting(this IServiceCollection services, IConfiguration configuration)
    {
        var perMinute = configuration.GetValue("RateLimiting:PermitPerMinute", 30);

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
        });
    }
}
