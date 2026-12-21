using koala.src.Modules.Account.Dtos;
using koala.src.Modules.Account.Services;
using koala.src.Shared;
using Xunit;
using static koala.src.Modules.Account.Tests.UnitTests.TestDataSeeder;
using static koala.src.Shared.RoleNames;

namespace koala.src.Modules.Account.Tests.UnitTests;

public partial class TeamServiceTests
{
    public enum AppealProfileEditor { Owner, Administrator, RodoModerator, OtherCaptain }
    public enum AppealProfileReader { TeamDetails, ModeratorList, OwnTeamList, PartnerTeamList }

    public static IEnumerable<object[]> AppealProfileProjectionCases()
    {
        foreach (var captain in new[] { false, true })
        foreach (var editor in Enum.GetValues<AppealProfileEditor>())
        foreach (var reader in Enum.GetValues<AppealProfileReader>())
            yield return [captain, editor, reader];
    }

    [Theory]
    [MemberData(nameof(AppealProfileProjectionCases))]
    public async Task AppealTeamNames_UseStoredAccountNamesAcrossEveryTeamRead(bool captain, AppealProfileEditor editor,
        AppealProfileReader reader)
    {
        var (teams, db, _) = await SetupTestEnvironment();
        await using var testDb = db;
        var admin = Principal(ID_USER_1, NAME_ORGANIZATION_ADMIN);
        var moderator = Principal(ID_USER_1, NAME_ORGANIZATION_RODO_MODERATOR);
        var captainPrincipal = Principal(ID_USER_10, NAME_TEAM_CAPTAIN);
        var guardianPrincipal = Principal(ID_USER_8, NAME_TEAM_GUARDIAN);
        var owner = captain ? captainPrincipal : guardianPrincipal;
        var partner = captain ? guardianPrincipal : captainPrincipal;
        var before = await teams.GetTeamAsync(admin, ID_TEAM_1);
        var changed = captain ? before.TeamCaptain : before.TeamGuardian!;
        var unchanged = captain ? before.TeamGuardian! : before.TeamCaptain;
        var actor = editor switch
        {
            AppealProfileEditor.Owner => owner,
            AppealProfileEditor.Administrator => admin,
            AppealProfileEditor.RodoModerator => moderator,
            _ => Principal(ID_USER_11, NAME_TEAM_CAPTAIN)
        };
        bool acceptsEdit = editor is AppealProfileEditor.Owner or AppealProfileEditor.Administrator;
        const string firstName = "Żaneta Maria";
        const string lastName = "Nowak-Żółć";
        var users = new UserService(db, null!, null!, null!, teams);
        var request = new UserChangeNamesDto(firstName, lastName, changed.Version);

        if (acceptsEdit)
        {
            await users.UpdateUserNamesAsync(actor, changed.Id, request);
        }
        else
        {
            var error = await Assert.ThrowsAsync<KoalaException>(() => users.UpdateUserNamesAsync(actor, changed.Id, request));
            Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
        }
        db.ChangeTracker.Clear();

        var query = new TeamQueryDto(MOCK_ID_EDITION_1, null, ID_USER_10, ID_USER_8, null);
        var team = reader switch
        {
            AppealProfileReader.TeamDetails => await teams.GetTeamAsync(admin, ID_TEAM_1),
            AppealProfileReader.ModeratorList => Assert.Single((await teams.GetTeamsAsync(moderator, new(), query, new(null))).Item1),
            AppealProfileReader.OwnTeamList => Assert.Single((await teams.GetMyTeamsAsync(owner, new(), query)).Item1),
            _ => Assert.Single((await teams.GetMyTeamsAsync(partner, new(), query)).Item1)
        };
        var chosen = captain ? team.TeamCaptain : team.TeamGuardian!;
        var other = captain ? team.TeamGuardian! : team.TeamCaptain;
        Assert.Equal(changed.Id, chosen.Id);
        Assert.Equal(acceptsEdit ? (firstName, lastName, changed.Version + 1) : (changed.NameFirst, changed.NameLast, changed.Version),
            (chosen.NameFirst, chosen.NameLast, chosen.Version));
        Assert.Equal((unchanged.Id, unchanged.NameFirst, unchanged.NameLast, unchanged.Version),
            (other.Id, other.NameFirst, other.NameLast, other.Version));
        Assert.Equal((before.Name, before.Version), (team.Name, team.Version));
    }
}
