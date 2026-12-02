using Microsoft.EntityFrameworkCore;
using Lobolune.Api.Auth;
using Lobolune.Core.Abstractions;
using Lobolune.Core.Domain;
using Lobolune.Infrastructure.Persistence;

namespace Lobolune.Api.Endpoints;

/// <summary>Equipo de cada empresa: quién entra a su panel y quién recibe los avisos.</summary>
public static class TeamEndpoints
{
    public static RouteGroupBuilder MapTeamEndpoints(this RouteGroupBuilder scoped)
    {
        scoped.MapGet("/members", async (Guid tenantId, AppDbContext db, AdminPrincipal principal, CancellationToken ct) =>
            await db.TenantMembers.AsNoTracking()
                .Where(m => m.TenantId == tenantId)
                .OrderBy(m => m.User!.Email)
                .Select(m => new MemberDto(
                    m.UserId,
                    m.User!.Email,
                    m.User.Name,
                    m.Role,
                    m.NotifyOnEscalation,
                    m.User.LastLoginAt,
                    principal.User != null && m.UserId == principal.User.Id))
                .ToListAsync(ct))
            .RequireTenantAdmin();

        scoped.MapPost("/members", async (
            Guid tenantId,
            InviteMemberRequest request,
            AppDbContext db,
            ITenantContext tenant,
            AdminPrincipal principal,
            LoginLinks links,
            CancellationToken ct) =>
        {
            var email = AuthEndpoints.NormalizeEmail(request.Email);
            if (email is null)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["email"] = ["Escribe un correo válido."] });
            }

            var user = await db.Users.FirstOrDefaultAsync(u => u.Email == email, ct);
            if (user is null)
            {
                user = new User { Email = email, Name = request.Name?.Trim() ?? "" };
                db.Users.Add(user);
            }
            else if (await db.TenantMembers.AnyAsync(m => m.TenantId == tenantId && m.UserId == user.Id, ct))
            {
                return Results.Conflict(new { error = $"{email} ya es parte del equipo." });
            }

            if (string.IsNullOrWhiteSpace(user.Name) && !string.IsNullOrWhiteSpace(request.Name))
            {
                user.Name = request.Name.Trim();
            }

            var member = new TenantMember { TenantId = tenantId, UserId = user.Id, Role = request.Role };
            db.TenantMembers.Add(member);
            await db.SaveChangesAsync(ct);

            await links.SendInviteAsync(user, tenant.RequiredTenant, request.Role, principal.DisplayName, ct);
            return Results.Created(
                $"/admin/tenants/{tenantId}/members/{user.Id}",
                new MemberDto(user.Id, user.Email, user.Name, member.Role, member.NotifyOnEscalation, user.LastLoginAt, false));
        }).RequireTenantAdmin();

        // Un administrador cambia el rol o el aviso de cualquiera; cada persona puede cambiar su propio aviso.
        scoped.MapPut("/members/{userId:guid}", async (
            Guid tenantId,
            Guid userId,
            UpdateMemberRequest request,
            AppDbContext db,
            AdminPrincipal principal,
            CancellationToken ct) =>
        {
            var isAdmin = principal.RoleIn(tenantId) == TenantRole.Admin;
            var isSelf = principal.User?.Id == userId;
            if (!isAdmin && !(isSelf && request.Role is null))
            {
                return Results.Problem("Solo un administrador puede cambiar esto.", statusCode: StatusCodes.Status403Forbidden);
            }

            var member = await db.TenantMembers.FirstOrDefaultAsync(m => m.TenantId == tenantId && m.UserId == userId, ct);
            if (member is null)
            {
                return Results.NotFound();
            }

            if (request.Role is { } role && role != member.Role)
            {
                if (member.Role == TenantRole.Admin && await IsLastAdminAsync(db, tenantId, userId, ct))
                {
                    return Results.Conflict(new { error = "La empresa necesita al menos un administrador." });
                }

                member.Role = role;
            }

            if (request.NotifyOnEscalation is { } notify)
            {
                member.NotifyOnEscalation = notify;
            }

            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        });

        scoped.MapDelete("/members/{userId:guid}", async (Guid tenantId, Guid userId, AppDbContext db, CancellationToken ct) =>
        {
            var member = await db.TenantMembers.FirstOrDefaultAsync(m => m.TenantId == tenantId && m.UserId == userId, ct);
            if (member is null)
            {
                return Results.NotFound();
            }

            if (member.Role == TenantRole.Admin && await IsLastAdminAsync(db, tenantId, userId, ct))
            {
                return Results.Conflict(new { error = "La empresa necesita al menos un administrador." });
            }

            db.TenantMembers.Remove(member);
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        }).RequireTenantAdmin();

        return scoped;
    }

    private static async Task<bool> IsLastAdminAsync(AppDbContext db, Guid tenantId, Guid userId, CancellationToken ct) =>
        !await db.TenantMembers.AnyAsync(m => m.TenantId == tenantId && m.Role == TenantRole.Admin && m.UserId != userId, ct);
}
