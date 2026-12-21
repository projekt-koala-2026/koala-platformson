using koala.src.Modules.Account.Data;
using koala.src.Modules.Account.Dtos;
using koala.src.Modules.Account.Entities;
using koala.src.Modules.Account.Services;
using koala.src.Shared;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Moq;
using Xunit;
using static koala.src.Modules.Account.Tests.UnitTests.TestDataSeeder;
using static koala.src.Shared.RoleNames;

namespace koala.src.Modules.Account.Tests.UnitTests;

public partial class TeamServiceTests
{
    [Theory]
    [InlineData(NAME_ORGANIZATION_ADMIN, true)]
    [InlineData(NAME_ORGANIZATION_ADMIN, false)]
    [InlineData(NAME_ORGANIZATION_RODO_MODERATOR, true)]
    [InlineData(NAME_ORGANIZATION_RODO_MODERATOR, false)]
    public async Task TeamState_UpdatesModerationFlagAndVersionForAuthorizedRoles(string role, bool censor)
    {
        var (service, db, core) = await SetupTestEnvironment();
        await using var testDb = db;
        var team = await db.Teams.SingleAsync(t => t.Id == ID_TEAM_1);
        team.NameAccepted = censor;
        await db.SaveChangesAsync();

        var result = await service.UpdateTeamState(Principal(ID_USER_1, role), team.Id, new(censor));

        Assert.Equal(new TeamStateDto(team.Id, team.Name, censor), result);
        var stored = await db.Teams.AsNoTracking().SingleAsync(t => t.Id == team.Id);
        Assert.Equal(!censor, stored.NameAccepted);
        Assert.Equal(VERSION + 1, stored.Version);
        Assert.Equal(ID_USER_8, stored.GuardianId);
        Assert.Equal(VERSION, (await db.Teams.AsNoTracking().SingleAsync(t => t.Id == ID_TEAM_2)).Version);
        core.VerifyNoOtherCalls();
    }

    [Theory]
    [InlineData(null, KoalaErrorCodes.Unauthenticated)]
    [InlineData(NAME_ORGANIZATION_EDITOR, KoalaErrorCodes.Forbidden)]
    [InlineData(NAME_ORGANIZATION_REVIEWER, KoalaErrorCodes.Forbidden)]
    [InlineData(NAME_TEAM_CAPTAIN, KoalaErrorCodes.Forbidden)]
    [InlineData(NAME_TEAM_GUARDIAN, KoalaErrorCodes.Forbidden)]
    public async Task TeamState_RejectsUnauthorizedCallsWithoutChangingModeration(string? role, string expected)
    {
        var (service, db, _) = await SetupTestEnvironment();
        await using var testDb = db;
        var caller = role is null ? null : Principal(ID_USER_10, role);

        var error = await Assert.ThrowsAsync<KoalaException>(() => service.UpdateTeamState(caller, ID_TEAM_1, new(true)));

        Assert.Equal(expected, error.ErrorCode);
        var stored = await db.Teams.AsNoTracking().SingleAsync(t => t.Id == ID_TEAM_1);
        Assert.True(stored.NameAccepted);
        Assert.Equal(VERSION, stored.Version);
    }

    [Theory]
    [InlineData(NAME_ORGANIZATION_ADMIN)]
    [InlineData(NAME_ORGANIZATION_RODO_MODERATOR)]
    public async Task TeamState_ReportsMissingTeamToEitherAuthorizedRole(string role)
    {
        var (service, db, _) = await SetupTestEnvironment();
        await using var testDb = db;

        var error = await Assert.ThrowsAsync<KoalaException>(() =>
            service.UpdateTeamState(Principal(ID_USER_1, role), Guid.Empty, new(true)));

        Assert.Equal(KoalaErrorCodes.TeamNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task TeamState_ConcurrentRenameIsPreservedAndModerationReturnsConflict()
    {
        var (service, db, _) = await SetupTestEnvironment();
        await using var testDb = db;
        await using var writer = new AccountDbContext((DbContextOptions<AccountDbContext>)db.GetService<IDbContextOptions>());
        var current = await writer.Teams.SingleAsync(t => t.Id == ID_TEAM_1);
        current.Name = "Another editor's team name";
        current.Version++;
        await writer.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() =>
            service.UpdateTeamState(Principal(ID_USER_1, NAME_ORGANIZATION_ADMIN), ID_TEAM_1, new(true)));

        Assert.Equal(KoalaErrorCodes.Conflict, error.ErrorCode);
        var stored = await writer.Teams.AsNoTracking().SingleAsync(t => t.Id == ID_TEAM_1);
        Assert.Equal(current.Name, stored.Name);
        Assert.True(stored.NameAccepted);
        Assert.Equal(VERSION + 1, stored.Version);
    }

    [Theory]
    [InlineData("unknown", KoalaErrorCodes.UserNotFound)]
    [InlineData("unverified", KoalaErrorCodes.UserNotFound)]
    [InlineData("not-owner", KoalaErrorCodes.UserNotCaptainOfThisTeam)]
    public async Task DeleteTeamInternally_RequiresVerifiedOwner(string scenario, string expected)
    {
        var (service, db, core) = await SetupTestEnvironment();
        await using var testDb = db;
        var user = scenario switch
        {
            "unknown" => Guid.Empty,
            "unverified" => ID_USER_15,
            "not-owner" => ID_USER_8,
            _ => throw new ArgumentOutOfRangeException(nameof(scenario))
        };

        var error = await Assert.ThrowsAsync<KoalaException>(() => service.INTERNAL_DeleteTeamAsync(user));

        Assert.Equal(expected, error.ErrorCode);
        Assert.Equal(2, await db.Teams.CountAsync());
        core.VerifyNoOtherCalls();
    }

    [Theory]
    [InlineData(false, false)]
    [InlineData(false, true)]
    [InlineData(true, false)]
    [InlineData(true, true)]
    public async Task DeleteTeam_RemovesOnlyItsRecordsAndToleratesDocumentCleanupFailure(bool internalCall, bool fileFailure)
    {
        var (_, db, core) = await SetupTestEnvironment();
        await using var testDb = db;
        var doc = new Rodo { Id = Guid.NewGuid(), Type = RodoTypes.TYPE_PDF, Version = 1 };
        (await db.TeamMembers.SingleAsync(m => m.Id == ID_TEAM_MEMBER_1)).Rodo = doc;
        db.Rodos.Add(doc);
        await db.SaveChangesAsync();
        var rodo = new Mock<IRodoService>(MockBehavior.Strict);
        rodo.Setup(r => r.INTERNAL_DeleteRodoPhysicalFile(ID_TEAM_1, ID_TEAM_MEMBER_1))
            .Returns(fileFailure ? Task.FromException(new IOException("Could not remove document")) : Task.CompletedTask);
        var service = new TeamService(db, core.Object, rodo.Object);

        if (internalCall)
            await service.INTERNAL_DeleteTeamAsync(ID_USER_10);
        else
            await service.DeleteTeamAsync(Principal(ID_USER_10, NAME_TEAM_CAPTAIN), ID_TEAM_1);

        Assert.False(await db.Teams.AnyAsync(t => t.Id == ID_TEAM_1));
        Assert.True(await db.Teams.AnyAsync(t => t.Id == ID_TEAM_2));
        Assert.False(await db.TeamMembers.AnyAsync(m => m.TeamId == ID_TEAM_1));
        Assert.True(await db.TeamMembers.AnyAsync(m => m.TeamId == ID_TEAM_2));
        Assert.False(await db.TeamJoinCodes.AnyAsync(c => c.TeamId == ID_TEAM_1));
        Assert.False(await db.Rodos.AnyAsync(r => r.Id == doc.Id));
        Assert.True(await db.Users.AnyAsync(u => u.Id == ID_USER_10));
        rodo.Verify(r => r.INTERNAL_DeleteRodoPhysicalFile(ID_TEAM_1, ID_TEAM_MEMBER_1), Times.Once);
        rodo.VerifyNoOtherCalls();
        core.Verify(c => c.Internal_GetTheActiveEditionAsync(), internalCall ? Times.Never() : Times.Once());
    }
}
