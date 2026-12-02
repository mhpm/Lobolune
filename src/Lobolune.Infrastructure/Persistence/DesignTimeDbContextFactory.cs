using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
using Pgvector.EntityFrameworkCore;
using Lobolune.Infrastructure.Tenancy;

namespace Lobolune.Infrastructure.Persistence;

/// <summary>
/// Solo para <c>dotnet ef migrations add</c>: crea el contexto sin levantar la API.
/// La cadena de conexión no se usa para generar migraciones.
/// </summary>
public sealed class DesignTimeDbContextFactory : IDesignTimeDbContextFactory<AppDbContext>
{
    public AppDbContext CreateDbContext(string[] args)
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseNpgsql("Host=localhost;Database=lobolune", npgsql => npgsql.UseVector())
            .Options;

        return new AppDbContext(options, new TenantContext());
    }
}
