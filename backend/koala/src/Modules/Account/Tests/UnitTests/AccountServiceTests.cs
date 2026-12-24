using System.Security.Claims;
using System.Text.Json;
using koala.src.Modules.Account.Data;
using koala.src.Modules.Account.Entities;
using koala.src.Modules.Account.Services;
using koala.src.Shared;
using koala.src.Shared.Account;
using Microsoft.EntityFrameworkCore;
using Moq;
using StackExchange.Redis;
using Xunit;
using static koala.src.Shared.RoleNames;

namespace koala.src.Modules.Account.Tests.UnitTests;

public class AccountServiceTests
{
    [Theory]
    [InlineData(null, false)]
    [InlineData(null, true)]
    [InlineData("", true)]
    [InlineData("invalid", true)]
    [InlineData("00000000-0000-0000-0000-000000000000", true)]
    [InlineData("b4d7b4bd-1e1c-4c36-ab32-86331ec201b1", false)]
    public async Task ValidateSession_RejectsMissingOrInvalidTokensBeforeCacheLookup(string? token, bool authenticated)
    {
        await using var db = CreateDatabase();
        var cache = new Mock<ICacheService>(MockBehavior.Strict);
        var principal = new ClaimsPrincipal(new ClaimsIdentity(
            token is null ? [] : [new Claim("SessionToken", token)], authenticated ? "Test" : null));

        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db, cache).Internal_ValidateSessionFromPrincipalAsync(principal));

        Assert.Equal(KoalaErrorCodes.Unauthenticated, error.ErrorCode);
        cache.VerifyNoOtherCalls();
    }

    [Theory]
    [InlineData(-1)]
    [InlineData(0)]
    [InlineData(1)]
    public async Task ValidateSession_UsesTheCachedSessionUntilItExpires(int minutesFromNow)
    {
        await using var db = CreateDatabase();
        var cache = new Mock<ICacheService>(MockBehavior.Strict);
        var now = DateTime.UtcNow;
        var token = Guid.NewGuid();
        var userId = Guid.NewGuid();
        var dto = new _SessionResponseDto(Guid.NewGuid(), token, userId, now.AddHours(-1), now.AddMinutes(minutesFromNow),
            [NAME_ORGANIZATION_EDITOR], new(userId, "Ala", "Nowak", "user@example.test", false,
                [NAME_ORGANIZATION_EDITOR], now, now, 3));
        var key = CacheKey(token);
        cache.Setup(c => c.GetValueAtKeyAsync(key)).ReturnsAsync(JsonSerializer.Serialize(dto));
        var service = Service(db, cache);

        if (minutesFromNow > 0)
        {
            var result = Assert.IsType<_SessionResponseDto>(await service.Internal_ValidateSessionFromPrincipalAsync(Principal(token)));
            Assert.Equal(dto.SessionId, result.SessionId);
            Assert.Equal(dto.SessionToken, result.SessionToken);
            Assert.Equal(dto.ExpiresAt, result.ExpiresAt);
            Assert.Equal(dto.User.Email, result.User.Email);
            Assert.Equal(dto.UserRoles, result.UserRoles);
        }
        else
        {
            cache.Setup(c => c.RemoveKeyAsync(key)).Returns(Task.CompletedTask);
            var error = await Assert.ThrowsAsync<KoalaException>(() => service.Internal_ValidateSessionFromPrincipalAsync(Principal(token)));
            Assert.Equal(KoalaErrorCodes.Unauthenticated, error.ErrorCode);
            cache.Verify(c => c.RemoveKeyAsync(key), Times.Once);
        }

        cache.Verify(c => c.GetValueAtKeyAsync(key), Times.Once);
        cache.VerifyNoOtherCalls();
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("null")]
    public async Task ValidateSession_LoadsCurrentRolesFromDatabaseAndCachesTheFullProjection(string? cachedValue)
    {
        await using var db = CreateDatabase();
        var user = AddUser(db, "captain", verified: true, roles: [NAME_TEAM_CAPTAIN, NAME_ORGANIZATION_EDITOR]);
        var session = AddSession(db, user, DateTime.UtcNow.AddMinutes(15));
        await db.SaveChangesAsync();
        db.ChangeTracker.Clear();
        var cache = new Mock<ICacheService>(MockBehavior.Strict);
        string? storedJson = null;
        var key = CacheKey(session.Token);
        cache.Setup(c => c.GetValueAtKeyAsync(key)).ReturnsAsync(cachedValue);
        cache.Setup(c => c.SetValueAtKeyAsync(key, It.IsAny<string>(), It.IsAny<Expiration>()))
            .Callback<string, string, Expiration>((_, json, _) => storedJson = json)
            .Returns(Task.CompletedTask);

        var result = Assert.IsType<_SessionResponseDto>(await Service(db, cache).Internal_ValidateSessionFromPrincipalAsync(Principal(session.Token)));

        Assert.Equal((session.Id, session.Token, session.UserId), (result.SessionId, result.SessionToken, result.UserId));
        Assert.Equal((session.CreatedAt, session.ExpiresAt), (result.CreatedAt, result.ExpiresAt));
        Assert.Equal(new[] { NAME_ORGANIZATION_EDITOR, NAME_TEAM_CAPTAIN }, result.UserRoles.Order());
        Assert.Equal(result.UserRoles, result.User.Roles);
        Assert.Equal((user.Id, user.Email, user.Version), (result.User.Id, result.User.Email, result.User.Version));
        Assert.Equal(JsonSerializer.Serialize(result), storedJson);
        cache.Verify(c => c.GetValueAtKeyAsync(key), Times.Once);
        cache.Verify(c => c.SetValueAtKeyAsync(key, It.IsAny<string>(), It.IsAny<Expiration>()), Times.Once);
        cache.VerifyNoOtherCalls();
    }

    [Theory]
    [InlineData(null, 1, null)]
    [InlineData(LifecycleStates.STATE_INACTIVE, 1, LifecycleStates.STATE_INACTIVE)]
    [InlineData(LifecycleStates.STATE_CLOSED, 1, LifecycleStates.STATE_CLOSED)]
    [InlineData(LifecycleStates.STATE_ACTIVE, -1, LifecycleStates.STATE_INACTIVE)]
    [InlineData(LifecycleStates.STATE_ACTIVE, 0, LifecycleStates.STATE_INACTIVE)]
    public async Task ValidateSession_RejectsMissingInactiveOrExpiredDatabaseSessions(string? state,
        int minutesFromNow, string? persistedState)
    {
        await using var db = CreateDatabase();
        var cache = new Mock<ICacheService>(MockBehavior.Strict);
        var user = AddUser(db, "expired", verified: true);
        var session = state is null ? null : AddSession(db, user, DateTime.UtcNow.AddMinutes(minutesFromNow), state);
        await db.SaveChangesAsync();
        db.ChangeTracker.Clear();
        var token = session?.Token ?? Guid.NewGuid();
        cache.Setup(c => c.GetValueAtKeyAsync(CacheKey(token))).ReturnsAsync((string?)null);

        var error = await Assert.ThrowsAsync<KoalaException>(() =>
            Service(db, cache).Internal_ValidateSessionFromPrincipalAsync(Principal(token)));

        Assert.Equal(KoalaErrorCodes.Unauthenticated, error.ErrorCode);
        Assert.Equal(persistedState, await db.Sessions.Where(s => s.Token == token).Select(s => s.State).SingleOrDefaultAsync());
        cache.Verify(c => c.GetValueAtKeyAsync(CacheKey(token)), Times.Once);
        cache.VerifyNoOtherCalls();
    }

    [Theory]
    [InlineData(NAME_ORGANIZATION_ADMIN, true)]
    [InlineData(NAME_ORGANIZATION_EDITOR, true)]
    [InlineData(NAME_ORGANIZATION_REVIEWER, true)]
    [InlineData(NAME_TEAM_CAPTAIN, false)]
    [InlineData(NAME_TEAM_GUARDIAN, false)]
    [InlineData(null, false)]
    public async Task OrganizationUser_RequiresVerificationAndAnEligibleRole(string? role, bool eligible)
    {
        await using var db = CreateDatabase();
        var roles = role is null ? [] : new[] { role };
        var verified = AddUser(db, "verified", true, roles: roles);
        var unverified = AddUser(db, "pending", false, roles: roles);
        await db.SaveChangesAsync();
        var service = Service(db, new(MockBehavior.Strict));

        Assert.Equal(eligible, await service.Internal_IsOrganizationUser(verified.Id));
        Assert.False(await service.Internal_IsOrganizationUser(unverified.Id));
        Assert.False(await service.Internal_IsOrganizationUser(Guid.Empty));
    }

    [Fact]
    public async Task ReviewerLookup_ReturnsOnlyDistinctRequestedVerifiedReviewers()
    {
        await using var db = CreateDatabase();
        var reviewer = AddUser(db, "reviewer", true, roles: [NAME_ORGANIZATION_REVIEWER, NAME_ORGANIZATION_ADMIN]);
        var second = AddUser(db, "second", true, roles: [NAME_ORGANIZATION_REVIEWER]);
        var unverified = AddUser(db, "pending", false, roles: [NAME_ORGANIZATION_REVIEWER]);
        var editor = AddUser(db, "editor", true, roles: [NAME_ORGANIZATION_EDITOR]);
        AddUser(db, "other", true, roles: [NAME_ORGANIZATION_REVIEWER]);
        await db.SaveChangesAsync();
        var service = Service(db, new(MockBehavior.Strict));

        Assert.Equal(new[] { reviewer.Id, second.Id }.Order(),
            (await service.Internal_GetReviewerIdsAsync([reviewer.Id, unverified.Id, editor.Id, reviewer.Id, second.Id, Guid.Empty])).Order());
        Assert.Empty(await service.Internal_GetReviewerIdsAsync([unverified.Id, editor.Id]));
        Assert.Empty(await service.Internal_GetReviewerIdsAsync([]));
    }

    [Fact]
    public async Task TeamLookups_ProjectGuardianAndTierAndStayWithinTheRequestedEdition()
    {
        await using var db = CreateDatabase();
        var edition = Guid.NewGuid();
        var firstCaptain = AddUser(db, "first", true, edition);
        var secondCaptain = AddUser(db, "second", true, edition);
        var guardian = AddUser(db, "guardian", true, edition);
        var first = AddTeam(db, firstCaptain, edition, guardian, CompetitionTiers.TIER_2);
        var second = AddTeam(db, secondCaptain, edition);
        db.TeamMembers.AddRange(
            new TeamMember { Id = firstCaptain.Id, TeamId = first.Id, RodoState = TeamMemberRodoState.RODOSTATE_NONE },
            new TeamMember { Id = Guid.NewGuid(), TeamId = first.Id, RodoState = TeamMemberRodoState.RODOSTATE_NONE },
            new TeamMember { Id = secondCaptain.Id, TeamId = second.Id, RodoState = TeamMemberRodoState.RODOSTATE_NONE });
        var otherEdition = Guid.NewGuid();
        var other = AddTeam(db, AddUser(db, "other", true, otherEdition), otherEdition);
        await db.SaveChangesAsync();
        db.ChangeTracker.Clear();
        var service = Service(db, new(MockBehavior.Strict));

        var expected = new _TeamResponseDto(first.Id, edition, firstCaptain.Id, guardian.Id, CompetitionTiers.TIER_2, first.Name, first.SchoolId, MemberCount: 2);
        Assert.Equal(expected, await service.Internal_GetTeamInfo(first.Id));
        Assert.Null(await service.Internal_GetTeamInfo(Guid.Empty));
        Assert.Equal(expected, await service.Internal_GetTeamForCaptainAsync(firstCaptain.Id));
        Assert.Equal(second.Id, (await service.Internal_GetTeamForCaptainAsync(secondCaptain.Id))?.TeamId);
        Assert.Null(await service.Internal_GetTeamForCaptainAsync(guardian.Id));
        var teams = await service.Internal_GetTeamsForEditionAsync(edition);
        Assert.Equal(new[] { first.Id, second.Id }.Order(), teams.Select(team => team.TeamId).Order());
        Assert.Contains(expected, teams);
        var secondTeam = Assert.Single(teams, team => team.TeamId == second.Id);
        Assert.Null(secondTeam.GuardianId);
        Assert.Equal(1, secondTeam.MemberCount);
        Assert.Equal(other.Id, Assert.Single(await service.Internal_GetTeamsForEditionAsync(otherEdition)).TeamId);
        Assert.Empty(await service.Internal_GetTeamsForEditionAsync(Guid.Empty));
    }

    [Theory]
    [InlineData("missing")]
    [InlineData("present")]
    [InlineData("delete-failure")]
    [InlineData("read-failure")]
    public async Task EditionCleanup_RemovesOnlyTheClosedEditionAggregateEvenWhenDocumentCleanupFails(string document)
    {
        await using var db = CreateDatabase();
        var edition = Guid.NewGuid();
        var otherEdition = Guid.NewGuid();
        var captain = AddUser(db, "departing", true, edition, NAME_TEAM_CAPTAIN);
        var guardian = AddUser(db, "guardian", true, edition, NAME_TEAM_GUARDIAN);
        AddUser(db, "pending-captain", false, edition, NAME_TEAM_CAPTAIN);
        var pendingGuardian = AddUser(db, "pending-guardian", false, edition, NAME_TEAM_GUARDIAN);
        var remaining = AddUser(db, "remaining", true, otherEdition, NAME_TEAM_CAPTAIN);
        var organization = AddUser(db, "organization", true, null, NAME_ORGANIZATION_ADMIN);
        var pendingModerator = AddUser(db, "moderator", false, null, NAME_ORGANIZATION_RODO_MODERATOR);
        var team = AddTeam(db, captain, edition, guardian);
        var otherTeam = AddTeam(db, remaining, otherEdition);
        var departingRodo = AddTeamDependents(db, team, captain);
        var remainingRodo = AddTeamDependents(db, otherTeam, remaining);
        db.Links.Add(new Link
        {
            Id = Guid.NewGuid(), UserId = pendingGuardian.Id, Token = Guid.NewGuid(),
            Type = LinkTypes.TYPE_REGISTRATION, State = LifecycleStates.STATE_ACTIVE
        });
        await db.SaveChangesAsync();
        db.ChangeTracker.Clear();
        var files = new Mock<IRodoFileOperations>(MockBehavior.Strict);
        var path = Path.Combine("private-files", $"{departingRodo.Id}{departingRodo.Type}");
        if (document == "read-failure")
            files.Setup(f => f.Exists(path)).Throws(new IOException("Could not check the file"));
        else
            files.Setup(f => f.Exists(path)).Returns(document != "missing");
        if (document == "present")
            files.Setup(f => f.Delete(path));
        if (document == "delete-failure")
            files.Setup(f => f.Delete(path)).Throws(new IOException("Could not delete the file"));

        await Service(db, new(MockBehavior.Strict), files.Object).Internal_DeleteUserAndTeamDataAfterEditionCloses(edition);

        var preservedUserIds = new[] { remaining.Id, organization.Id, pendingModerator.Id }.Order();
        Assert.Equal(preservedUserIds, (await db.Users.Select(u => u.Id).ToListAsync()).Order());
        Assert.Equal(otherTeam.Id, (await db.Teams.SingleAsync()).Id);
        Assert.Equal(otherTeam.Id, (await db.TeamJoinCodes.SingleAsync()).TeamId);
        Assert.Equal(otherTeam.Id, (await db.TeamMembers.SingleAsync()).TeamId);
        Assert.Equal(remainingRodo.Id, (await db.Rodos.SingleAsync()).Id);
        Assert.Equal(remaining.Id, (await db.Links.SingleAsync()).UserId);
        Assert.Equal(remaining.Id, (await db.Sessions.SingleAsync()).UserId);
        Assert.Equal(preservedUserIds, (await db.UserRoles.Select(r => r.UserId).ToListAsync()).Order());
        files.Verify(f => f.Exists(path), Times.Once);
        files.Verify(f => f.Delete(path), document is "present" or "delete-failure" ? Times.Once() : Times.Never());
        files.VerifyNoOtherCalls();
    }

    private static AccountDbContext CreateDatabase()
    {
        var db = new AccountDbContext(new DbContextOptionsBuilder<AccountDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Database.EnsureCreated();
        return db;
    }

    private static AccountService Service(AccountDbContext db, Mock<ICacheService> cache, IRodoFileOperations? files = null) =>
        new(db, cache.Object, "private-files", files ?? Mock.Of<IRodoFileOperations>());

    private static ClaimsPrincipal Principal(Guid token) =>
        new(new ClaimsIdentity([new Claim("SessionToken", token.ToString())], "Test"));

    private static string CacheKey(Guid token) => $"koala:account:Session:{token}";

    private static User AddUser(AccountDbContext db, string name, bool verified, Guid? edition = null, params string[] roles)
    {
        var user = new User
        {
            Id = Guid.NewGuid(), EditionId = edition, Email = $"{name}@example.test",
            NameFirst = name, Verified = verified, Version = 3
        };
        foreach (var role in db.Roles.Where(r => roles.Contains(r.Name)))
            user.UserRoles.Add(new UserRole { RoleId = role.Id, UserId = user.Id });
        db.Users.Add(user);
        return user;
    }

    private static Session AddSession(AccountDbContext db, User user, DateTime expiresAt,
        string state = LifecycleStates.STATE_ACTIVE)
    {
        var session = new Session
        {
            Id = Guid.NewGuid(), Token = Guid.NewGuid(), UserId = user.Id, State = state,
            CreatedAt = expiresAt.AddHours(-1), ExpiresAt = expiresAt
        };
        db.Sessions.Add(session);
        return session;
    }

    private static Team AddTeam(AccountDbContext db, User captain, Guid edition, User? guardian = null,
        string tier = CompetitionTiers.TIER_1)
    {
        var team = new Team
        {
            Id = Guid.NewGuid(), Name = $"Team {captain.NameFirst}", EditionId = edition, SchoolId = Guid.NewGuid(),
            CaptainId = captain.Id, GuardianId = guardian?.Id, Tier = tier
        };
        db.Teams.Add(team);
        return team;
    }

    private static Rodo AddTeamDependents(AccountDbContext db, Team team, User captain)
    {
        var rodo = new Rodo { Id = Guid.NewGuid(), Type = RodoTypes.TYPE_PDF, Version = 1 };
        db.TeamMembers.Add(new TeamMember
        {
            Id = Guid.NewGuid(), TeamId = team.Id, Rodo = rodo, RodoState = TeamMemberRodoState.RODOSTATE_UNVERIFIED
        });
        db.TeamJoinCodes.Add(new TeamJoinCode { TeamId = team.Id, JoinCode = $"code-{team.Id}" });
        db.Links.Add(new Link
        {
            Id = Guid.NewGuid(), UserId = captain.Id, Token = Guid.NewGuid(),
            Type = LinkTypes.TYPE_PASSWORD_RESET, State = LifecycleStates.STATE_ACTIVE
        });
        AddSession(db, captain, DateTime.UtcNow.AddHours(1));
        return rodo;
    }
}
