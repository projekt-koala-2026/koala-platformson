using System.Security.Claims;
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
    public enum AdminHistoryBoundary { MissingSeries, MissingTeam, ForeignEditionTeam, ForeignTaskFilter, NoTasks, OnlyAnotherTeamsAnswer }
    public enum AnswerEditWindow { Open, DeadlinePassed, ClosedSeries, InactiveSeries }
    public enum AnswerEditVersion { FirstSubmission, CurrentVersion, StaleVersion }

    public static IEnumerable<object[]> AdminAppealHistoryScopes()
    {
        foreach (var boundary in Enum.GetValues<AdminHistoryBoundary>())
        foreach (var closed in AppealOutcomes)
        foreach (var multipleRoles in AppealOutcomes)
            yield return [boundary, closed, multipleRoles];
    }

    [Theory]
    [MemberData(nameof(AdminAppealHistoryScopes))]
    public async Task AdminAppealHistory_DistinguishesEmptyPagesFromMissingScope(AdminHistoryBoundary boundary,
        bool closed, bool multipleRoles)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var series = AddSubedition(db, DateTime.UtcNow.AddHours(-2));
        if (closed) series.State = LifecycleStates.STATE_CLOSED;
        var team = CompetitionTeam(series);
        var account = SubmissionAccounts(team);
        if (boundary == AdminHistoryBoundary.MissingTeam)
            account.Setup(a => a.Internal_GetTeamInfo(team.TeamId)).ReturnsAsync((_TeamResponseDto?)null);
        if (boundary == AdminHistoryBoundary.ForeignEditionTeam)
            account.Setup(a => a.Internal_GetTeamInfo(team.TeamId)).ReturnsAsync(team with { EditionId = Guid.NewGuid() });
        var requestedSeries = boundary == AdminHistoryBoundary.MissingSeries ? Guid.NewGuid() : series.Id;
        Guid? taskFilter = null;
        if (boundary != AdminHistoryBoundary.NoTasks)
        {
            var currentPart = CoreTestDatabase.Part(CoreTestDatabase.Task(series));
            AddReviewAnswer(db, currentPart, Guid.NewGuid(), true, false, "another team's private answer");
        }
        if (boundary == AdminHistoryBoundary.ForeignTaskFilter)
        {
            var anotherSeries = CoreTestDatabase.Series(series.Edition, LifecycleStates.STATE_CLOSED, true, "Another series");
            var anotherPart = CoreTestDatabase.Part(CoreTestDatabase.Task(anotherSeries));
            AddReviewAnswer(db, anotherPart, team.TeamId, true, false);
            taskFilter = anotherPart.TaskItemId;
        }
        await db.SaveChangesAsync();
        var admin = Caller(RoleNames.NAME_ORGANIZATION_ADMIN, Guid.NewGuid());
        if (multipleRoles)
            ((ClaimsIdentity)admin.Identity!).AddClaim(new(ClaimTypes.Role, RoleNames.NAME_TEAM_GUARDIAN));
        var controller = AppealController(new TaskService(db, account.Object), admin);

        var expectedError = boundary switch
        {
            AdminHistoryBoundary.MissingSeries => KoalaErrorCodes.Etap1SeriesNotFound,
            AdminHistoryBoundary.MissingTeam or AdminHistoryBoundary.ForeignEditionTeam => KoalaErrorCodes.TeamNotFound,
            _ => null
        };
        if (expectedError != null)
        {
            var error = await Assert.ThrowsAsync<KoalaException>(() => controller.GetAdminTeamSubmissions(requestedSeries, team.TeamId, new(), taskFilter));
            Assert.Equal(expectedError, error.ErrorCode);
        }
        else
        {
            var response = AppealResponse<List<AdminTaskReviewDto>>(await controller.GetAdminTeamSubmissions(requestedSeries, team.TeamId, new(), taskFilter));
            if (boundary == AdminHistoryBoundary.OnlyAnotherTeamsAnswer)
            {
                var unanswered = Assert.Single(response.Data!);
                Assert.Equal(team.TeamId, unanswered.TeamId);
                Assert.Equal(TaskSubmissionStates.STATE_UNANSWERED, unanswered.State);
                Assert.Null(unanswered.Submission);
                Assert.Null(unanswered.Review1Score);
                Assert.Equal(1, response.Pagination!.TotalNumber);
            }
            else
            {
                Assert.Empty(response.Data!);
                Assert.Equal(0, response.Pagination!.TotalNumber);
            }
        }
    }

    public static IEnumerable<object[]> CaptainAppealWriteBoundaries()
    {
        foreach (var tier in AppealTiers)
        foreach (var window in Enum.GetValues<AnswerEditWindow>())
        foreach (var version in Enum.GetValues<AnswerEditVersion>())
            yield return [tier, window, version];
    }

    [Theory]
    [MemberData(nameof(CaptainAppealWriteBoundaries))]
    public async Task CaptainAppealReadAccess_DoesNotExtendSubmissionWriteAccess(string tier, AnswerEditWindow window,
        AnswerEditVersion version)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var (_, series, part) = await AddActiveTaskAsync(db);
        switch (window)
        {
            case AnswerEditWindow.DeadlinePassed: series.AnswerClose = DateTime.UtcNow.AddHours(-2); break;
            case AnswerEditWindow.ClosedSeries: series.State = LifecycleStates.STATE_CLOSED; break;
            case AnswerEditWindow.InactiveSeries: series.State = LifecycleStates.STATE_INACTIVE; break;
        }
        var team = CompetitionTeam(series, tier);
        var other = AddReviewAnswer(db, part, Guid.NewGuid(), true, true, "other team's answer");
        int requestVersion = 0;
        if (version != AnswerEditVersion.FirstSubmission)
        {
            var own = AddSubmission(part, "original answer", team.TeamId);
            own.Version = 4;
            db.TaskSubmissions.Add(own);
            requestVersion = version == AnswerEditVersion.CurrentVersion ? 4 : 3;
        }
        await db.SaveChangesAsync();
        var controller = AppealController(new TaskService(db, SubmissionAccounts(team).Object), Captain(team.CaptainId));

        var expectedError = window switch
        {
            AnswerEditWindow.DeadlinePassed => KoalaErrorCodes.Conflict,
            AnswerEditWindow.ClosedSeries or AnswerEditWindow.InactiveSeries => KoalaErrorCodes.Forbidden,
            _ => version == AnswerEditVersion.StaleVersion ? KoalaErrorCodes.ResourceVersionConflict : null
        };
        if (expectedError == null)
        {
            var result = AppealResponse<TeamTaskSubmissionDto>(await controller.UpsertTaskPartSubmissionTeam(
                part.Id, team.TeamId, series.Id, new("updated answer", requestVersion))).Data!;
            Assert.Equal("updated answer", result.Submission);
            Assert.Equal(TaskSubmissionStates.STATE_SUBMITTED, result.State);
            Assert.Equal(requestVersion + 1, result.Version);
            AssertHiddenReviews(result);
        }
        else
        {
            var error = await Assert.ThrowsAsync<KoalaException>(() => controller.UpsertTaskPartSubmissionTeam(
                part.Id, team.TeamId, series.Id, new("updated answer", requestVersion)));
            Assert.Equal(expectedError, error.ErrorCode);
            var own = await db.TaskSubmissions.AsNoTracking().SingleOrDefaultAsync(s => s.TeamId == team.TeamId);
            if (version == AnswerEditVersion.FirstSubmission)
                Assert.Null(own);
            else
                Assert.Equal(("original answer", 4), (own!.Submission, own.Version));
        }
        var preserved = await db.TaskSubmissions.AsNoTracking().SingleAsync(s => s.TeamId == other.TeamId);
        Assert.Equal(("other team's answer", 1), (preserved.Submission, preserved.Version));
    }
}
