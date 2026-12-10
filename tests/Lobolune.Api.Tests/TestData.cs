using Lobolune.Core.Domain;
using Lobolune.Infrastructure.Persistence;
using Lobolune.Infrastructure.Tenancy;
using Microsoft.Extensions.DependencyInjection;

namespace Lobolune.Api.Tests;

public static class TestData
{
    public static string NewEmail() => $"{Guid.NewGuid():N}@test.local";

    /// <summary>
    /// Crea un usuario y, si <paramref name="withMembership"/>, una empresa mínima donde es Agent.
    /// <paramref name="password"/> se aplica con <c>Passwords</c> a partir de la Task 4; hasta entonces no se usa.
    /// </summary>
    public static async Task<User> CreateUserAsync(
        IServiceProvider sp, string email, bool withMembership = true, string? password = null, bool platformAdmin = false)
    {
        using var scope = sp.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var user = new User { Email = email.ToLowerInvariant(), IsPlatformAdmin = platformAdmin };
        db.Users.Add(user);

        if (withMembership)
        {
            var suffix = Guid.NewGuid().ToString("N")[..12];
            var tenant = new Tenant
            {
                Slug = $"t-{suffix}",
                Name = $"Empresa {suffix}",
                PublicKey = ApiKeys.NewPublicKey(),
                SecretKeyHash = ApiKeys.Hash(ApiKeys.NewSecretKey()),
            };
            db.Tenants.Add(tenant);
            db.TenantMembers.Add(new TenantMember { TenantId = tenant.Id, UserId = user.Id, Role = TenantRole.Agent });
        }

        await db.SaveChangesAsync();
        return user;
    }
}
