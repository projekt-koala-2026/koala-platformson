using koala.src.Modules.Account.Dtos;
using koala.src.Modules.Account.Services;
using koala.src.Shared;
using Microsoft.EntityFrameworkCore;
using Moq;
using Xunit;
using static koala.src.Modules.Account.Tests.UnitTests.TestDataSeeder;
using static koala.src.Shared.RoleNames;

namespace koala.src.Modules.Account.Tests.UnitTests;

public partial class TeamServiceTests
{
    private static readonly string[] OrganizationTeamManagers =
        [NAME_ORGANIZATION_ADMIN, NAME_ORGANIZATION_RODO_MODERATOR];

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task TeamDetailsAndLists_ReadCurrentCaptainAndGuardianNamesAfterProfileEdit(bool editCaptain)
    {
        var (teams, db, _) = await SetupTestEnvironment();
        await using var testDb = db;
        var admin = Principal(ID_USER_1, NAME_ORGANIZATION_ADMIN);
        var captain = Principal(ID_USER_10, NAME_TEAM_CAPTAIN);
        var guardian = Principal(ID_USER_8, NAME_TEAM_GUARDIAN);
        var before = await teams.GetTeamAsync(admin, ID_TEAM_1);
        var changed = editCaptain ? before.TeamCaptain : before.TeamGuardian!;
        var users = new UserService(db, null!, null!, null!, teams);

        await users.UpdateUserNamesAsync(editCaptain ? captain : guardian, changed.Id, new("Nowe", "Nazwisko", changed.Version));
        db.ChangeTracker.Clear();

        var query = new TeamQueryDto(MOCK_ID_EDITION_1, null, ID_USER_10, null, null);
        var detail = await teams.GetTeamAsync(admin, ID_TEAM_1);
        var (captainTeams, _) = await teams.GetMyTeamsAsync(captain, new(), query);
        var (guardianTeams, _) = await teams.GetMyTeamsAsync(guardian, new(), query);
        var (adminTeams, _) = await teams.GetTeamsAsync(admin, new(), query, new(null));
        foreach (var team in new[] { detail, Assert.Single(captainTeams), Assert.Single(guardianTeams), Assert.Single(adminTeams) })
        {
            var updated = editCaptain ? team.TeamCaptain : team.TeamGuardian!;
            var unchanged = editCaptain ? team.TeamGuardian! : team.TeamCaptain;
            var otherBefore = editCaptain ? before.TeamGuardian! : before.TeamCaptain;
            Assert.Equal(changed.Id, updated.Id);
            Assert.Equal(("Nowe", "Nazwisko", changed.Version + 1), (updated.NameFirst, updated.NameLast, updated.Version));
            Assert.Equal((otherBefore.Id, otherBefore.NameFirst, otherBefore.NameLast), (unchanged.Id, unchanged.NameFirst, unchanged.NameLast));
        }
    }

    public enum ManagementAction { AddMember, UpdateMember, DeleteMember, RenameTeam, RemoveGuardian }
    public enum RegistrationWindow { Open, BeforeOpening, AfterClosing, NoActiveEdition }
    public enum TeamDetails { WithGuardian, WithoutGuardian, ExpiredJoinCode, NoJoinCode, ArchivedEdition, Missing }
    public enum SquadFilter { Captain, Guardian, Member, CaptainAsMember, MatchingFilters, ContradictoryFilters }

    public static IEnumerable<object[]> OrganizationManagementCases()
    {
        var permissions = new (string Role, bool AlsoCaptain, RegistrationWindow Window, string? Error)[]
        {
            (NAME_ORGANIZATION_ADMIN, false, RegistrationWindow.Open, null),
            (NAME_ORGANIZATION_ADMIN, false, RegistrationWindow.BeforeOpening, null),
            (NAME_ORGANIZATION_ADMIN, false, RegistrationWindow.AfterClosing, null),
            (NAME_ORGANIZATION_ADMIN, false, RegistrationWindow.NoActiveEdition, KoalaErrorCodes.ActiveEditionNotFound),
            (NAME_ORGANIZATION_RODO_MODERATOR, false, RegistrationWindow.Open, null),
            (NAME_ORGANIZATION_RODO_MODERATOR, false, RegistrationWindow.BeforeOpening, null),
            (NAME_ORGANIZATION_RODO_MODERATOR, false, RegistrationWindow.AfterClosing, null),
            (NAME_ORGANIZATION_RODO_MODERATOR, false, RegistrationWindow.NoActiveEdition, KoalaErrorCodes.ActiveEditionNotFound),
            (NAME_ORGANIZATION_ADMIN, true, RegistrationWindow.AfterClosing, null),
            (NAME_ORGANIZATION_RODO_MODERATOR, true, RegistrationWindow.BeforeOpening, null),
            (NAME_ORGANIZATION_EDITOR, false, RegistrationWindow.Open, KoalaErrorCodes.Forbidden),
            (NAME_ORGANIZATION_REVIEWER, false, RegistrationWindow.Open, KoalaErrorCodes.Forbidden)
        };
        foreach (var action in Enum.GetValues<ManagementAction>())
        foreach (var (role, alsoCaptain, window, error) in permissions)
            yield return [action, role, alsoCaptain, window, error!];
    }

    [Theory]
    [MemberData(nameof(OrganizationManagementCases))]
    public async Task ManageOtherTeam_RespectsOrganizationRoleAndRegistrationWindow(
        ManagementAction action, string role, bool alsoCaptain, RegistrationWindow window, string? expectedError)
    {
        var (service, db, core) = await SetupTestEnvironment();
        await using var testDb = db;
        var now = DateTime.UtcNow;
        core.Setup(module => module.Internal_GetTheActiveEditionAsync()).ReturnsAsync(window switch
        {
            RegistrationWindow.BeforeOpening => ActiveEdition(now.AddDays(1), now.AddDays(2)),
            RegistrationWindow.AfterClosing => ActiveEdition(now.AddDays(-2), now.AddDays(-1)),
            RegistrationWindow.NoActiveEdition => null,
            _ => ActiveEdition(now.AddDays(-1), now.AddDays(1))
        });

        var principal = alsoCaptain
            ? Principal(ID_USER_11, role, NAME_TEAM_CAPTAIN)
            : Principal(ID_USER_1, role);
        var memberRequest = new TeamMemberUpsertRequestDto("Marta", "Nowak", VERSION);
        var renameRequest = new TeamUpdateNameRequestDto("New squad name", VERSION);

        Task ChangeTeam() => action switch
        {
            ManagementAction.AddMember => service.AddTeamMemberAsync(principal, ID_TEAM_1, memberRequest),
            ManagementAction.UpdateMember => service.UpdateTeamMemberAsync(principal, ID_TEAM_1, ID_TEAM_MEMBER_1, memberRequest),
            ManagementAction.DeleteMember => service.DeleteTeamMemberAsync(principal, ID_TEAM_1, ID_TEAM_MEMBER_1),
            ManagementAction.RenameTeam => service.UpdateTeamNameAsync(principal, ID_TEAM_1, renameRequest),
            ManagementAction.RemoveGuardian => service.DeleteTeamGuardianAsync(principal, ID_TEAM_1),
            _ => throw new ArgumentOutOfRangeException(nameof(action))
        };

        if (expectedError is null)
            await ChangeTeam();
        else
            Assert.Equal(expectedError, (await Assert.ThrowsAsync<KoalaException>(ChangeTeam)).ErrorCode);

        var applied = expectedError is null;
        var renamed = applied && action == ManagementAction.RenameTeam;
        var removedGuardian = applied && action == ManagementAction.RemoveGuardian;
        var team = await db.Teams.AsNoTracking().SingleAsync(t => t.Id == ID_TEAM_1);
        Assert.Equal(renamed ? renameRequest.Name : NAME_TEAM_1, team.Name);
        Assert.Equal(!renamed, team.NameAccepted);
        Assert.Equal(removedGuardian ? (Guid?)null : ID_USER_8, team.GuardianId);
        Assert.Equal(renamed || removedGuardian ? VERSION + 1 : VERSION, team.Version);

        var members = await db.TeamMembers.AsNoTracking().Where(m => m.TeamId == team.Id).ToListAsync();
        Assert.Contains(members, m => m.Id == ID_USER_10);
        Assert.Contains(members, m => m.Id == ID_TEAM_MEMBER_2);
        if (applied && action == ManagementAction.AddMember)
        {
            Assert.Equal(4, members.Count);
            var added = Assert.Single(members, m => m.NameFirst == memberRequest.NameFirst);
            Assert.Equal(memberRequest.NameLast, added.NameLast);
            Assert.Equal(VERSION, added.Version);
        }
        else if (applied && action == ManagementAction.DeleteMember)
        {
            Assert.Equal(2, members.Count);
            Assert.DoesNotContain(members, m => m.Id == ID_TEAM_MEMBER_1);
        }
        else
        {
            Assert.Equal(3, members.Count);
        }

        if (!applied || action != ManagementAction.DeleteMember)
        {
            var member = Assert.Single(members, m => m.Id == ID_TEAM_MEMBER_1);
            var updated = applied && action == ManagementAction.UpdateMember;
            Assert.Equal(updated ? memberRequest.NameFirst : NAME_FIRST_MEMBER_1, member.NameFirst);
            Assert.Equal(updated ? memberRequest.NameLast : NAME_LAST_MEMBER_1, member.NameLast);
            Assert.Equal(updated ? VERSION + 1 : VERSION, member.Version);
        }
    }

    public static IEnumerable<object[]> OrganizationTeamDetailsCases() =>
        from role in OrganizationTeamManagers
        from details in Enum.GetValues<TeamDetails>()
        select new object[] { role, details };

    [Theory]
    [MemberData(nameof(OrganizationTeamDetailsCases))]
    public async Task GetTeam_OrganizationManagerSeesDetailsOfTeamsTheyDoNotBelongTo(string role, TeamDetails details)
    {
        var (service, db, _) = await SetupTestEnvironment();
        await using var testDb = db;
        var principal = Principal(ID_USER_1, role);
        var teamId = details is TeamDetails.WithoutGuardian or TeamDetails.ArchivedEdition ? ID_TEAM_2 : ID_TEAM_1;
        var editionId = MOCK_ID_EDITION_1;

        switch (details)
        {
            case TeamDetails.Missing:
                var error = await Assert.ThrowsAsync<KoalaException>(() => service.GetTeamAsync(principal, Guid.NewGuid()));
                Assert.Equal(KoalaErrorCodes.TeamNotFound, error.ErrorCode);
                return;
            case TeamDetails.ExpiredJoinCode:
                (await db.TeamJoinCodes.SingleAsync(c => c.TeamId == teamId)).ExpiresAt = DateTime.UtcNow.AddDays(-1);
                break;
            case TeamDetails.NoJoinCode:
                db.TeamJoinCodes.Remove(await db.TeamJoinCodes.SingleAsync(c => c.TeamId == teamId));
                break;
            case TeamDetails.WithGuardian:
                (await db.TeamJoinCodes.SingleAsync(c => c.TeamId == teamId)).ExpiresAt = DateTime.UtcNow.AddDays(1);
                break;
            case TeamDetails.ArchivedEdition:
                editionId = Guid.NewGuid();
                (await db.Teams.SingleAsync(t => t.Id == teamId)).EditionId = editionId;
                break;
        }
        await db.SaveChangesAsync();

        var team = await service.GetTeamAsync(principal, teamId);
        Assert.Equal(teamId, team.Id);
        Assert.Equal(editionId, team.EditionId);
        Assert.Equal(teamId == ID_TEAM_1 ? ID_USER_10 : ID_USER_11, team.TeamCaptain.Id);
        Assert.Equal(teamId == ID_TEAM_1 ? ID_USER_8 : (Guid?)null, team.TeamGuardian?.Id);
        Assert.DoesNotContain(team.TeamMembers, member => member.TeamMemberId == team.TeamCaptain.Id);
        Assert.Equal(teamId == ID_TEAM_1 ? 2 : 1, team.TeamMembers.Count);
        Assert.Equal(details == TeamDetails.WithGuardian ? CODE_TEAM_JOIN_CODE_1 : null, team.JoinCode?.JoinCode);
    }

    public static IEnumerable<object[]> SquadFilterCases() =>
        from role in OrganizationTeamManagers
        from filter in Enum.GetValues<SquadFilter>()
        select new object[] { role, filter };

    [Theory]
    [MemberData(nameof(SquadFilterCases))]
    public async Task GetTeams_OrganizationManagersCanFilterBySquadRelationships(string role, SquadFilter filter)
    {
        var (service, db, _) = await SetupTestEnvironment();
        await using var testDb = db;
        var teamQuery = new TeamQueryDto(null, null, null, null, null);
        var memberQuery = new TeamMemberQueryDto(null);
        Guid? expectedId = ID_TEAM_1;
        switch (filter)
        {
            case SquadFilter.Captain:
                teamQuery = teamQuery with { CaptainId = ID_USER_11 };
                expectedId = ID_TEAM_2;
                break;
            case SquadFilter.Guardian:
                teamQuery = teamQuery with { GuardianId = ID_USER_8 };
                break;
            case SquadFilter.Member:
                memberQuery = new TeamMemberQueryDto(ID_TEAM_MEMBER_1);
                break;
            case SquadFilter.CaptainAsMember:
                memberQuery = new TeamMemberQueryDto(ID_USER_10);
                expectedId = null;
                break;
            case SquadFilter.MatchingFilters:
                teamQuery = new TeamQueryDto(MOCK_ID_EDITION_1, MOCK_ID_SCHOOL_1, ID_USER_10, ID_USER_8, NAME_TEAM_1);
                memberQuery = new TeamMemberQueryDto(ID_TEAM_MEMBER_2);
                break;
            case SquadFilter.ContradictoryFilters:
                teamQuery = teamQuery with { GuardianId = ID_USER_8 };
                memberQuery = new TeamMemberQueryDto(ID_TEAM_MEMBER_3);
                expectedId = null;
                break;
        }

        var (teams, page) = await service.GetTeamsAsync(Principal(ID_USER_1, role), new PageQueryDto(0, 1), teamQuery, memberQuery);
        if (expectedId.HasValue)
        {
            Assert.Equal(1, page.TotalNumber);
            Assert.Equal(expectedId.Value, Assert.Single(teams).Id);
        }
        else
        {
            Assert.Equal(0, page.TotalNumber);
            Assert.Empty(teams);
        }
    }

    [Theory]
    [InlineData(NAME_ORGANIZATION_ADMIN)]
    [InlineData(NAME_ORGANIZATION_RODO_MODERATOR)]
    public async Task UpdateTeamMember_ReturnsTheSquadWithoutItsCaptain(string role)
    {
        var (service, db, _) = await SetupTestEnvironment();
        await using var testDb = db;

        var members = await service.UpdateTeamMemberAsync(Principal(ID_USER_1, role), ID_TEAM_1, ID_TEAM_MEMBER_1,
            new TeamMemberUpsertRequestDto("Updated", "Member", VERSION));

        Assert.Equal(new[] { ID_TEAM_MEMBER_1, ID_TEAM_MEMBER_2 }.Order(),
            members.Select(member => member.TeamMemberId).Order());
        Assert.Equal("Updated", Assert.Single(members, member => member.TeamMemberId == ID_TEAM_MEMBER_1).NameFist);
    }

    public static IEnumerable<object[]> ProtectedSquadMemberCases() =>
        from role in OrganizationTeamManagers
        from memberId in new[] { ID_USER_10, ID_USER_11, ID_TEAM_MEMBER_3 }
        select new object[] { role, memberId };

    [Theory]
    [MemberData(nameof(ProtectedSquadMemberCases))]
    public async Task ManageTeam_ProtectsCaptainAndMembersOfOtherTeams(string role, Guid memberId)
    {
        var (service, db, _) = await SetupTestEnvironment();
        await using var testDb = db;
        var principal = Principal(ID_USER_1, role);
        var member = await db.TeamMembers.AsNoTracking().SingleAsync(m => m.Id == memberId);

        var updateError = await Assert.ThrowsAsync<KoalaException>(() =>
            service.UpdateTeamMemberAsync(principal, ID_TEAM_1, memberId, new TeamMemberUpsertRequestDto("New", "Name", VERSION)));
        var deleteError = await Assert.ThrowsAsync<KoalaException>(() => service.DeleteTeamMemberAsync(principal, ID_TEAM_1, memberId));

        Assert.Equal(KoalaErrorCodes.TeamMemberNotFound, updateError.ErrorCode);
        Assert.Equal(KoalaErrorCodes.TeamMemberNotFound, deleteError.ErrorCode);
        var saved = await db.TeamMembers.AsNoTracking().SingleAsync(m => m.Id == memberId);
        Assert.Equal(member.TeamId, saved.TeamId);
        Assert.Equal(member.NameFirst, saved.NameFirst);
        Assert.Equal(member.Version, saved.Version);
    }
}
