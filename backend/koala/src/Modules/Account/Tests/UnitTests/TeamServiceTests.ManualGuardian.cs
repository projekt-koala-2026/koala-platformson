using System.Security.Claims;
using koala.src.Modules.Account.Controllers;
using koala.src.Modules.Account.Data;
using koala.src.Modules.Account.Dtos;
using koala.src.Modules.Account.Entities;
using koala.src.Modules.Account.Services;
using koala.src.Shared;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Moq;
using Xunit;
using static koala.src.Modules.Account.Tests.UnitTests.TestDataSeeder;
using static koala.src.Shared.RoleNames;

namespace koala.src.Modules.Account.Tests.UnitTests;

public partial class TeamServiceTests
{
    public enum GuardianAssignmentFailure { MissingTeam, AlreadyAssigned, MissingUser, UnverifiedUser, EmptyId, CaptainWithoutGuardianRole, AdminWithoutGuardianRole }

    [Theory]
    [InlineData(null, false)]
    [InlineData(NAME_ORGANIZATION_ADMIN, false)]
    [InlineData("", true)]
    [InlineData(NAME_ORGANIZATION_EDITOR, true)]
    [InlineData(NAME_ORGANIZATION_REVIEWER, true)]
    [InlineData(NAME_TEAM_CAPTAIN, true)]
    [InlineData(NAME_TEAM_GUARDIAN, true)]
    [InlineData("UNKNOWN_ROLE", true)]
    [InlineData("organization_admin", true)]
    public async Task ManualAddGuardian_DeniesUnauthorizedRequests(string? role, bool authenticated)
    {
        var (service, db, _) = await SetupTestEnvironment();
        await using var testDb = db;

        var principal = authenticated
            ? Principal(ID_USER_11, string.IsNullOrEmpty(role) ? [] : [role])
            : role is null ? null : new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.Role, role)]));

        var error = await Assert.ThrowsAsync<KoalaException>(() => service.ManualAddGuardian(principal, ID_TEAM_2, ID_USER_9));
        Assert.Equal(authenticated ? KoalaErrorCodes.Forbidden : KoalaErrorCodes.Unauthenticated, error.ErrorCode);
        await AssertGuardianState(db, ID_TEAM_2, null, VERSION);
    }

    public static IEnumerable<object[]> GuardianAssignmentFailureCases() =>
        from role in OrganizationTeamManagers
        from failure in Enum.GetValues<GuardianAssignmentFailure>()
        select new object[] { role, failure };

    [Theory]
    [MemberData(nameof(GuardianAssignmentFailureCases))]
    public async Task ManualAddGuardian_RejectsInvalidAssignmentWithoutChangingEitherTeam(string role, GuardianAssignmentFailure failure)
    {
        var (service, db, _) = await SetupTestEnvironment();
        await using var testDb = db;
        var (teamId, guardianId, expectedError) = failure switch
        {
            GuardianAssignmentFailure.MissingTeam => (Guid.NewGuid(), ID_USER_9, KoalaErrorCodes.TeamNotFound),
            GuardianAssignmentFailure.AlreadyAssigned => (ID_TEAM_1, ID_USER_9, KoalaErrorCodes.TeamNotFound),
            GuardianAssignmentFailure.MissingUser => (ID_TEAM_2, Guid.NewGuid(), KoalaErrorCodes.UserNotFound),
            GuardianAssignmentFailure.UnverifiedUser => (ID_TEAM_2, ID_USER_13, KoalaErrorCodes.UserNotFound),
            GuardianAssignmentFailure.EmptyId => (ID_TEAM_2, Guid.Empty, KoalaErrorCodes.UserNotFound),
            GuardianAssignmentFailure.CaptainWithoutGuardianRole => (ID_TEAM_2, ID_USER_10, KoalaErrorCodes.Forbidden),
            GuardianAssignmentFailure.AdminWithoutGuardianRole => (ID_TEAM_2, ID_USER_2, KoalaErrorCodes.Forbidden),
            _ => throw new ArgumentOutOfRangeException(nameof(failure))
        };

        var error = await Assert.ThrowsAsync<KoalaException>(() =>
            service.ManualAddGuardian(Principal(ID_USER_1, role), teamId, guardianId));
        Assert.Equal(expectedError, error.ErrorCode);
        await AssertGuardianState(db, ID_TEAM_1, ID_USER_8, VERSION);
        await AssertGuardianState(db, ID_TEAM_2, null, VERSION);
    }

    public static IEnumerable<object[]> ValidGuardianAssignmentCases() =>
        from role in OrganizationTeamManagers
        from joinCodeLifetime in new int?[] { null, 1, -1 }
        select new object[] { role, joinCodeLifetime! };

    [Theory]
    [MemberData(nameof(ValidGuardianAssignmentCases))]
    public async Task ManualAddGuardian_PersistsGuardianAndReturnsTeamDetails(string role, int? joinCodeDays)
    {
        var (service, db, _) = await SetupTestEnvironment();
        await using var testDb = db;
        if (joinCodeDays.HasValue)
        {
            db.TeamJoinCodes.Add(new TeamJoinCode
            {
                TeamId = ID_TEAM_2,
                JoinCode = "DIFFCODE",
                CreatedAt = TIME_CREATED,
                UpdatedAt = TIME_CREATED,
                ExpiresAt = DateTime.UtcNow.AddDays(joinCodeDays.Value),
                Version = VERSION
            });
            await db.SaveChangesAsync();
        }

        db.ChangeTracker.Clear();
        var team = await service.ManualAddGuardian(Principal(ID_USER_1, role), ID_TEAM_2, ID_USER_9);

        Assert.Equal(ID_TEAM_2, team.Id);
        Assert.Equal(VERSION + 1, team.Version);
        Assert.Equal(ID_USER_11, team.TeamCaptain.Id);
        Assert.NotNull(team.TeamGuardian);
        Assert.Equal(ID_USER_9, team.TeamGuardian.Id);
        Assert.Equal(EMAIL_USER_9, team.TeamGuardian.Email);
        Assert.Contains(NAME_TEAM_GUARDIAN, team.TeamGuardian.Roles);
        Assert.Equal(ID_TEAM_MEMBER_3, Assert.Single(team.TeamMembers).TeamMemberId);
        Assert.Equal(joinCodeDays > 0 ? "DIFFCODE" : null, team.JoinCode?.JoinCode);
        await AssertGuardianState(db, ID_TEAM_2, ID_USER_9, VERSION + 1);
        await AssertGuardianState(db, ID_TEAM_1, ID_USER_8, VERSION);
    }

    [Theory]
    [InlineData(NAME_ORGANIZATION_ADMIN)]
    [InlineData(NAME_ORGANIZATION_RODO_MODERATOR)]
    public async Task ManualAddGuardian_DoesNotOverwriteConcurrentTeamChanges(string role)
    {
        var (service, db, _) = await SetupTestEnvironment();
        await using var testDb = db;
        await using var writer = new AccountDbContext((DbContextOptions<AccountDbContext>)db.GetService<IDbContextOptions>());
        var team = await writer.Teams.SingleAsync(t => t.Id == ID_TEAM_2);
        team.Version++;
        await writer.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() =>
            service.ManualAddGuardian(Principal(ID_USER_1, role), ID_TEAM_2, ID_USER_9));

        Assert.Equal(KoalaErrorCodes.Conflict, error.ErrorCode);
        await AssertGuardianState(writer, ID_TEAM_2, null, VERSION + 1);
    }

    [Theory]
    [InlineData(NAME_ORGANIZATION_ADMIN)]
    [InlineData(NAME_ORGANIZATION_RODO_MODERATOR)]
    public async Task ManualAddGuardian_AllowsReassignmentAfterRemoval(string role)
    {
        var (service, db, _) = await SetupTestEnvironment();
        await using var testDb = db;
        var principal = Principal(ID_USER_1, role);

        await service.DeleteTeamGuardianAsync(principal, ID_TEAM_1);
        var team = await service.ManualAddGuardian(principal, ID_TEAM_1, ID_USER_9);

        Assert.Equal(ID_USER_9, team.TeamGuardian?.Id);
        await AssertGuardianState(db, ID_TEAM_1, ID_USER_9, VERSION + 2);
    }

    [Fact]
    public async Task ManualAddGuardian_ControllerReturnsUpdatedTeam()
    {
        var (service, db, _) = await SetupTestEnvironment();
        await using var testDb = db;
        var controller = new TeamController(service, Mock.Of<IRodoService>())
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext { User = Principal(ID_USER_1, NAME_ORGANIZATION_ADMIN) }
            }
        };

        var result = Assert.IsType<ObjectResult>(await controller.ManualAddGuardian(ID_TEAM_2, ID_USER_9));
        var body = Assert.IsType<ApiResponseWrapper<TeamDto>>(result.Value);

        Assert.Equal(StatusCodes.Status200OK, result.StatusCode);
        Assert.True(body.Success);
        Assert.Equal(ID_TEAM_2, body.Data?.Id);
        Assert.Equal(ID_USER_9, body.Data?.TeamGuardian?.Id);
    }

    private static async Task AssertGuardianState(AccountDbContext db, Guid teamId, Guid? guardianId, int version)
    {
        var saved = await db.Teams.AsNoTracking().SingleAsync(t => t.Id == teamId);
        Assert.Equal(guardianId, saved.GuardianId);
        Assert.Equal(version, saved.Version);
    }
}
