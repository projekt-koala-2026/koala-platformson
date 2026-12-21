using koala.src.Modules.Account.Dtos;
using koala.src.Modules.Account.Services;
using koala.src.Shared;
using Xunit;
using static koala.src.Modules.Account.Tests.UnitTests.TestDataSeeder;
using static koala.src.Shared.RoleNames;

namespace koala.src.Modules.Account.Tests.UnitTests;

public partial class TeamServiceTests
{
    public static IEnumerable<object[]> TeamProfileNameChanges()
    {
        foreach (var captain in new[] { false, true })
        foreach (var changedByAdmin in new[] { false, true })
        foreach (var readBy in new[] { NAME_ORGANIZATION_ADMIN, NAME_ORGANIZATION_RODO_MODERATOR })
            yield return [captain, changedByAdmin, readBy];
    }

    [Theory]
    [MemberData(nameof(TeamProfileNameChanges))]
    public async Task TeamProfileNames_AfterSelfOrAdminEditAllTeamReadersSeeTheSameNames(bool changeCaptain,
        bool changedByAdmin, string readBy)
    {
        var (teams, db, _) = await SetupTestEnvironment();
        await using var testDb = db;
        var editor = Principal(ID_USER_1, NAME_ORGANIZATION_ADMIN);
        var manager = Principal(ID_USER_1, readBy);
        var captain = Principal(ID_USER_10, NAME_TEAM_CAPTAIN);
        var guardian = Principal(ID_USER_8, NAME_TEAM_GUARDIAN);
        var before = await teams.GetTeamAsync(manager, ID_TEAM_1);
        var profile = changeCaptain ? before.TeamCaptain : before.TeamGuardian!;
        var unchanged = changeCaptain ? before.TeamGuardian! : before.TeamCaptain;
        var actor = changedByAdmin ? editor : changeCaptain ? captain : guardian;

        var users = new UserService(db, null!, null!, null!, teams);
        var updated = await users.UpdateUserNamesAsync(actor, profile.Id, new("Nowe", "Dane", profile.Version));
        db.ChangeTracker.Clear();

        var query = new TeamQueryDto(MOCK_ID_EDITION_1, null, ID_USER_10, ID_USER_8, null);
        var details = await teams.GetTeamAsync(manager, ID_TEAM_1);
        var (list, _) = await teams.GetTeamsAsync(manager, new PageQueryDto(0, 1), query, new(null));
        var (personal, _) = await teams.GetMyTeamsAsync(changeCaptain ? guardian : captain, new(), query);
        foreach (var team in new[] { details, Assert.Single(list), Assert.Single(personal) })
        {
            var linked = changeCaptain ? team.TeamCaptain : team.TeamGuardian!;
            var other = changeCaptain ? team.TeamGuardian! : team.TeamCaptain;
            Assert.Equal((updated.Id, "Nowe", "Dane", profile.Version + 1), (linked.Id, linked.NameFirst, linked.NameLast, linked.Version));
            Assert.Equal((unchanged.Id, unchanged.NameFirst, unchanged.NameLast), (other.Id, other.NameFirst, other.NameLast));
            Assert.Equal(before.Name, team.Name);
            Assert.Equal(before.TeamMembers.Select(m => m.TeamMemberId).Order(), team.TeamMembers.Select(m => m.TeamMemberId).Order());
        }
    }
}
