using System.Text.Json;
using koala.src.Modules.Core.Dtos;
using koala.src.Modules.Core.Services;
using koala.src.Shared;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class TaskServiceTests
{
    public static IEnumerable<object[]> AdminCorrectionCases()
    {
        foreach (var closed in new[] { false, true })
        foreach (var first in new[] { false, true })
        foreach (var second in new[] { false, true })
        foreach (var score in new[] { false, true })
            yield return [closed, first, second, score];
    }

    [Theory]
    [MemberData(nameof(AdminCorrectionCases))]
    public async Task AdminCorrection_UpdatesBothReviewsAndVerdictForOnlyTheSelectedSubmission(bool closed,
        bool first, bool second, bool score)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var (_, series, part) = await AddActiveTaskAsync(db);
        series.AnswerClose = DateTime.UtcNow.AddHours(-1);
        if (closed) series.State = LifecycleStates.STATE_CLOSED;
        var teamId = Guid.NewGuid();
        var original = AddReviewAnswer(db, part, teamId, first, second, "unchanged answer");
        original.UpdatedAt = DateTime.UnixEpoch;
        original.Version = 9;
        var other = AddReviewAnswer(db, part, Guid.NewGuid(), true, false, "another answer");
        var originalReviewers = (original.Reviewer1Id, original.Reviewer2Id);
        var originalCreationDate = original.CreatedAt;
        await db.SaveChangesAsync();
        var service = new TaskService(db, null!);
        var admin = CoreTestDatabase.Admin();

        var result = await service.UpdateAdminSubmissionReviewAsync(admin, series.Id, teamId, part.Id, new(score, 9));

        var expectedState = score ? TaskSubmissionStates.STATE_PASS : TaskSubmissionStates.STATE_FAIL;
        Assert.Equal(expectedState, result.State);
        Assert.Equal((score, score, score), (result.Review1Score, result.Review2Score, result.AutoReviewState));
        Assert.Equal(originalReviewers, (result.Reviewer1Id, result.Reviewer2Id));
        Assert.Equal(10, result.Version);
        Assert.Equal("unchanged answer", result.Submission);
        Assert.True(result.UpdatedAt > DateTime.UnixEpoch);

        var persisted = await db.TaskSubmissions.AsNoTracking().SingleAsync(s => s.TeamId == teamId);
        var preserved = await db.TaskSubmissions.AsNoTracking().SingleAsync(s => s.TeamId == other.TeamId);
        Assert.Equal(expectedState, persisted.State);
        Assert.Equal((score, score, score), (persisted.Review1Score, persisted.Review2Score, persisted.AutoReviewState));
        Assert.Equal(originalCreationDate, persisted.CreatedAt);
        Assert.Equal((true, false, 1), (preserved.Review1Score, preserved.Review2Score, preserved.Version));
        var stale = await Assert.ThrowsAsync<KoalaException>(() =>
            service.UpdateAdminSubmissionReviewAsync(admin, series.Id, teamId, part.Id, new(!score, 9)));
        Assert.Equal(KoalaErrorCodes.ResourceVersionConflict, stale.ErrorCode);
    }

    [Theory]
    [InlineData("closed edition", KoalaErrorCodes.EditionNotFound)]
    [InlineData("inactive series", KoalaErrorCodes.Conflict)]
    [InlineData("open deadline", KoalaErrorCodes.Conflict)]
    [InlineData("no submission", KoalaErrorCodes.TaskSubmissionNotFound)]
    [InlineData("wrong part", KoalaErrorCodes.TaskSubmissionNotFound)]
    [InlineData("wrong team", KoalaErrorCodes.TaskSubmissionNotFound)]
    [InlineData("wrong series", KoalaErrorCodes.TaskSubmissionNotFound)]
    [InlineData("stale version", KoalaErrorCodes.ResourceVersionConflict)]
    [InlineData("missing first reviewer", KoalaErrorCodes.Conflict)]
    [InlineData("missing second reviewer", KoalaErrorCodes.Conflict)]
    [InlineData("duplicate reviewer", KoalaErrorCodes.Conflict)]
    [InlineData("missing first score", KoalaErrorCodes.Conflict)]
    [InlineData("missing second score", KoalaErrorCodes.Conflict)]
    [InlineData("missing both scores", KoalaErrorCodes.Conflict)]
    public async Task AdminCorrection_RejectsInvalidRequestsWithoutMutatingReviews(string scenario, string expected)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var (edition, series, part) = await AddActiveTaskAsync(db);
        if (scenario != "open deadline") series.AnswerClose = DateTime.UtcNow.AddHours(-1);
        if (scenario == "closed edition") edition.State = LifecycleStates.STATE_CLOSED;
        if (scenario == "inactive series") series.State = LifecycleStates.STATE_INACTIVE;
        var actualTeamId = Guid.NewGuid();
        var existing = AddReviewAnswer(db, part, actualTeamId, true, true);
        switch (scenario)
        {
            case "no submission": db.TaskSubmissions.Remove(existing); break;
            case "missing first reviewer": existing.Reviewer1Id = null; break;
            case "missing second reviewer": existing.Reviewer2Id = null; break;
            case "duplicate reviewer": existing.Reviewer2Id = existing.Reviewer1Id; break;
            case "missing first score": existing.Review1Score = null; break;
            case "missing second score": existing.Review2Score = null; break;
            case "missing both scores": existing.Review1Score = null; existing.Review2Score = null; break;
        }
        var oldReview = (existing.Reviewer1Id, existing.Reviewer2Id, existing.Review1Score, existing.Review2Score,
            existing.AutoReviewState, existing.State, existing.Version, existing.UpdatedAt);
        await db.SaveChangesAsync();
        var seriesId = scenario == "wrong series" ? Guid.NewGuid() : series.Id;
        var partId = scenario == "wrong part" ? Guid.NewGuid() : part.Id;
        var teamId = scenario == "wrong team" ? Guid.NewGuid() : actualTeamId;
        var version = scenario == "stale version" ? 0 : 1;

        var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, null!)
            .UpdateAdminSubmissionReviewAsync(CoreTestDatabase.Admin(), seriesId, teamId, partId, new(false, version)));

        Assert.Equal(expected, error.ErrorCode);
        if (scenario == "no submission")
        {
            Assert.Empty(await db.TaskSubmissions.ToListAsync());
        }
        else
        {
            var stored = await db.TaskSubmissions.AsNoTracking().SingleAsync();
            Assert.Equal(oldReview, (stored.Reviewer1Id, stored.Reviewer2Id, stored.Review1Score, stored.Review2Score,
                stored.AutoReviewState, stored.State, stored.Version, stored.UpdatedAt));
        }
    }

    [Theory]
    [InlineData("{\"score\":true,\"version\":3}", true, 3)]
    [InlineData("{\"score\":false,\"version\":7}", false, 7)]
    [InlineData("{\"Score\":false,\"Version\":1}", false, 1)]
    [InlineData("{}", null, null)]
    [InlineData("{\"version\":1}", null, null)]
    [InlineData("{\"score\":false}", null, null)]
    [InlineData("{\"score\":null,\"version\":1}", null, null)]
    [InlineData("{\"score\":false,\"version\":null}", null, null)]
    [InlineData("{\"score\":1,\"version\":1}", null, null)]
    [InlineData("{\"score\":false,\"version\":\"invalid\"}", null, null)]
    public void AdminCorrectionRequest_RequiresAnExplicitBooleanAndVersion(string json, bool? score, int? version)
    {
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        if (score.HasValue)
        {
            var request = JsonSerializer.Deserialize<UpdateSubmissionReviewDto>(json, options);
            Assert.NotNull(request);
            Assert.Equal((score, version), (request.Score, request.Version));
        }
        else
        {
            Assert.Throws<JsonException>(() => JsonSerializer.Deserialize<UpdateSubmissionReviewDto>(json, options));
        }
    }

    public static IEnumerable<object?[]> AdminConflictSelectionCases()
    {
        foreach (var (first, second, reviewState) in ReviewCombinations)
        foreach (var selectSeries in new[] { false, true })
            yield return [first, second, selectSeries, reviewState == TaskSubmissionStates.STATE_CONFLICT];
    }

    [Theory]
    [MemberData(nameof(AdminConflictSelectionCases))]
    public async Task AdminConflictQueue_OnlyIncludesTwoFinishedDisagreeingReviews(bool? first, bool? second,
        bool selectSeries, bool isConflict)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var (_, series, part) = await AddActiveTaskAsync(db);
        var (_, otherSeries, otherPart) = await AddActiveTaskAsync(db);
        var target = AddReviewAnswer(db, part, Guid.NewGuid(), first, second);
        target.AutoReviewState = true;
        var other = AddReviewAnswer(db, otherPart, Guid.NewGuid(), true, false);
        await db.SaveChangesAsync();

        var (rows, pagination) = await new TaskService(db, null!).GetAdminReviewConflictsAsync(
            CoreTestDatabase.Admin(), new(), selectSeries ? series.Id : null);

        int expectedCount = (isConflict ? 1 : 0) + (selectSeries ? 0 : 1);
        Assert.Equal(expectedCount, rows.Count);
        Assert.Equal(expectedCount, pagination.TotalNumber);
        Assert.Equal(!selectSeries, rows.Any(row => row.Etap1SeriesId == otherSeries.Id && row.TeamId == other.TeamId));
        var selected = rows.Where(row => row.TeamId == target.TeamId);
        if (isConflict)
        {
            var conflict = Assert.Single(selected);
            Assert.Equal(TaskSubmissionStates.STATE_CONFLICT, conflict.State);
            Assert.Equal((first, second), (conflict.Review1Score, conflict.Review2Score));
        }
        else
        {
            Assert.Empty(selected);
        }
    }
}
