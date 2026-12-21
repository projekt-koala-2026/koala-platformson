using koala.src.Modules.Core.Dtos;
using koala.src.Modules.Core.Services;
using koala.src.Shared;
using Microsoft.EntityFrameworkCore;
using Moq;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class TaskServiceTests
{
    public static IEnumerable<object[]> CaptainTaskFlagCases()
    {
        foreach (var closed in new[] { false, true })
        {
            yield return [CompetitionTiers.TIER_1, closed, true, false, true];
            yield return [CompetitionTiers.TIER_1, closed, false, true, false];
            yield return [CompetitionTiers.TIER_1, closed, true, true, true];
            yield return [CompetitionTiers.TIER_1, closed, false, false, false];
            yield return [CompetitionTiers.TIER_2, closed, true, false, false];
            yield return [CompetitionTiers.TIER_2, closed, false, true, true];
            yield return [CompetitionTiers.TIER_2, closed, true, true, true];
            yield return [CompetitionTiers.TIER_2, closed, false, false, false];
        }
    }

    [Theory]
    [MemberData(nameof(CaptainTaskFlagCases))]
    public async Task CaptainTaskAccess_AgreesAcrossCatalogSavedAnswersAndWrites(string tier, bool closed,
        bool primaryFlag, bool secondaryFlag, bool eligible)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_ACTIVE);
        var series = CoreTestDatabase.Series(edition, closed ? LifecycleStates.STATE_CLOSED : LifecycleStates.STATE_ACTIVE, expired: closed);
        var otherSeries = CoreTestDatabase.Series(edition, name: "Another active series");
        var task = CoreTestDatabase.Task(series, primaryFlag, secondaryFlag, name: "Checked task");
        var target = CoreTestDatabase.Part(task);
        var baseline = CoreTestDatabase.Part(CoreTestDatabase.Task(series, name: "Shared task"));
        var otherTask = CoreTestDatabase.Task(otherSeries, name: "Open task from another series");
        db.TaskItems.Add(otherTask);
        db.TaskParts.AddRange(target, baseline);
        db.TaskAnswers.Add(new() { Id = Guid.NewGuid(), TaskPartId = target.Id, Answer = "key" });
        var team = CompetitionTeam(series, tier);
        var stored = AddReviewAnswer(db, target, team.TeamId, true, true, "stored answer");
        AddReviewAnswer(db, baseline, team.TeamId, false, false, "baseline answer");
        AddReviewAnswer(db, target, Guid.NewGuid(), true, true, "another team's answer");
        await db.SaveChangesAsync();
        var account = SubmissionAccounts(team);
        account.Setup(a => a.Internal_GetTeamForCaptainAsync(team.CaptainId)).ReturnsAsync(team);
        var service = new TaskService(db, account.Object);
        var captain = Captain(team.CaptainId);

        var (catalog, catalogPage) = await service.GetActiveTaskItemsAsync(captain, new());
        Assert.Contains(catalog, item => item.Id == otherTask.Id);
        Assert.Equal(!closed, catalog.Any(item => item.Id == baseline.TaskItemId));
        Assert.Equal(!closed && eligible, catalog.Any(item => item.Id == task.Id));
        Assert.Equal(closed ? 1 : eligible ? 3 : 2, catalogPage.TotalNumber);
        Assert.All(catalog.SelectMany(item => item.TaskPartDtos!), part => Assert.Null(part.TaskAnswerDtos));

        var (answers, answersPage) = await service.GetTaskSubmissionsTeamAsync(captain, series.Id, team.TeamId, new());
        Assert.Equal(eligible ? 2 : 1, answersPage.TotalNumber);
        Assert.Equal(eligible, answers.Any(answer => answer.TaskPartId == target.Id));
        Assert.All(answers, answer => Assert.Equal(team.TeamId, answer.TeamId));
        if (eligible)
        {
            var answer = await service.GetTaskSubmissionTeamAsync(captain, series.Id, target.Id, team.TeamId);
            Assert.Equal("stored answer", answer.Submission);
            Assert.Equal(closed ? TaskSubmissionStates.STATE_PASS : TaskSubmissionStates.STATE_SUBMITTED, answer.State);
            Assert.Equal(closed ? null : stored.Version, answer.Version);
            AssertHiddenReviews(answer);
        }
        else
        {
            var error = await Assert.ThrowsAsync<KoalaException>(() => service.GetTaskSubmissionTeamAsync(captain, series.Id, target.Id, team.TeamId));
            Assert.Equal(KoalaErrorCodes.TaskSubmissionNotFound, error.ErrorCode);
        }

        var write = new UpsertTaskSubmissionDto("replacement", stored.Version);
        if (!closed && eligible)
        {
            var result = await service.UpdateTaskSubmissionTeamAsync(captain, series.Id, target.Id, team.TeamId, write);
            Assert.Equal(write.Version + 1, result.Version);
            Assert.Equal("replacement", result.Submission);
        }
        else
        {
            var error = await Assert.ThrowsAsync<KoalaException>(() => service.UpdateTaskSubmissionTeamAsync(captain, series.Id, target.Id, team.TeamId, write));
            Assert.Equal(closed ? KoalaErrorCodes.Conflict : KoalaErrorCodes.Forbidden, error.ErrorCode);
            var saved = await db.TaskSubmissions.AsNoTracking().SingleAsync(answer => answer.TaskPartId == target.Id && answer.TeamId == team.TeamId);
            Assert.Equal(("stored answer", write.Version), (saved.Submission, saved.Version));
        }
    }

    public enum CaptainSeriesVisibility { ExpiredWindow, FutureWindow, InactiveSeries, ClosedEdition }

    public static IEnumerable<object[]> CaptainSeriesVisibilityCases()
    {
        foreach (var tier in new[] { CompetitionTiers.TIER_1, CompetitionTiers.TIER_2 })
        foreach (var visibility in Enum.GetValues<CaptainSeriesVisibility>())
            yield return [tier, visibility];
    }

    [Theory]
    [MemberData(nameof(CaptainSeriesVisibilityCases))]
    public async Task CaptainTaskAccess_DistinguishesAnExpiredAnswerWindowFromAnUnavailableSeries(string tier, CaptainSeriesVisibility visibility)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition(state: visibility == CaptainSeriesVisibility.ClosedEdition
            ? LifecycleStates.STATE_CLOSED : LifecycleStates.STATE_ACTIVE);
        var series = CoreTestDatabase.Series(edition,
            visibility == CaptainSeriesVisibility.InactiveSeries ? LifecycleStates.STATE_INACTIVE : LifecycleStates.STATE_ACTIVE,
            expired: visibility == CaptainSeriesVisibility.ExpiredWindow);
        if (visibility == CaptainSeriesVisibility.FutureWindow)
            series.AnswerOpen = DateTime.UtcNow.AddHours(1);

        var otherEdition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_ACTIVE, name: "Unrelated edition");
        var otherSeries = CoreTestDatabase.Series(otherEdition);
        var target = CoreTestDatabase.Part(CoreTestDatabase.Task(series, primary: tier == CompetitionTiers.TIER_1,
            secondary: tier == CompetitionTiers.TIER_2));
        db.TaskParts.Add(target);
        db.TaskItems.Add(CoreTestDatabase.Task(otherSeries));
        var team = CompetitionTeam(series, tier);
        AddReviewAnswer(db, target, team.TeamId, true, true);
        await db.SaveChangesAsync();
        var account = SubmissionAccounts(team);
        account.Setup(a => a.Internal_GetTeamForCaptainAsync(team.CaptainId)).ReturnsAsync(team);
        var service = new TaskService(db, account.Object);
        var captain = Captain(team.CaptainId);

        var (catalog, pagination) = await service.GetActiveTaskItemsAsync(captain, new(0, 1));
        Assert.Empty(catalog);
        Assert.Equal(new ApiPagination(0, 1, 0), pagination);
        if (visibility == CaptainSeriesVisibility.ExpiredWindow)
        {
            var (rows, page) = await service.GetTaskSubmissionsTeamAsync(captain, series.Id, team.TeamId, new(0, 1));
            var answer = Assert.Single(rows);
            Assert.Equal(target.Id, answer.TaskPartId);
            Assert.Equal(TaskSubmissionStates.STATE_SUBMITTED, answer.State);
            Assert.Null(answer.Version);
            Assert.Null(answer.UpdatedAt);
            AssertHiddenReviews(answer);
            Assert.Equal(new ApiPagination(0, 1, 1), page);
        }
        else
        {
            var error = await Assert.ThrowsAsync<KoalaException>(() => service.GetTaskSubmissionsTeamAsync(captain, series.Id, team.TeamId, new()));
            Assert.Equal(KoalaErrorCodes.TaskSubmissionNotFound, error.ErrorCode);
        }
    }
}
