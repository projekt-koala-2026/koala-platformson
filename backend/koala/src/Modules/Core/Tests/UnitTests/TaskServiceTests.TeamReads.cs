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
    [InlineData(TIER_2, true, false, true)]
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
            Assert.Equal(detail with { State = null }, item);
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
    [InlineData("after-closing")]
    [InlineData("inactive-series")]
    [InlineData("closed-series")]
    [InlineData("closed-edition")]
    [InlineData("foreign-edition")]
    [InlineData("past-last-page")]
    public async Task TeamSubmissionReads_ScopeByEditionSeriesAnswerWindowAndPage(string reason)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var (edition, series, part) = await AddActiveTaskAsync(db);
        var now = DateTime.UtcNow;
        switch (reason)
        {
            case "before-opening": series.AnswerOpen = now.AddHours(1); break;
            case "after-closing": series.AnswerOpen = now.AddHours(-2); series.AnswerClose = now.AddHours(-1); break;
            case "inactive-series": series.State = LifecycleStates.STATE_INACTIVE; break;
            case "closed-series": series.State = LifecycleStates.STATE_CLOSED; break;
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

    private static void AssertHiddenReviews(TaskSubmissionDto item)
    {
        Assert.Null(item.Reviewer1Id);
        Assert.Null(item.Reviewer2Id);
        Assert.Null(item.Review1Score);
        Assert.Null(item.Review2Score);
        Assert.Null(item.AutoReviewState);
    }
}
