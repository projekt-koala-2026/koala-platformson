using System.Net.Http.Json;
using System.Security.Claims;
using koala.src.Modules.Core.Controllers;
using koala.src.Modules.Core.Dtos;
using koala.src.Modules.Core.Services;
using koala.src.Shared;
using koala.src.Shared.Account;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Moq;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class RankingServiceTests
{
    [Fact]
    public async Task RankingEndpoint_BindsSchoolQueryAndSerializesCensoredPoints()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        edition.AreRankingsPublic = true;
        var ranking = edition.Tier1RankingTotal;
        var censored = Row(ranking, "Censored team", 9, 10);
        censored.SchoolCity = "Warsaw";
        censored.IsPointsCensored = true;
        var visible = Row(ranking, "Visible team", 3, 10);
        visible.SchoolCity = "Cracow";
        db.Editions.Add(edition);
        db.RankingDatas.AddRange(censored, visible);
        await db.SaveChangesAsync();

        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        builder.Services.AddSingleton(new RankingService(db, null!));
        builder.Services.AddControllers().AddApplicationPart(typeof(RankingController).Assembly);
        await using var app = builder.Build();
        app.Use(async (context, next) =>
        {
            if (context.Request.Headers.ContainsKey("Test-Admin"))
                context.User = CoreTestDatabase.Admin();
            await next(context);
        });
        app.MapControllers();
        await app.StartAsync();
        using var client = app.GetTestClient();
        var path = $"/api/koala/core/ranking/edition/{edition.Id}/ranking/{ranking.RankingId}";
        var query = "?PageNumber=0&PageSize=1&SortBy=schoolCity&SchoolCity=crac";
        var publicResult = await client.GetFromJsonAsync<ApiResponseWrapper<List<RankingDataDto>>>(path + query);
        var publicRow = Assert.Single(publicResult!.Data!);
        Assert.Equal(censored.Id, publicRow.Id);
        Assert.Null(publicRow.PointsAchived);
        Assert.True(publicRow.IsPointsCensored);
        Assert.Equal(new ApiPagination(0, 1, 2), publicResult.Pagination);

        client.DefaultRequestHeaders.Add("Test-Admin", "true");
        var result = await client.GetFromJsonAsync<ApiResponseWrapper<List<RankingDataDto>>>(path + query);
        Assert.Equal(visible.Id, Assert.Single(result!.Data!).Id);
        Assert.Equal(new ApiPagination(0, 1, 1), result.Pagination);
    }

    [Theory]
    [InlineData(false, RankingDataSortBy.SchoolName, false)]
    [InlineData(false, RankingDataSortBy.SchoolName, true)]
    [InlineData(false, RankingDataSortBy.SchoolCity, false)]
    [InlineData(false, RankingDataSortBy.SchoolCity, true)]
    [InlineData(true, RankingDataSortBy.SchoolName, false)]
    [InlineData(true, RankingDataSortBy.SchoolName, true)]
    [InlineData(true, RankingDataSortBy.SchoolCity, false)]
    [InlineData(true, RankingDataSortBy.SchoolCity, true)]
    public async Task AdminRanking_AppliesSchoolSortingAndFiltersAcrossPages(bool total, RankingDataSortBy field, bool descending)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var series = CoreTestDatabase.Series(edition);
        var ranking = total ? edition.Tier1RankingTotal : series.Tier1Ranking;
        var ownerId = total ? edition.Id : series.Id;
        var alpha = Row(ranking, "Alpha team", 9, 10);
        alpha.SchoolName = "Alpha School";
        alpha.SchoolCity = "South City";
        var beta = Row(ranking, "Beta team", 1, 10);
        beta.SchoolName = "Beta School";
        beta.SchoolCity = "North City";
        var missing = Row(ranking, "Unknown school", 10, 10);
        db.Etap1Series.Add(series);
        db.RankingDatas.AddRange(missing, beta, alpha);
        await db.SaveChangesAsync();
        var service = new RankingService(db, null!);
        var caller = CoreTestDatabase.Admin();
        var query = new RankingDataQueryDto(PageSize: 1, SortBy: field, SortDescending: descending);

        var (first, firstPage) = await ReadRankingPageAsync(service, caller, total, ownerId, ranking.RankingId, query);
        var (second, secondPage) = await ReadRankingPageAsync(service, caller, total, ownerId, ranking.RankingId, query with { PageNumber = 1 });
        var (last, lastPage) = await ReadRankingPageAsync(service, caller, total, ownerId, ranking.RankingId, query with { PageNumber = 2 });
        bool alphaFirst = (field == RankingDataSortBy.SchoolName) != descending;
        Assert.Equal(alphaFirst ? alpha.Id : beta.Id, Assert.Single(first).Id);
        Assert.Equal(alphaFirst ? beta.Id : alpha.Id, Assert.Single(second).Id);
        Assert.Equal(missing.Id, Assert.Single(last).Id);
        Assert.Equal(new ApiPagination(0, 1, 3), firstPage);
        Assert.Equal(new ApiPagination(1, 1, 3), secondPage);
        Assert.Equal(new ApiPagination(2, 1, 3), lastPage);

        var filter = query with { SchoolName = " sCHooL ", SchoolCity = " nOrTh " };
        var (filtered, filteredPage) = await ReadRankingPageAsync(service, caller, total, ownerId, ranking.RankingId, filter);
        Assert.Equal(beta.Id, Assert.Single(filtered).Id);
        Assert.Equal(new ApiPagination(0, 1, 1), filteredPage);
    }

    [Theory]
    [InlineData(false, false)]
    [InlineData(false, true)]
    [InlineData(true, false)]
    [InlineData(true, true)]
    public async Task RankingVisibility_ShowsOnlyTheCaptainsOwnTeamIdAndMasksCensoredPoints(bool total, bool otherEdition)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var series = CoreTestDatabase.Series(edition);
        edition.AreRankingsPublic = true;
        series.AreRankingsPublic = true;
        var ranking = total ? edition.Tier2RankingTotal : series.Tier2Ranking;
        var ownerId = total ? edition.Id : series.Id;
        var team = Team(otherEdition ? Guid.NewGuid() : edition.Id, CompetitionTiers.TIER_2, "Current name");
        var own = Row(ranking, "Older name", 8, 10);
        own.SourceTeamId = team.TeamId;
        own.IsPointsCensored = true;
        own.SchoolName = "Zulu";
        var opponent = Row(ranking, "Opponent", 4, 10);
        opponent.SchoolName = "Alpha";
        opponent.SourceTeamId = Guid.NewGuid();
        var zero = Row(ranking, "Zero points", 0, 10);
        zero.SourceTeamId = Guid.NewGuid();
        db.Etap1Series.Add(series);
        db.RankingDatas.AddRange(own, opponent, zero);
        await db.SaveChangesAsync();

        var captain = CoreTestDatabase.Principal(RoleNames.NAME_TEAM_CAPTAIN);
        ((ClaimsIdentity)captain.Identity!).AddClaim(new(ClaimTypes.NameIdentifier, team.CaptainId.ToString()));
        var account = new Mock<IAccountModule>(MockBehavior.Strict);
        account.Setup(a => a.Internal_GetTeamForCaptainAsync(team.CaptainId)).ReturnsAsync(team);
        var service = new RankingService(db, account.Object);
        var query = new RankingDataQueryDto(SortBy: RankingDataSortBy.SchoolName, SchoolName: "Alpha");
        var (captainRows, captainPage) = await ReadRankingPageAsync(service, captain, total, ownerId, ranking.RankingId, query);
        var (publicRows, publicPage) = await ReadRankingPageAsync(service, null, total, ownerId, ranking.RankingId, query);
        var (adminRows, _) = await ReadRankingPageAsync(service, CoreTestDatabase.Admin(), total, ownerId, ranking.RankingId, new());

        Assert.Equal(new[] { own.Id, opponent.Id, zero.Id }, captainRows.Select(row => row.Id));
        Assert.Equal(new[] { own.Id, opponent.Id }, publicRows.Select(row => row.Id));
        Assert.Equal(3, captainPage.TotalNumber);
        Assert.Equal(2, publicPage.TotalNumber);
        Assert.All(publicRows, row => Assert.Null(row.TeamId));
        Assert.Equal(otherEdition ? null : team.TeamId, captainRows[0].TeamId);
        Assert.All(captainRows.Skip(1), row => Assert.Null(row.TeamId));
        Assert.True(captainRows[0].IsPointsCensored);
        Assert.True(publicRows[0].IsPointsCensored);
        Assert.Null(captainRows[0].PointsAchived);
        Assert.Null(publicRows[0].PointsAchived);
        Assert.Equal(4, captainRows[1].PointsAchived);
        Assert.Equal(8, adminRows[0].PointsAchived);
        Assert.True(adminRows[0].IsPointsCensored);
    }

    [Fact]
    public async Task AdminCensorship_SurvivesRegenerationAndCanBeRemovedExplicitly()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_ACTIVE);
        var series = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, expired: true);
        var part = CoreTestDatabase.Part(CoreTestDatabase.Task(series));
        var team = Team(edition.Id, CompetitionTiers.TIER_1, "Renamed team");
        var old = Row(series.Tier1Ranking, "Historical name", 1, 1);
        old.SourceTeamId = team.TeamId;
        var oldTotal = Row(edition.Tier1RankingTotal, "Historical name", 1, 1);
        oldTotal.SourceTeamId = team.TeamId;
        db.TaskParts.Add(part);
        db.TaskSubmissions.Add(Reviewed(part, team.TeamId, true));
        db.RankingDatas.AddRange(old, oldTotal);
        await db.SaveChangesAsync();
        var service = new RankingService(db, Accounts(edition.Id, team).Object);
        var admin = CoreTestDatabase.Admin();

        foreach (var row in new[] { old, oldTotal })
        {
            var censored = await service.UpsertRankingDataAsync(admin, row.RankingId, row.Id,
                new(row.TeamName, false, 1, 1, row.Version, IsPointsCensored: true));
            Assert.True(censored.IsPointsCensored);
        }
        await service.CreateRankingsFromEtap1SeriesAsync(admin, edition.Id, series.Id);
        await service.GenereteEditionTotalRanking(admin, edition.Id);

        var regenerated = await db.RankingDatas.AsNoTracking().ToListAsync();
        Assert.Equal(2, regenerated.Count);
        foreach (var row in regenerated)
        {
            Assert.Equal(team.Name, row.TeamName);
            Assert.True(row.IsPointsCensored);
            var edit = await service.UpsertRankingDataAsync(admin, row.RankingId, row.Id,
                new(row.TeamName, false, 1, 1, row.Version));
            Assert.True(edit.IsPointsCensored);
            var uncensored = await service.UpsertRankingDataAsync(admin, row.RankingId, row.Id,
                new(row.TeamName, false, 1, 1, edit.Version, IsPointsCensored: false));
            Assert.False(uncensored.IsPointsCensored);
        }
    }
}
