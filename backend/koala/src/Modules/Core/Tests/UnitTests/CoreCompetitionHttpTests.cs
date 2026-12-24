using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Encodings.Web;
using koala.src.Modules.Core.Controllers;
using koala.src.Modules.Core.Data;
using koala.src.Modules.Core.Dtos;
using koala.src.Modules.Core.Entities;
using koala.src.Modules.Core.Services;
using koala.src.Shared;
using koala.src.Shared.Account;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Moq;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public class CoreCompetitionHttpTests
{
    [Theory]
    [InlineData(RoleNames.NAME_ORGANIZATION_ADMIN, HttpStatusCode.OK)]
    [InlineData(RoleNames.NAME_ORGANIZATION_EDITOR, HttpStatusCode.OK)]
    [InlineData(RoleNames.NAME_ORGANIZATION_REVIEWER, HttpStatusCode.Forbidden)]
    [InlineData(RoleNames.NAME_ORGANIZATION_RODO_MODERATOR, HttpStatusCode.Forbidden)]
    [InlineData(RoleNames.NAME_TEAM_CAPTAIN, HttpStatusCode.Forbidden)]
    [InlineData(RoleNames.NAME_TEAM_GUARDIAN, HttpStatusCode.Forbidden)]
    [InlineData(null, HttpStatusCode.Unauthorized)]
    public async Task EditionTaskFile_WindowAndDeleteFollowRolePermissions(string? role, HttpStatusCode expected)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_ACTIVE);
        var fileId = Guid.NewGuid();
        edition.TaskFileId = fileId;
        edition.TaskFileExtension = ".pdf";
        db.Editions.Add(edition);
        await db.SaveChangesAsync();

        var previousWindow = (edition.TaskPdfFileOpen, edition.TaskPdfFileClose);
        var filePath = Path.Combine("private-test-files", $"{fileId}.pdf");
        var files = new CoreFileOperations();
        files.ExistingFiles.Add(filePath);
        await using var app = await StartApiAsync(db, Mock.Of<IAccountModule>(), files);
        using var client = CreateClient(app, role);
        var url = $"/api/koala/core/editions/{edition.Id}/tasks/file";
        var request = new EditionTaskFileUpserTimeWindoDto(DateTime.UtcNow.Date.AddDays(1), DateTime.UtcNow.Date.AddDays(2));

        using var window = await client.PutAsJsonAsync($"{url}/window-time", request);
        Assert.Equal(expected, window.StatusCode);
        var afterWindow = await db.Editions.AsNoTracking().SingleAsync();
        var allowed = expected == HttpStatusCode.OK;
        Assert.Equal(allowed ? (request.WindowOpen, request.WindowClose) : previousWindow,
            (afterWindow.TaskPdfFileOpen, afterWindow.TaskPdfFileClose));

        using var delete = await client.DeleteAsync(url);
        Assert.Equal(expected, delete.StatusCode);
        var afterDelete = await db.Editions.AsNoTracking().SingleAsync();
        Assert.Equal(allowed ? null : (Guid?)fileId, afterDelete.TaskFileId);
        Assert.Equal(allowed ? new[] { filePath } : [], files.Deletes);
    }

    [Theory]
    [InlineData(null, HttpStatusCode.Unauthorized)]
    [InlineData(RoleNames.NAME_TEAM_CAPTAIN, HttpStatusCode.Forbidden)]
    [InlineData(RoleNames.NAME_ORGANIZATION_REVIEWER, HttpStatusCode.Forbidden)]
    [InlineData(RoleNames.NAME_ORGANIZATION_EDITOR, HttpStatusCode.Forbidden)]
    [InlineData(RoleNames.NAME_ORGANIZATION_RODO_MODERATOR, HttpStatusCode.Forbidden)]
    [InlineData(RoleNames.NAME_ORGANIZATION_ADMIN, HttpStatusCode.OK)]
    public async Task RankingRowUpdate_OnlyAnAdministratorCanChangeCensorship(string? role, HttpStatusCode expected)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        edition.AreRankingsPublic = true;
        var row = AddRankingRow(db, edition.Tier1RankingTotal, "School", "City", 3);
        db.Editions.Add(edition);
        await db.SaveChangesAsync();

        await using var app = await StartApiAsync(db, Mock.Of<IAccountModule>());
        using var caller = CreateClient(app, role);
        var rankingRoot = "/api/koala/core/ranking";
        var update = new RankingDataUpsertDto(row.TeamName, false, 3, 5, row.Version, IsPointsCensored: true);
        using var response = await caller.PutAsJsonAsync($"{rankingRoot}/ranking/{row.RankingId}/ranking-data/{row.Id}", update);
        Assert.Equal(expected, response.StatusCode);

        using var publicClient = app.GetTestClient();
        var result = await publicClient.GetFromJsonAsync<ApiResponseWrapper<List<RankingDataDto>>>(
            $"{rankingRoot}/edition/{edition.Id}/ranking/{row.RankingId}");
        var publicRow = Assert.Single(result!.Data!);
        Assert.Equal(expected == HttpStatusCode.OK, publicRow.IsPointsCensored);
        Assert.Equal(expected == HttpStatusCode.OK ? (int?)null : 3, publicRow.PointsAchived);
    }

    [Theory]
    [InlineData(false, RoleNames.NAME_ORGANIZATION_ADMIN, true)]
    [InlineData(true, RoleNames.NAME_ORGANIZATION_ADMIN, true)]
    [InlineData(false, RoleNames.NAME_ORGANIZATION_EDITOR, false)]
    [InlineData(true, RoleNames.NAME_ORGANIZATION_RODO_MODERATOR, false)]
    [InlineData(false, RoleNames.NAME_TEAM_CAPTAIN, false)]
    [InlineData(true, RoleNames.NAME_TEAM_CAPTAIN, false)]
    [InlineData(false, null, false)]
    [InlineData(true, null, false)]
    public async Task Rankings_EnforcePublicationAndScopeSchoolFiltersToAdministrators(bool total, string? role, bool admin)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var series = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED);
        var ranking = total ? edition.Tier1RankingTotal : series.Tier1Ranking;
        var upper = AddRankingRow(db, ranking, "West School", "Warsaw", 5);
        var lower = AddRankingRow(db, ranking, "East School", "Gdansk", 2);
        db.Etap1Series.Add(series);
        await db.SaveChangesAsync();

        var account = new Mock<IAccountModule>();
        var captainId = Guid.NewGuid();
        account.Setup(a => a.Internal_GetTeamForCaptainAsync(captainId)).ReturnsAsync((_TeamResponseDto?)null);
        await using var app = await StartApiAsync(db, account.Object);
        using var client = CreateClient(app, role, captainId);
        var scope = total ? $"edition/{edition.Id}" : $"etap1series/{series.Id}";
        var path = $"/api/koala/core/ranking/{scope}/ranking/{ranking.RankingId}";
        var query = "?PageNumber=0&PageSize=1&SortBy=schoolName&SchoolName=SCHool&SchoolCity=gdansk";
        using var unpublished = await client.GetAsync(path + query);
        Assert.Equal(admin ? HttpStatusCode.OK : HttpStatusCode.NotFound, unpublished.StatusCode);

        edition.AreRankingsPublic = true;
        series.AreRankingsPublic = true;
        await db.SaveChangesAsync();
        var result = await client.GetFromJsonAsync<ApiResponseWrapper<List<RankingDataDto>>>(path + query);
        Assert.Equal(admin ? lower.Id : upper.Id, Assert.Single(result!.Data!).Id);
        Assert.Equal(new ApiPagination(0, 1, admin ? 1 : 2), result.Pagination);
        using var invalidSort = await client.GetAsync(path + "?SortBy=nonexistent");
        Assert.Equal(HttpStatusCode.BadRequest, invalidSort.StatusCode);
    }

    [Theory]
    [InlineData(CompetitionTiers.TIER_1)]
    [InlineData(CompetitionTiers.TIER_2)]
    public async Task CaptainTasks_FiltersBeforePaginationAndRejectsSubmittingToTheOtherTier(string tier)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_ACTIVE);
        var series = CoreTestDatabase.Series(edition);
        var primary = CoreTestDatabase.Part(CoreTestDatabase.Task(series, true, false, "Primary only"));
        var secondary = CoreTestDatabase.Part(CoreTestDatabase.Task(series, false, true, "Secondary only"));
        var shared = CoreTestDatabase.Part(CoreTestDatabase.Task(series, name: "Shared"));
        var unassigned = CoreTestDatabase.Part(CoreTestDatabase.Task(series, false, false, "Unassigned"));
        db.TaskParts.AddRange(primary, secondary, shared, unassigned);
        await db.SaveChangesAsync();

        var team = new _TeamResponseDto(Guid.NewGuid(), edition.Id, Guid.NewGuid(), Guid.NewGuid(), tier, "Team", MemberCount: 3);
        var account = new Mock<IAccountModule>(MockBehavior.Strict);
        account.Setup(a => a.Internal_GetTeamForCaptainAsync(team.CaptainId)).ReturnsAsync(team);
        account.Setup(a => a.Internal_GetTeamInfo(team.TeamId)).ReturnsAsync(team);
        await using var app = await StartApiAsync(db, account.Object);
        using var publicClient = app.GetTestClient();
        using var captain = CreateClient(app, RoleNames.NAME_TEAM_CAPTAIN, team.CaptainId);
        const string tasks = "/api/koala/core/tasks";
        using var unauthorized = await publicClient.GetAsync($"{tasks}/active/task_items");
        Assert.Equal(HttpStatusCode.Unauthorized, unauthorized.StatusCode);

        var allowed = tier == CompetitionTiers.TIER_1 ? primary : secondary;
        var forbidden = tier == CompetitionTiers.TIER_1 ? secondary : primary;
        var first = await captain.GetFromJsonAsync<ApiResponseWrapper<List<TaskItemDto>>>($"{tasks}/active/task_items?PageNumber=0&PageSize=1");
        var second = await captain.GetFromJsonAsync<ApiResponseWrapper<List<TaskItemDto>>>($"{tasks}/active/task_items?PageNumber=1&PageSize=1");
        Assert.Equal(new ApiPagination(0, 1, 2), first!.Pagination);
        Assert.Equal(new ApiPagination(1, 1, 2), second!.Pagination);
        Assert.Equal(new[] { allowed.TaskItemId, shared.TaskItemId }.Order(), first.Data!.Concat(second.Data!).Select(row => row.Id).Order());

        var url = $"team/{team.TeamId}/etap1series/{series.Id}";
        using var rejected = await captain.PutAsJsonAsync($"{tasks}/{forbidden.Id}/{url}", new UpsertTaskSubmissionDto("answer", 0));
        Assert.Equal(HttpStatusCode.Forbidden, rejected.StatusCode);
        using var accepted = await captain.PutAsJsonAsync($"{tasks}/{allowed.Id}/{url}", new UpsertTaskSubmissionDto("answer", 0));
        Assert.Equal(HttpStatusCode.OK, accepted.StatusCode);
        Assert.Equal(allowed.Id, Assert.Single(db.TaskSubmissions).TaskPartId);
    }

    [Theory]
    [InlineData(null, HttpStatusCode.Unauthorized)]
    [InlineData(RoleNames.NAME_TEAM_CAPTAIN, HttpStatusCode.Forbidden)]
    [InlineData(RoleNames.NAME_ORGANIZATION_REVIEWER, HttpStatusCode.Forbidden)]
    [InlineData(RoleNames.NAME_ORGANIZATION_EDITOR, HttpStatusCode.Forbidden)]
    [InlineData(RoleNames.NAME_ORGANIZATION_RODO_MODERATOR, HttpStatusCode.Forbidden)]
    [InlineData(RoleNames.NAME_ORGANIZATION_ADMIN, HttpStatusCode.OK)]
    public async Task ReviewEndpoints_RequireAnAdministratorAndApplySeriesAndTaskFilters(string? role, HttpStatusCode expected)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_ACTIVE);
        var series = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, expired: true);
        var otherSeries = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, expired: true, name: "Other series");
        var target = CoreTestDatabase.Part(CoreTestDatabase.Task(series, name: "Conflict"));
        var blank = CoreTestDatabase.Part(CoreTestDatabase.Task(series, name: "No answer"));
        var unrelated = CoreTestDatabase.Part(CoreTestDatabase.Task(otherSeries, name: "Other conflict"));
        db.TaskParts.AddRange(target, blank, unrelated);
        var team = new _TeamResponseDto(Guid.NewGuid(), edition.Id, Guid.NewGuid(), Guid.NewGuid(), CompetitionTiers.TIER_1, "Team", MemberCount: 3);
        foreach (var part in new[] { target, unrelated })
        {
            db.TaskSubmissions.Add(new TaskPartSubmission
            {
                TeamId = team.TeamId, TaskPartId = part.Id, Submission = "answer", Version = 1,
                State = TaskSubmissionStates.STATE_CONFLICT, Reviewer1Id = Guid.NewGuid(), Reviewer2Id = Guid.NewGuid(),
                Review1Score = true, Review2Score = false, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow
            });
        }
        await db.SaveChangesAsync();
        var account = new Mock<IAccountModule>(MockBehavior.Strict);
        account.Setup(a => a.Internal_GetTeamInfo(team.TeamId)).ReturnsAsync(team);
        await using var app = await StartApiAsync(db, account.Object);
        using var client = CreateClient(app, role, team.CaptainId);
        const string tasks = "/api/koala/core/tasks";
        var conflicts = $"{tasks}/review-conflicts?etap1SeriesId={series.Id}&PageSize=1";
        var submissions = $"{tasks}/admin/etap1series/{series.Id}/team/{team.TeamId}/submissions";
        using var conflictList = await client.GetAsync(conflicts);
        using var teamList = await client.GetAsync($"{submissions}?taskItemId={target.TaskItemId}&PageSize=1");
        using var correction = await client.PutAsJsonAsync($"{submissions}/{target.Id}/review", new UpdateSubmissionReviewDto(false, 1));
        Assert.Equal(expected, conflictList.StatusCode);
        Assert.Equal(expected, teamList.StatusCode);
        Assert.Equal(expected, correction.StatusCode);
        if (expected != HttpStatusCode.OK)
        {
            Assert.All(db.TaskSubmissions, answer => Assert.Equal(1, answer.Version));
            return;
        }

        foreach (var response in new[] { conflictList, teamList })
        {
            var result = await response.Content.ReadFromJsonAsync<ApiResponseWrapper<List<AdminTaskReviewDto>>>();
            Assert.Equal(target.Id, Assert.Single(result!.Data!).TaskPartId);
            Assert.Equal(new ApiPagination(0, 1, 1), result.Pagination);
        }
        var reviewed = await correction.Content.ReadFromJsonAsync<ApiResponseWrapper<AdminTaskReviewDto>>();
        Assert.Equal(TaskSubmissionStates.STATE_FAIL, reviewed!.Data!.State);
        Assert.False(reviewed.Data.Review1Score);
        Assert.False(reviewed.Data.Review2Score);
        Assert.Equal(2, reviewed.Data.Version);
        var remaining = await client.GetFromJsonAsync<ApiResponseWrapper<List<AdminTaskReviewDto>>>(conflicts);
        Assert.Empty(remaining!.Data!);
    }

    private static RankingData AddRankingRow(CoreDbContext db, Ranking ranking, string school, string city, int points)
    {
        var row = new RankingData
        {
            Id = Guid.NewGuid(), RankingId = ranking.RankingId, Ranking = ranking, TeamName = $"{city} team",
            SchoolName = school, SchoolCity = city, PointsAchived = points, PointsMax = 5, Version = 1,
            CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow
        };
        db.RankingDatas.Add(row);
        return row;
    }

    private static async Task<WebApplication> StartApiAsync(CoreDbContext db, IAccountModule account, CoreFileOperations? files = null)
    {
        var builder = WebApplication.CreateBuilder();
        builder.Logging.ClearProviders();
        builder.WebHost.UseTestServer();
        builder.Services.AddControllers().AddApplicationPart(typeof(RankingController).Assembly);
        builder.Services.AddSingleton(new EditionService(db, account, "private-test-files", files ?? new CoreFileOperations()));
        builder.Services.AddSingleton(new RankingService(db, account));
        builder.Services.AddSingleton(new TaskService(db, account));
        builder.Services.AddProblemDetails();
        builder.Services.AddExceptionHandler<KoalaExceptionHandler>();
        builder.Services.AddDataProtection().UseEphemeralDataProtectionProvider();
        builder.Services.AddAuthentication("Test").AddScheme<AuthenticationSchemeOptions, TestAuthenticationHandler>("Test", _ => { });
        builder.Services.AddAuthorization();

        var app = builder.Build();
        app.UseExceptionHandler();
        app.UseAuthentication();
        app.UseAuthorization();
        app.MapControllers();
        await app.StartAsync();
        return app;
    }

    private static HttpClient CreateClient(WebApplication app, string? role, Guid? userId = null)
    {
        var client = app.GetTestClient();
        if (role != null)
        {
            client.DefaultRequestHeaders.Add("Test-Role", role);
            client.DefaultRequestHeaders.Add("Test-User", (userId ?? Guid.NewGuid()).ToString());
        }
        return client;
    }

    private sealed class TestAuthenticationHandler(IOptionsMonitor<AuthenticationSchemeOptions> options,
        ILoggerFactory logger, UrlEncoder encoder) : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
    {
        protected override Task<AuthenticateResult> HandleAuthenticateAsync()
        {
            if (!Request.Headers.TryGetValue("Test-Role", out var role))
                return Task.FromResult(AuthenticateResult.NoResult());

            var identity = new ClaimsIdentity([new(ClaimTypes.Role, role.ToString()),
                new(ClaimTypes.NameIdentifier, Request.Headers["Test-User"].ToString())], Scheme.Name);
            return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), Scheme.Name)));
        }
    }
}
