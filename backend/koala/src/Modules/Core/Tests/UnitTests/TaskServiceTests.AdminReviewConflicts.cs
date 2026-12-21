using System.Text.Json;
using koala.src.Modules.Core.Dtos;
using koala.src.Modules.Core.Services;
using koala.src.Shared;
using koala.src.Shared.Account;
using Microsoft.EntityFrameworkCore;
using Moq;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class TaskServiceTests
{
    [Fact]
    public async Task AdminReviewConflicts_ListIncludesEveryReviewerAndFiltersBeforePagination()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var (_, series, part) = await AddActiveTaskAsync(db);
        var (_, otherSeries, otherPart) = await AddActiveTaskAsync(db);
        var first = AddSubmission(part, "first conflict", Guid.Parse("00000000-0000-0000-0000-000000000001"));
        var second = AddSubmission(part, "second conflict", Guid.Parse("00000000-0000-0000-0000-000000000002"));
        var foreign = AddSubmission(otherPart, "third conflict", Guid.NewGuid());
        var agreed = AddSubmission(part, "matching reviews", Guid.NewGuid());
        var unscored = AddSubmission(part, "missing second review", Guid.NewGuid());
        foreach (var submission in new[] { first, second, foreign, agreed, unscored })
        {
            submission.Reviewer1Id = Guid.NewGuid();
            submission.Reviewer2Id = Guid.NewGuid();
            submission.Review1Score = true;
            submission.Review2Score = false;
        }
        agreed.Review2Score = true;
        unscored.Review2Score = null;
        db.TaskSubmissions.AddRange(second, first, foreign, agreed, unscored);
        await db.SaveChangesAsync();
        var service = new TaskService(db, null!);
        var admin = CoreTestDatabase.Admin();

        var (all, total) = await service.GetAdminReviewConflictsAsync(admin, new(), null);
        var (firstPage, firstPagination) = await service.GetAdminReviewConflictsAsync(admin, new(0, 1), series.Id);
        var (secondPage, secondPagination) = await service.GetAdminReviewConflictsAsync(admin, new(1, 1), series.Id);

        Assert.Equal(3, total.TotalNumber);
        Assert.Contains(all, row => row.Etap1SeriesId == otherSeries.Id && row.TeamId == foreign.TeamId);
        var result = Assert.Single(firstPage);
        Assert.Equal(first.TeamId, result.TeamId);
        Assert.Equal((series.Id, part.TaskItemId, part.Id), (result.Etap1SeriesId, result.TaskItemId, result.TaskPartId));
        Assert.Equal(first.Submission, result.Submission);
        Assert.Equal((first.Reviewer1Id, first.Reviewer2Id), (result.Reviewer1Id, result.Reviewer2Id));
        Assert.True(result.Review1Score);
        Assert.False(result.Review2Score);
        Assert.Equal(new ApiPagination(0, 1, 2), firstPagination);
        Assert.Equal(second.TeamId, Assert.Single(secondPage).TeamId);
        Assert.Equal(new ApiPagination(1, 1, 2), secondPagination);
    }

    [Theory]
    [InlineData(true, TaskSubmissionStates.STATE_PASS, 1)]
    [InlineData(false, TaskSubmissionStates.STATE_FAIL, 0)]
    public async Task AdminResolvesConflict_ForAnyAssignedReviewers_ThenSeriesCanCloseAndRank(bool score,
        string expectedState, int expectedPoints)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var (edition, series, part) = await AddActiveTaskAsync(db);
        series.AnswerClose = DateTime.UtcNow.AddHours(-1);
        var team = new _TeamResponseDto(Guid.NewGuid(), edition.Id, Guid.NewGuid(), null, CompetitionTiers.TIER_1, "Team");
        var submission = AddSubmission(part, "answer", team.TeamId);
        var oldReviewer = Guid.NewGuid();
        var otherReviewer = Guid.NewGuid();
        submission.Reviewer1Id = oldReviewer;
        submission.Reviewer2Id = otherReviewer;
        submission.Review1Score = true;
        submission.Review2Score = false;
        db.TaskSubmissions.Add(submission);
        await db.SaveChangesAsync();
        var account = new Mock<IAccountModule>(MockBehavior.Strict);
        account.Setup(a => a.Internal_GetTeamInfo(team.TeamId)).ReturnsAsync(team);
        account.Setup(a => a.Internal_GetTeamsForEditionAsync(edition.Id)).ReturnsAsync(new List<_TeamResponseDto> { team });
        var service = new TaskService(db, account.Object);
        var admin = CoreTestDatabase.Admin();
        var captain = Captain(team.CaptainId);
        var before = await service.GetTaskSubmissionTeamAsync(captain, series.Id, part.Id, team.TeamId);

        var result = await service.ResolveReviewConflictAsync(admin, series.Id, part.Id, team.TeamId, new(score, 1));

        Assert.Equal((score, score, score), (result.Review1Score, result.Review2Score, result.AutoReviewState));
        Assert.Equal((oldReviewer, otherReviewer), (result.Reviewer1Id, result.Reviewer2Id));
        Assert.Equal(2, result.Version);
        Assert.Empty((await service.GetAdminReviewConflictsAsync(admin, new(), null)).Item1);
        var beforeClose = await service.GetTaskSubmissionTeamAsync(captain, series.Id, part.Id, team.TeamId);
        Assert.Equal(TaskSubmissionStates.STATE_SUBMITTED, beforeClose.State);
        Assert.Equal(before, beforeClose);

        var closed = await new EditionService(db, account.Object, string.Empty).CloseEtap1SeriesAsync(admin, edition.Id, series.Id);
        Assert.Equal(LifecycleStates.STATE_CLOSED, closed.State);
        await new RankingService(db, account.Object).CreateRankingsFromEtap1SeriesAsync(admin, edition.Id, series.Id);

        var final = await service.GetTaskSubmissionTeamAsync(captain, series.Id, part.Id, team.TeamId);
        Assert.Equal(expectedState, final.State);
        AssertHiddenReviews(final);
        var rank = await db.RankingDatas.AsNoTracking().SingleAsync();
        Assert.Equal(expectedPoints, rank.PointsAchived);
    }

    [Theory]
    [InlineData(null, KoalaErrorCodes.Unauthenticated)]
    [InlineData(RoleNames.NAME_ORGANIZATION_REVIEWER, KoalaErrorCodes.Forbidden)]
    [InlineData(RoleNames.NAME_TEAM_CAPTAIN, KoalaErrorCodes.Forbidden)]
    public async Task AdminReviewConflicts_RequireOrganizationAdministrator(string? role, string expected)
    {
        await using var db = CoreTestDatabase.Create();
        var service = new TaskService(db, null!);
        var caller = role == null ? null : Caller(role, Guid.NewGuid());
        var read = await Assert.ThrowsAsync<KoalaException>(() => service.GetAdminReviewConflictsAsync(caller, new(), null));
        var write = await Assert.ThrowsAsync<KoalaException>(() =>
            service.ResolveReviewConflictAsync(caller, Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), new(true, 1)));
        Assert.Equal(expected, read.ErrorCode);
        Assert.Equal(expected, write.ErrorCode);
    }

    [Theory]
    [InlineData("wrong series", KoalaErrorCodes.TaskSubmissionNotFound)]
    [InlineData("stale version", KoalaErrorCodes.ResourceVersionConflict)]
    [InlineData("matching reviews", KoalaErrorCodes.Conflict)]
    [InlineData("missing second score", KoalaErrorCodes.Conflict)]
    public async Task ResolveReviewConflict_RejectsInvalidTargetWithoutChangingTheStoredReview(string scenario, string expected)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var (_, series, part) = await AddActiveTaskAsync(db);
        var submission = AddSubmission(part, "answer", Guid.NewGuid());
        submission.Reviewer1Id = Guid.NewGuid();
        submission.Reviewer2Id = Guid.NewGuid();
        submission.Review1Score = true;
        submission.Review2Score = scenario switch { "matching reviews" => true, "missing second score" => null, _ => false };
        var expectedScores = (submission.Review1Score, submission.Review2Score, submission.AutoReviewState);
        db.TaskSubmissions.Add(submission);
        await db.SaveChangesAsync();
        var service = new TaskService(db, null!);
        var seriesId = scenario == "wrong series" ? Guid.NewGuid() : series.Id;
        var version = scenario == "stale version" ? 0 : submission.Version;

        var error = await Assert.ThrowsAsync<KoalaException>(() =>
            service.ResolveReviewConflictAsync(CoreTestDatabase.Admin(), seriesId, part.Id, submission.TeamId, new(false, version)));

        Assert.Equal(expected, error.ErrorCode);
        var saved = await db.TaskSubmissions.AsNoTracking().SingleAsync();
        Assert.Equal(expectedScores, (saved.Review1Score, saved.Review2Score, saved.AutoReviewState));
        Assert.Equal(1, saved.Version);
    }

    [Theory]
    [InlineData("{\"version\":1}")]
    [InlineData("{\"score\":false}")]
    public void ResolveReviewConflictRequest_RequiresAnExplicitScoreAndVersion(string json)
    {
        Assert.Throws<JsonException>(() => JsonSerializer.Deserialize<ResolveReviewConflictDto>(json,
            new JsonSerializerOptions(JsonSerializerDefaults.Web)));
    }
}
