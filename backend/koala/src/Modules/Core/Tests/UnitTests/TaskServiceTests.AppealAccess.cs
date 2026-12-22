using System.Security.Claims;
using koala.src.Modules.Core.Controllers;
using koala.src.Modules.Core.Dtos;
using koala.src.Modules.Core.Services;
using koala.src.Shared;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class TaskServiceTests
{
    public enum AppealRoute { CaptainDetail, CaptainList, TeamCatalog, CorrectReview, ConflictQueue, ResolveConflict }

    public static IEnumerable<object?[]> AppealEndpointPermissions()
    {
        foreach (var actor in new string?[] { null, "owner", "other captain", RoleNames.NAME_TEAM_GUARDIAN,
                     RoleNames.NAME_ORGANIZATION_REVIEWER, RoleNames.NAME_ORGANIZATION_EDITOR,
                     RoleNames.NAME_ORGANIZATION_RODO_MODERATOR, RoleNames.NAME_ORGANIZATION_ADMIN })
        foreach (var route in Enum.GetValues<AppealRoute>())
            yield return [actor, route];
    }

    [Theory]
    [MemberData(nameof(AppealEndpointPermissions))]
    public async Task AppealController_EndpointsRequireTheOwnerOrOrganizationAdministrator(string? actor, AppealRoute route)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var (_, series, part) = await AddActiveTaskAsync(db);
        series.AnswerClose = DateTime.UtcNow.AddHours(-1);
        var team = CompetitionTeam(series);
        var answer = AddReviewAnswer(db, part, team.TeamId, true, false);
        await db.SaveChangesAsync();
        var role = actor is "owner" or "other captain" ? RoleNames.NAME_TEAM_CAPTAIN : actor;
        var person = role == null ? new ClaimsPrincipal(new ClaimsIdentity())
            : Caller(role, actor == "owner" ? team.CaptainId : Guid.NewGuid());
        var controller = AppealController(new TaskService(db, SubmissionAccounts(team).Object), person);
        bool personal = route is AppealRoute.CaptainDetail or AppealRoute.CaptainList;

        Task<IActionResult> Invoke() => route switch
        {
            AppealRoute.CaptainDetail => controller.GetTaskSubmissionTeam(part.Id, team.TeamId, series.Id),
            AppealRoute.CaptainList => controller.GetTaskSubmissionsTeam(team.TeamId, series.Id, new()),
            AppealRoute.TeamCatalog => controller.GetAdminTeamSubmissions(series.Id, team.TeamId, new(), null),
            AppealRoute.CorrectReview => controller.UpdateAdminSubmissionReview(series.Id, team.TeamId, part.Id, new(false, 1)),
            AppealRoute.ConflictQueue => controller.GetAdminReviewConflicts(new(), series.Id),
            _ => controller.ResolveReviewConflict(part.Id, team.TeamId, series.Id, new(true, 1))
        };

        if (personal ? actor == "owner" : actor == RoleNames.NAME_ORGANIZATION_ADMIN)
        {
            var response = await Invoke();
            switch (route)
            {
                case AppealRoute.CaptainDetail:
                    var detail = Assert.IsType<TeamTaskSubmissionDto>(AppealResponse<TeamTaskSubmissionDto>(response).Data);
                    Assert.Equal(TaskSubmissionStates.STATE_SUBMITTED, detail.State);
                    AssertHiddenReviews(detail);
                    break;
                case AppealRoute.CaptainList:
                    var list = AppealResponse<List<TeamTaskSubmissionDto>>(response);
                    Assert.Equal(1, list.Pagination!.TotalNumber);
                    AssertHiddenReviews(Assert.Single(list.Data!));
                    break;
                case AppealRoute.TeamCatalog:
                case AppealRoute.ConflictQueue:
                    var conflict = Assert.Single(AppealResponse<List<AdminTaskReviewDto>>(response).Data!);
                    Assert.Equal((answer.Reviewer1Id, answer.Reviewer2Id), (conflict.Reviewer1Id, conflict.Reviewer2Id));
                    Assert.Equal(TaskSubmissionStates.STATE_CONFLICT, conflict.State);
                    break;
                default:
                    var corrected = Assert.IsType<AdminTaskReviewDto>(AppealResponse<AdminTaskReviewDto>(response).Data);
                    Assert.Equal(route == AppealRoute.CorrectReview ? TaskSubmissionStates.STATE_FAIL : TaskSubmissionStates.STATE_PASS, corrected.State);
                    Assert.Equal(2, corrected.Version);
                    break;
            }
        }
        else
        {
            var error = await Assert.ThrowsAsync<KoalaException>(() => Invoke());
            Assert.Equal(actor == null ? KoalaErrorCodes.Unauthenticated : KoalaErrorCodes.Forbidden, error.ErrorCode);
            Assert.Equal((true, false, 1), (answer.Review1Score, answer.Review2Score, answer.Version));
        }
    }

    public static IEnumerable<object[]> AppealVisibilityDuringReview()
    {
        foreach (var tier in AppealTiers)
        foreach (var list in AppealOutcomes)
        foreach (var publication in Enum.GetValues<AppealPublication>())
        foreach (var verdict in AppealOutcomes)
            yield return [tier, list, publication, verdict];
    }

    [Theory]
    [MemberData(nameof(AppealVisibilityDuringReview))]
    public async Task CaptainAppealRead_DoesNotRevealIntermediateReviewerWrites(string tier, bool list,
        AppealPublication publication, bool verdict)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var (edition, series, part) = await AddActiveTaskAsync(db);
        series.AnswerClose = DateTime.UtcNow.AddHours(-2);
        series.AreRankingsPublic = publication == AppealPublication.SeriesOnly;
        edition.AreRankingsPublic = publication == AppealPublication.TotalOnly;
        var team = CompetitionTeam(series, tier);
        var answer = AddReviewAnswer(db, part, team.TeamId, null, null);
        await db.SaveChangesAsync();
        var account = SubmissionAccounts(team);
        var tasks = new TaskService(db, account.Object);
        var controller = AppealController(tasks, Captain(team.CaptainId));

        async Task<TeamTaskSubmissionDto> Read() => list
            ? Assert.Single(AppealResponse<List<TeamTaskSubmissionDto>>(
                await controller.GetTaskSubmissionsTeam(team.TeamId, series.Id, new())).Data!)
            : AppealResponse<TeamTaskSubmissionDto>(await controller.GetTaskSubmissionTeam(part.Id, team.TeamId, series.Id)).Data!;

        var before = await Read();
        Assert.Equal(TaskSubmissionStates.STATE_SUBMITTED, before.State);
        Assert.Null(before.Version);
        Assert.Null(before.UpdatedAt);
        var first = answer.Reviewer1Id!.Value;
        var second = answer.Reviewer2Id!.Value;
        await tasks.UpsertScoreByReviewerAsync(Reviewer(first), first, part.Id, team.TeamId, series.Id, new(verdict));
        Assert.Equal(before, await Read());
        await tasks.UpsertScoreByReviewerAsync(Reviewer(second), second, part.Id, team.TeamId, series.Id, new(!verdict));
        Assert.Equal(before, await Read());
        await tasks.UpsertScoreByReviewerAsync(Reviewer(second), second, part.Id, team.TeamId, series.Id, new(verdict));
        Assert.Equal(before, await Read());

        await new EditionService(db, account.Object, string.Empty).CloseEtap1SeriesAsync(CoreTestDatabase.Admin(), edition.Id, series.Id);

        var final = await Read();
        Assert.Equal(before with { State = AppealVerdict(verdict) }, final);
        AssertHiddenReviews(final);
        Assert.Equal(4, answer.Version);
    }

    public static IEnumerable<object[]> AppealPaginationCases()
    {
        foreach (var conflicts in AppealOutcomes)
        foreach (var filter in AppealOutcomes)
        foreach (var (page, size) in new[] { (0, 1), (1, 1), (2, 1), (3, 1), (1, 2) })
            yield return [conflicts, filter, page, size];
    }

    [Theory]
    [MemberData(nameof(AppealPaginationCases))]
    public async Task AppealAdminLists_FilterBeforeCountingAndUseStablePages(bool conflicts, bool filter, int page, int size)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_ACTIVE);
        var series = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, true, "Selected series");
        series.Id = AppealOrderId(1);
        var otherSeries = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, true, "Other series");
        otherSeries.Id = AppealOrderId(2);
        var team = CompetitionTeam(series) with { TeamId = AppealOrderId(1) };
        var otherTeam = CompetitionTeam(series) with { TeamId = AppealOrderId(2) };
        var firstTask = CoreTestDatabase.Task(series, name: "First task");
        firstTask.Id = AppealOrderId(1);
        var secondTask = CoreTestDatabase.Task(series, name: "Second task");
        secondTask.Id = AppealOrderId(2);
        var firstPart = CoreTestDatabase.Part(firstTask, "First part");
        firstPart.Id = AppealOrderId(2);
        var secondPart = CoreTestDatabase.Part(firstTask, "Second part");
        secondPart.Id = AppealOrderId(3);
        var thirdPart = CoreTestDatabase.Part(secondTask, "Third part");
        thirdPart.Id = AppealOrderId(1);
        var foreignPart = CoreTestDatabase.Part(CoreTestDatabase.Task(otherSeries));
        db.TaskParts.Add(thirdPart);
        AddReviewAnswer(db, foreignPart, team.TeamId, true, false);
        AddReviewAnswer(db, secondPart, team.TeamId, true, false);
        AddReviewAnswer(db, firstPart, otherTeam.TeamId, false, true);
        AddReviewAnswer(db, firstPart, team.TeamId, true, false);
        await db.SaveChangesAsync();
        var controller = AppealController(new TaskService(db, SubmissionAccounts(team).Object), CoreTestDatabase.Admin());

        var action = conflicts
            ? await controller.GetAdminReviewConflicts(new(page, size), filter ? series.Id : null)
            : await controller.GetAdminTeamSubmissions(series.Id, team.TeamId, new(page, size), filter ? firstTask.Id : null);

        var response = AppealResponse<List<AdminTaskReviewDto>>(action);
        var expected = new List<(Guid Part, Guid Team)> { (firstPart.Id, team.TeamId) };
        if (conflicts) expected.Add((firstPart.Id, otherTeam.TeamId));
        expected.Add((secondPart.Id, team.TeamId));
        if (!filter) expected.Add((conflicts ? foreignPart.Id : thirdPart.Id, team.TeamId));
        Assert.Equal(new ApiPagination(page, size, expected.Count), response.Pagination);
        Assert.Equal(expected.Skip(page * size).Take(size), response.Data!.Select(row => (row.TaskPartId, row.TeamId)));
        if (!conflicts)
            Assert.All(response.Data!, row => Assert.Equal(team.TeamId, row.TeamId));
    }

    private static Guid AppealOrderId(int value) => Guid.Parse($"00000000-0000-0000-0000-{value:D12}");

    private static TaskController AppealController(TaskService tasks, ClaimsPrincipal user) => new(tasks)
    {
        ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = user } }
    };

    private static ApiResponseWrapper<T> AppealResponse<T>(IActionResult result)
    {
        var response = Assert.IsType<ObjectResult>(result);
        Assert.Equal(StatusCodes.Status200OK, response.StatusCode);
        var envelope = Assert.IsType<ApiResponseWrapper<T>>(response.Value);
        Assert.True(envelope.Success);
        return envelope;
    }
}
