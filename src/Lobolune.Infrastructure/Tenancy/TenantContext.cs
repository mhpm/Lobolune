using Lobolune.Core.Abstractions;
using Lobolune.Core.Domain;

namespace Lobolune.Infrastructure.Tenancy;

/// <summary>Scoped: un tenant por petición HTTP.</summary>
public sealed class TenantContext : ITenantContext
{
    public Tenant? Tenant { get; private set; }

    public Tenant RequiredTenant =>
        Tenant ?? throw new InvalidOperationException("No hay un tenant resuelto para esta petición.");

    public void Set(Tenant tenant)
    {
        if (Tenant is not null && Tenant.Id != tenant.Id)
        {
            throw new InvalidOperationException("El tenant de la petición ya fue fijado.");
        }

        Tenant = tenant;
    }
}
