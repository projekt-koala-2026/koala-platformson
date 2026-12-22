using koala.src.Modules.Core.Services;
using koala.src.Shared;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class SchoolServiceTests
{
    [Theory]
    [InlineData(null, KoalaErrorCodes.Unauthenticated)]
    [InlineData(RoleNames.NAME_TEAM_GUARDIAN, KoalaErrorCodes.Forbidden)]
    [InlineData(RoleNames.NAME_ORGANIZATION_REVIEWER, KoalaErrorCodes.Forbidden)]
    [InlineData(RoleNames.NAME_ORGANIZATION_EDITOR, KoalaErrorCodes.Forbidden)]
    public async Task DeleteAllSchools_UnauthorizedAttemptPreservesEveryRow(string? role, string expected)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var service = new SchoolService(db);
        var first = await service.CreateSchoolAsync(CoreTestDatabase.Admin(), Request("001"));
        var second = await service.CreateSchoolAsync(CoreTestDatabase.Admin(), Request("002"));
        var caller = role is null ? null : CoreTestDatabase.Principal(role);

        var error = await Assert.ThrowsAsync<KoalaException>(() => service.DeleteAllSchoolsAsync(caller));

        Assert.Equal(expected, error.ErrorCode);
        Assert.Equal(new[] { first.Id, second.Id }.Order(), (await db.Schools.Select(s => s.Id).ToListAsync()).Order());
    }

    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    [InlineData(3)]
    public async Task DeleteAllSchools_AdminCanClearAnyNumberOfRowsAndRetry(int count)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var service = new SchoolService(db);
        var admin = CoreTestDatabase.Admin();
        for (var index = 0; index < count; index++)
            await service.CreateSchoolAsync(admin, Request($"100{index}"));
        db.ChangeTracker.Clear();

        await service.DeleteAllSchoolsAsync(admin);
        Assert.False(await db.Schools.AnyAsync());

        await service.DeleteAllSchoolsAsync(admin);
        Assert.False(await db.Schools.AnyAsync());
    }
}
