using koala.src.Modules.Core.Services;
using koala.src.Shared;
using koala.src.Shared.Account;
using Moq;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class TaskServiceTests
{
    public enum AdminTaskFilter { All, SharedTask, PrimaryTask, SecondaryTask, OtherSeries, UnknownTask }

    public static IEnumerable<object[]> AdminTeamTaskFilters()
    {
        foreach (var tier in new[] { CompetitionTiers.TIER_1, CompetitionTiers.TIER_2 })
        foreach (var closed in new[] { false, true })
        foreach (var filter in Enum.GetValues<AdminTaskFilter>())
            yield return [tier, closed, filter];
    }

    [Theory]
    [MemberData(nameof(AdminTeamTaskFilters))]
    public async Task AdminTeamSubmissions_ListScopesTaskPartsAndAnswersToTheSelectedTeamAndSeries(string tier,
        bool closed, AdminTaskFilter filter)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var series = AddSubedition(db, DateTime.UtcNow.AddHours(-1));
        if (closed) series.State = LifecycleStates.STATE_CLOSED;
        var otherSeries = CoreTestDatabase.Series(series.Edition, LifecycleStates.STATE_CLOSED);
        var team = CompetitionTeam(series, tier);
        var otherTeam = CompetitionTeam(series, tier);
        var shared = CoreTestDatabase.Task(series, name: "Shared");
        var primary = CoreTestDatabase.Task(series, true, false, "Primary only");
        var secondary = CoreTestDatabase.Task(series, false, true, "Secondary only");
        var retired = CoreTestDatabase.Task(series, false, false, "Retired");
        var foreign = CoreTestDatabase.Task(otherSeries, name: "Other series");
        var ownPart = CoreTestDatabase.Part(shared, "Own answer");
        var otherPart = CoreTestDatabase.Part(shared, "Unanswered for the selected team");
        var primaryPart = CoreTestDatabase.Part(primary);
        var secondaryPart = CoreTestDatabase.Part(secondary);
        var retiredPart = CoreTestDatabase.Part(retired);
        var blankRetiredPart = CoreTestDatabase.Part(retired, "Unanswered retired part");
        var foreignPart = CoreTestDatabase.Part(foreign);

        db.TaskParts.AddRange(ownPart, otherPart, primaryPart, secondaryPart, retiredPart, blankRetiredPart, foreignPart);
        AddReviewAnswer(db, ownPart, team.TeamId, true, true, "own submission");
        AddReviewAnswer(db, retiredPart, team.TeamId, false, true, "historical submission");
        AddReviewAnswer(db, otherPart, otherTeam.TeamId, true, true, "other team's submission");
        AddReviewAnswer(db, foreignPart, team.TeamId, true, true, "another series submission");
        await db.SaveChangesAsync();

        var taskFilter = filter switch
        {
            AdminTaskFilter.SharedTask => shared.Id,
            AdminTaskFilter.PrimaryTask => primary.Id,
            AdminTaskFilter.SecondaryTask => secondary.Id,
            AdminTaskFilter.OtherSeries => foreign.Id,
            AdminTaskFilter.UnknownTask => Guid.NewGuid(),
            _ => (Guid?)null
        };
        var service = new TaskService(db, SubmissionAccounts(team).Object);

        var (rows, pagination) = await service.GetAdminTeamSubmissionsAsync(CoreTestDatabase.Admin(), series.Id, team.TeamId, new(), taskFilter);

        var expected = new[] { ownPart, otherPart, primaryPart, secondaryPart, retiredPart }
            .Where(p => p.Id != secondaryPart.Id || tier == CompetitionTiers.TIER_2)
            .Where(p => p.Id != primaryPart.Id || tier == CompetitionTiers.TIER_1)
            .Where(p => taskFilter == null || p.TaskItemId == taskFilter)
            .ToList();
        // Compare by identity so this test stays independent of database GUID ordering.
        Assert.Equal(expected.Select(p => p.Id).Order(), rows.Select(row => row.TaskPartId).Order());
        Assert.Equal(expected.Count, pagination.TotalNumber);
        Assert.All(rows, row =>
        {
            var part = Assert.Single(expected, p => p.Id == row.TaskPartId);
            Assert.Equal((team.TeamId, series.Id, part.TaskItemId), (row.TeamId, row.Etap1SeriesId, row.TaskItemId));
            Assert.Equal((part.TaskItem.Name, part.Name, part.Description), (row.TaskName, row.TaskPartName, row.TaskPartDescription));
            if (part.Id == ownPart.Id)
            {
                Assert.Equal("own submission", row.Submission);
                Assert.Equal(TaskSubmissionStates.STATE_PASS, row.State);
            }
            else if (part.Id == retiredPart.Id)
            {
                Assert.Equal("historical submission", row.Submission);
                Assert.Equal(TaskSubmissionStates.STATE_CONFLICT, row.State);
            }
            else
            {
                Assert.Equal(TaskSubmissionStates.STATE_UNANSWERED, row.State);
                Assert.Null(row.Submission);
                Assert.Null(row.Version);
                Assert.Null(row.Reviewer1Id);
                Assert.Null(row.UpdatedAt);
            }
        });
    }

    public static IEnumerable<object[]> AdminTeamSubmissionPages()
    {
        foreach (var closed in new[] { false, true })
        foreach (var (page, size) in new[] { (0, 2), (1, 2), (2, 2), (3, 2), (0, 4), (1, 4) })
            yield return [closed, page, size];
    }

    [Theory]
    [MemberData(nameof(AdminTeamSubmissionPages))]
    public async Task AdminTeamSubmissions_PaginatesInStableTaskAndPartOrder(bool closed, int pageNumber, int pageSize)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var series = AddSubedition(db, DateTime.UtcNow.AddHours(-1));
        if (closed) series.State = LifecycleStates.STATE_CLOSED;
        var team = CompetitionTeam(series);
        var firstTask = CoreTestDatabase.Task(series, name: "First task");
        firstTask.Id = Guid.Parse("00000000-0000-0000-0000-000000000001");
        var secondTask = CoreTestDatabase.Task(series, name: "Second task");
        secondTask.Id = Guid.Parse("00000000-0000-0000-0000-000000000002");
        var parts = Enumerable.Range(1, 5).Select(index =>
        {
            var part = CoreTestDatabase.Part(index % 2 == 0 ? secondTask : firstTask, $"Part {index}");
            part.Id = Guid.Parse($"00000000-0000-0000-0000-{index:D12}");
            return part;
        }).ToArray();
        db.TaskParts.AddRange(parts.Reverse());
        AddReviewAnswer(db, parts[3], team.TeamId, false, false);
        AddReviewAnswer(db, parts[4], team.TeamId, true, true);
        await db.SaveChangesAsync();
        var service = new TaskService(db, SubmissionAccounts(team).Object);

        var (rows, pagination) = await service.GetAdminTeamSubmissionsAsync(CoreTestDatabase.Admin(), series.Id, team.TeamId,
            new(pageNumber, pageSize), null);

        var expected = new[] { parts[0], parts[2], parts[4], parts[1], parts[3] };
        Assert.Equal(expected.Skip(pageNumber * pageSize).Take(pageSize).Select(p => p.Id), rows.Select(row => row.TaskPartId));
        Assert.Equal(new ApiPagination(pageNumber, pageSize, 5), pagination);
    }

    public static IEnumerable<object?[]> AdminTeamReviewUnauthorizedCases()
    {
        foreach (var role in new string?[] { null, RoleNames.NAME_TEAM_CAPTAIN, RoleNames.NAME_TEAM_GUARDIAN,
                     RoleNames.NAME_ORGANIZATION_REVIEWER, RoleNames.NAME_ORGANIZATION_EDITOR, RoleNames.NAME_ORGANIZATION_RODO_MODERATOR })
        foreach (var write in new[] { false, true })
            yield return [role, write];
    }

    [Theory]
    [MemberData(nameof(AdminTeamReviewUnauthorizedCases))]
    public async Task AdminTeamSubmissions_RejectOtherRolesBeforeLookingUpTheTeam(string? role, bool write)
    {
        await using var db = CoreTestDatabase.Create();
        var account = new Mock<IAccountModule>(MockBehavior.Strict);
        var service = new TaskService(db, account.Object);
        var caller = role == null ? null : Caller(role, Guid.NewGuid());

        var error = await Assert.ThrowsAsync<KoalaException>(() => write
            ? service.UpdateAdminSubmissionReviewAsync(caller, Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), new(true, 1))
            : service.GetAdminTeamSubmissionsAsync(caller, Guid.NewGuid(), Guid.NewGuid(), new(), null));

        Assert.Equal(role == null ? KoalaErrorCodes.Unauthenticated : KoalaErrorCodes.Forbidden, error.ErrorCode);
        account.VerifyNoOtherCalls();
    }

    [Theory]
    [InlineData("missing team", KoalaErrorCodes.TeamNotFound)]
    [InlineData("different edition", KoalaErrorCodes.TeamNotFound)]
    [InlineData("missing series", KoalaErrorCodes.Etap1SeriesNotFound)]
    [InlineData("closed edition", KoalaErrorCodes.EditionNotFound)]
    public async Task AdminTeamSubmissions_RejectsMissingOrArchivedScope(string scenario, string expected)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var (edition, series, _) = await AddActiveTaskAsync(db);
        if (scenario == "closed edition") edition.State = LifecycleStates.STATE_CLOSED;
        var team = CompetitionTeam(series);
        if (scenario == "different edition") team = team with { EditionId = Guid.NewGuid() };
        var accounts = SubmissionAccounts(team);
        if (scenario == "missing team")
            accounts.Setup(a => a.Internal_GetTeamInfo(team.TeamId)).ReturnsAsync((_TeamResponseDto?)null);
        await db.SaveChangesAsync();
        var service = new TaskService(db, accounts.Object);
        var seriesId = scenario == "missing series" ? Guid.NewGuid() : series.Id;

        var error = await Assert.ThrowsAsync<KoalaException>(() =>
            service.GetAdminTeamSubmissionsAsync(CoreTestDatabase.Admin(), seriesId, team.TeamId, new(), null));

        Assert.Equal(expected, error.ErrorCode);
    }
}
