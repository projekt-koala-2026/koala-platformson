using System.Text.Json;
using koala.src.Modules.Core.Dtos;
using koala.src.Modules.Core.Services;
using koala.src.Shared;
using koala.src.Shared.Account;
using Moq;
using Xunit;
using static koala.src.Shared.CompetitionTiers;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class TaskServiceTests
{
    [Theory]
    [InlineData(false, "anonymous", KoalaErrorCodes.Unauthenticated)]
    [InlineData(true, "anonymous", KoalaErrorCodes.Unauthenticated)]
    [InlineData(false, "guardian", KoalaErrorCodes.Forbidden)]
    [InlineData(true, "guardian", KoalaErrorCodes.Forbidden)]
    [InlineData(false, "wrong-captain", KoalaErrorCodes.Forbidden)]
    [InlineData(true, "wrong-captain", KoalaErrorCodes.Forbidden)]
    [InlineData(false, "missing-team", KoalaErrorCodes.Forbidden)]
    [InlineData(true, "missing-team", KoalaErrorCodes.Forbidden)]
    public async Task TeamSubmissionReads_RequireAuthenticatedOwner(bool list, string access, string expected)
    {
        await using var db = CoreTestDatabase.Create();
        var teamId = Guid.NewGuid();
        var callerId = Guid.NewGuid();
        var account = new Mock<IAccountModule>(MockBehavior.Strict);
        if (access == "missing-team")
            account.Setup(a => a.Internal_GetTeamInfo(teamId)).ReturnsAsync((_TeamResponseDto?)null);
        if (access == "wrong-captain")
            account.Setup(a => a.Internal_GetTeamInfo(teamId))
                .ReturnsAsync(new _TeamResponseDto(teamId, Guid.NewGuid(), Guid.NewGuid(), null, TIER_1, "Another team"));
        var caller = access switch
        {
            "anonymous" => null,
            "guardian" => Caller(RoleNames.NAME_TEAM_GUARDIAN, callerId),
            _ => Captain(callerId)
        };
        var service = new TaskService(db, account.Object);

        Task Read() => list
            ? service.GetTaskSubmissionsTeamAsync(caller, Guid.NewGuid(), teamId, new())
            : service.GetTaskSubmissionTeamAsync(caller, Guid.NewGuid(), Guid.NewGuid(), teamId);

        var error = await Assert.ThrowsAsync<KoalaException>(Read);
        Assert.Equal(expected, error.ErrorCode);
        account.Verify(a => a.Internal_GetTeamInfo(teamId), access is "missing-team" or "wrong-captain" ? Times.Once() : Times.Never());
        account.VerifyNoOtherCalls();
    }

    [Theory]
    [InlineData(TIER_1, true, false, true)]
    [InlineData(TIER_1, false, true, false)]
    [InlineData(TIER_2, true, false, false)]
    [InlineData(TIER_1, true, true, true)]
    [InlineData(TIER_2, true, true, true)]
    [InlineData(TIER_2, false, true, true)]
    [InlineData(TIER_2, false, false, false)]
    [InlineData("unknown", true, true, false)]
    public async Task TeamSubmissionReads_ApplyTierRulesAndHideReviewDetails(string tier, bool primary, bool secondary, bool visible)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var (_, series, part) = await AddActiveTaskAsync(db);
        part.TaskItem.IsPrimarySchoolTask = primary;
        part.TaskItem.IsSecondarySchoolTask = secondary;
        var teamId = Guid.NewGuid();
        var captainId = Guid.NewGuid();
        var row = AddSubmission(part, "answer", teamId);
        row.Reviewer1Id = Guid.NewGuid();
        row.Reviewer2Id = Guid.NewGuid();
        row.Review1Score = true;
        row.Review2Score = false;
        row.AutoReviewState = true;
        db.TaskSubmissions.AddRange(row, AddSubmission(part, "another team's answer", Guid.NewGuid()));
        await db.SaveChangesAsync();
        var account = new Mock<IAccountModule>(MockBehavior.Strict);
        account.Setup(a => a.Internal_GetTeamInfo(teamId)).ReturnsAsync(new _TeamResponseDto(teamId, series.EditionId, captainId, null, tier, "Team"));
        var service = new TaskService(db, account.Object);
        var caller = Captain(captainId);

        if (visible)
        {
            var detail = await service.GetTaskSubmissionTeamAsync(caller, series.Id, part.Id, teamId);
            var (rows, pagination) = await service.GetTaskSubmissionsTeamAsync(caller, series.Id, teamId, new(0, 1));
            var item = Assert.Single(rows);
            Assert.Equal(new ApiPagination(0, 1, 1), pagination);
            Assert.Equal(detail, item);
            Assert.Equal(TaskSubmissionStates.STATE_SUBMITTED, detail.State);
            Assert.Equal((teamId, part.Id, "answer", 1), (detail.TeamId, detail.TaskPartId, detail.Submission, detail.Version));
            AssertHiddenReviews(detail);
            AssertHiddenReviews(item);
        }
        else
        {
            Assert.Equal(KoalaErrorCodes.TaskSubmissionNotFound, (await Assert.ThrowsAsync<KoalaException>(() =>
                service.GetTaskSubmissionTeamAsync(caller, series.Id, part.Id, teamId))).ErrorCode);
            Assert.Equal(KoalaErrorCodes.TaskSubmissionNotFound, (await Assert.ThrowsAsync<KoalaException>(() =>
                service.GetTaskSubmissionsTeamAsync(caller, series.Id, teamId, new()))).ErrorCode);
        }
    }

    [Theory]
    [InlineData("before-opening")]
    [InlineData("inactive-series")]
    [InlineData("closed-edition")]
    [InlineData("foreign-edition")]
    [InlineData("past-last-page")]
    public async Task TeamSubmissionReads_RejectUnavailableEditionSeriesOrPage(string reason)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var (edition, series, part) = await AddActiveTaskAsync(db);
        var now = DateTime.UtcNow;
        switch (reason)
        {
            case "before-opening": series.AnswerOpen = now.AddHours(1); break;
            case "inactive-series": series.State = LifecycleStates.STATE_INACTIVE; break;
            case "closed-edition": edition.State = LifecycleStates.STATE_CLOSED; break;
        }
        var team = new _TeamResponseDto(Guid.NewGuid(), reason == "foreign-edition" ? Guid.NewGuid() : edition.Id,
            Guid.NewGuid(), null, TIER_1, "Team");
        db.TaskSubmissions.Add(AddSubmission(part, "answer", team.TeamId));
        await db.SaveChangesAsync();
        var account = new Mock<IAccountModule>(MockBehavior.Strict);
        account.Setup(a => a.Internal_GetTeamInfo(team.TeamId)).ReturnsAsync(team);
        var service = new TaskService(db, account.Object);
        var caller = Captain(team.CaptainId);
        var page = new PageQueryDto(reason == "past-last-page" ? 1 : 0, 1);

        var error = await Assert.ThrowsAsync<KoalaException>(() =>
            service.GetTaskSubmissionsTeamAsync(caller, series.Id, team.TeamId, page));
        Assert.Equal(KoalaErrorCodes.TaskSubmissionNotFound, error.ErrorCode);
        if (reason != "past-last-page")
            Assert.Equal(KoalaErrorCodes.TaskSubmissionNotFound, (await Assert.ThrowsAsync<KoalaException>(() =>
                service.GetTaskSubmissionTeamAsync(caller, series.Id, part.Id, team.TeamId))).ErrorCode);
    }

    [Theory]
    [InlineData(LifecycleStates.STATE_ACTIVE, true, true, TaskSubmissionStates.STATE_SUBMITTED)]
    [InlineData(LifecycleStates.STATE_ACTIVE, false, false, TaskSubmissionStates.STATE_SUBMITTED)]
    [InlineData(LifecycleStates.STATE_ACTIVE, true, false, TaskSubmissionStates.STATE_SUBMITTED)]
    [InlineData(LifecycleStates.STATE_CLOSED, true, true, TaskSubmissionStates.STATE_PASS)]
    [InlineData(LifecycleStates.STATE_CLOSED, false, false, TaskSubmissionStates.STATE_FAIL)]
    [InlineData(LifecycleStates.STATE_CLOSED, true, false, TaskSubmissionStates.STATE_SUBMITTED)]
    [InlineData(LifecycleStates.STATE_CLOSED, null, false, TaskSubmissionStates.STATE_SUBMITTED)]
    public async Task TeamSubmissionReads_AfterTheDeadlineExposeOnlyFinalStatus(string seriesState,
        bool? firstReview, bool? secondReview, string expectedState)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var (edition, series, part) = await AddActiveTaskAsync(db);
        series.AnswerClose = DateTime.UtcNow.AddHours(-1);
        series.State = seriesState;
        var team = new _TeamResponseDto(Guid.NewGuid(), edition.Id, Guid.NewGuid(), null, TIER_1, "Team");
        var submission = AddSubmission(part, "saved answer", team.TeamId);
        submission.Reviewer1Id = Guid.NewGuid();
        submission.Reviewer2Id = Guid.NewGuid();
        submission.Review1Score = firstReview;
        submission.Review2Score = secondReview;
        submission.AutoReviewState = true;
        submission.Version = 7;
        db.TaskSubmissions.Add(submission);
        await db.SaveChangesAsync();
        var account = new Mock<IAccountModule>(MockBehavior.Strict);
        account.Setup(a => a.Internal_GetTeamInfo(team.TeamId)).ReturnsAsync(team);
        var service = new TaskService(db, account.Object);

        var caller = Captain(team.CaptainId);
        var detail = await service.GetTaskSubmissionTeamAsync(caller, series.Id, part.Id, team.TeamId);
        var (rows, pagination) = await service.GetTaskSubmissionsTeamAsync(caller, series.Id, team.TeamId, new(0, 1));

        Assert.Equal(detail, Assert.Single(rows));
        Assert.Equal("saved answer", detail.Submission);
        Assert.Equal(expectedState, detail.State);
        Assert.Null(detail.Version);
        Assert.Null(detail.UpdatedAt);
        Assert.Equal(1, pagination.TotalNumber);
        AssertHiddenReviews(detail);
    }

    private static void AssertHiddenReviews(TeamTaskSubmissionDto item)
    {
        var json = JsonSerializer.SerializeToElement(item, new JsonSerializerOptions(JsonSerializerDefaults.Web));
        Assert.False(json.TryGetProperty("reviewer1Id", out _));
        Assert.False(json.TryGetProperty("reviewer2Id", out _));
        Assert.False(json.TryGetProperty("review1Score", out _));
        Assert.False(json.TryGetProperty("review2Score", out _));
        Assert.False(json.TryGetProperty("autoReviewState", out _));
    }
}
