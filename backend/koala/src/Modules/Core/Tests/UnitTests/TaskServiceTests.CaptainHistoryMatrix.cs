using koala.src.Modules.Core.Dtos;
using koala.src.Modules.Core.Services;
using koala.src.Shared;
using koala.src.Shared.Account;
using Moq;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class TaskServiceTests
{
    public enum AnswerHistoryPhase { Answering, Reviewing, SeriesClosed }
    public enum CaptainHistoryScope { UnknownTeam, AnotherCaptain, AnotherTeamsAnswer, WrongSeries, WrongEdition, BeforeOpening, InactiveSeries, ClosedEdition }

    public static IEnumerable<object?[]> CaptainHistoryReviewCases()
    {
        foreach (var phase in Enum.GetValues<AnswerHistoryPhase>())
        foreach (var (first, second, reviewState) in ReviewCombinations)
        foreach (var list in new[] { false, true })
        {
            var expected = phase == AnswerHistoryPhase.SeriesClosed && reviewState != TaskSubmissionStates.STATE_CONFLICT
                ? reviewState : TaskSubmissionStates.STATE_SUBMITTED;
            yield return [phase, first, second, list, expected];
        }
    }

    [Theory]
    [MemberData(nameof(CaptainHistoryReviewCases))]
    public async Task CaptainHistory_OnlyShowsFinalVerdictAndKeepsReviewDetailsPrivate(AnswerHistoryPhase phase,
        bool? first, bool? second, bool list, string expectedState)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var (_, series, part) = await AddActiveTaskAsync(db);
        if (phase != AnswerHistoryPhase.Answering)
            series.AnswerClose = DateTime.UtcNow.AddHours(-1);
        if (phase == AnswerHistoryPhase.SeriesClosed)
            series.State = LifecycleStates.STATE_CLOSED;
        var team = CompetitionTeam(series);
        var answer = AddReviewAnswer(db, part, team.TeamId, first, second);
        answer.AutoReviewState = true;
        answer.Version = 8;
        await db.SaveChangesAsync();
        var service = new TaskService(db, SubmissionAccounts(team).Object);
        var captain = Captain(team.CaptainId);

        TeamTaskSubmissionDto result;
        if (list)
        {
            var (rows, pagination) = await service.GetTaskSubmissionsTeamAsync(captain, series.Id, team.TeamId, new(0, 1));
            Assert.Equal(new ApiPagination(0, 1, 1), pagination);
            result = Assert.Single(rows);
        }
        else
        {
            result = await service.GetTaskSubmissionTeamAsync(captain, series.Id, part.Id, team.TeamId);
        }

        Assert.Equal((team.TeamId, part.TaskItemId, part.Id), (result.TeamId, result.TaskItemId, result.TaskPartId));
        Assert.Equal(answer.Submission, result.Submission);
        Assert.Equal(expectedState, result.State);
        Assert.Equal(phase == AnswerHistoryPhase.Answering ? 8 : (int?)null, result.Version);
        Assert.Equal(phase == AnswerHistoryPhase.Answering ? answer.UpdatedAt : (DateTime?)null, result.UpdatedAt);
        Assert.Equal(answer.CreatedAt, result.CreatedAt);
        AssertHiddenReviews(result);
    }

    public static IEnumerable<object[]> CaptainHistoryScopeCases()
    {
        foreach (var scope in Enum.GetValues<CaptainHistoryScope>())
        foreach (var list in new[] { false, true })
            yield return [scope, list];
    }

    [Theory]
    [MemberData(nameof(CaptainHistoryScopeCases))]
    public async Task CaptainHistory_CannotReadOutsideTheirTeamsActiveEdition(CaptainHistoryScope scope, bool list)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var (edition, series, part) = await AddActiveTaskAsync(db);
        series.AnswerClose = DateTime.UtcNow.AddHours(-1);
        series.State = LifecycleStates.STATE_CLOSED;
        var team = CompetitionTeam(series);
        var callerId = team.CaptainId;
        var requestedSeries = scope == CaptainHistoryScope.WrongSeries ? Guid.NewGuid() : series.Id;
        switch (scope)
        {
            case CaptainHistoryScope.AnotherCaptain: team = team with { CaptainId = Guid.NewGuid() }; break;
            case CaptainHistoryScope.WrongEdition: team = team with { EditionId = Guid.NewGuid() }; break;
            case CaptainHistoryScope.BeforeOpening: series.AnswerOpen = DateTime.UtcNow.AddHours(1); break;
            case CaptainHistoryScope.InactiveSeries: series.State = LifecycleStates.STATE_INACTIVE; break;
            case CaptainHistoryScope.ClosedEdition: edition.State = LifecycleStates.STATE_CLOSED; break;
        }
        var answerTeamId = scope == CaptainHistoryScope.AnotherTeamsAnswer ? Guid.NewGuid() : team.TeamId;
        AddReviewAnswer(db, part, answerTeamId, true, true);
        await db.SaveChangesAsync();
        var account = SubmissionAccounts(team);
        if (scope == CaptainHistoryScope.UnknownTeam)
            account.Setup(a => a.Internal_GetTeamInfo(team.TeamId)).ReturnsAsync((_TeamResponseDto?)null);
        var service = new TaskService(db, account.Object);

        var error = await Assert.ThrowsAsync<KoalaException>(() => list
            ? service.GetTaskSubmissionsTeamAsync(Captain(callerId), requestedSeries, team.TeamId, new())
            : service.GetTaskSubmissionTeamAsync(Captain(callerId), requestedSeries, part.Id, team.TeamId));

        Assert.Equal(scope is CaptainHistoryScope.UnknownTeam or CaptainHistoryScope.AnotherCaptain
            ? KoalaErrorCodes.Forbidden : KoalaErrorCodes.TaskSubmissionNotFound, error.ErrorCode);
    }
}
