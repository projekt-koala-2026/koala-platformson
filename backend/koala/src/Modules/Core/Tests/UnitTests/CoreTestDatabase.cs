using System.Security.Claims;
using koala.src.Modules.Core.Data;
using koala.src.Modules.Core.Entities;
using koala.src.Shared;
using Microsoft.EntityFrameworkCore;

namespace koala.src.Modules.Core.Tests.UnitTests;

internal static class CoreTestDatabase
{
    public static CoreDbContext Create()
    {
        var options = new DbContextOptionsBuilder<CoreDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        return new CoreDbContext(options);
    }

    public static ClaimsPrincipal Admin() => Principal(RoleNames.NAME_ORGANIZATION_ADMIN);

    public static ClaimsPrincipal Principal(params string[] roles) => new(
        new ClaimsIdentity(roles.Select(role => new Claim(ClaimTypes.Role, role)), "CoreTest"));

    public static Edition Edition(Guid? id = null, string state = LifecycleStates.STATE_INACTIVE, string name = "Test edition", int version = 1)
    {
        var now = DateTime.UtcNow;
        return new Edition
        {
            Id = id ?? Guid.NewGuid(), Name = name, State = state,
            TeamRegisterOpen = now.AddDays(1), TeamRegisterClose = now.AddDays(2),
            CreatedAt = now, UpdatedAt = now, Version = version
        };
    }
}
