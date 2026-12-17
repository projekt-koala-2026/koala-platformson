using koala.src.Modules.Core.Data;
using koala.src.Modules.Core.Dtos;
using koala.src.Modules.Core.Entities;
using koala.src.Modules.Core.Services;
using koala.src.Shared;
using koala.src.Shared.Account;
using Microsoft.EntityFrameworkCore;
using Moq;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class RankingServiceTests
{
    [Fact]
    public async Task GenerateSeriesRanking_AwardsOnePointOnlyWhenEveryPartIsCorrect()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var series = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, true);
        var common = CoreTestDatabase.Task(series, true, false);
        var first = CoreTestDatabase.Part(common, "a");
        var second = CoreTestDatabase.Part(common, "b");
        var secondary = CoreTestDatabase.Task(series, false, true, "Secondary task");
        var third = CoreTestDatabase.Part(secondary);
        var primaryTeam = Team(edition.Id, CompetitionTiers.TIER_1, "Primary");
        var secondaryTeam = Team(edition.Id, CompetitionTiers.TIER_2, "Secondary");
        var noAnswers = Team(edition.Id, CompetitionTiers.TIER_1, "No answers");
        db.TaskParts.AddRange(first, second, third);
        db.TaskSubmissions.AddRange(Reviewed(first, primaryTeam.TeamId, true), Reviewed(second, primaryTeam.TeamId, false),
            Reviewed(first, secondaryTeam.TeamId, true), Reviewed(second, secondaryTeam.TeamId, true),
            Reviewed(third, secondaryTeam.TeamId, true));
        await db.SaveChangesAsync();
        var account = Accounts(edition.Id, primaryTeam, secondaryTeam, noAnswers);

        await new RankingService(db, account.Object).CreateRankingsFromEtap1SeriesAsync(CoreTestDatabase.Admin(), edition.Id, series.Id);
        db.ChangeTracker.Clear();
        var primaryRows = await db.RankingDatas.Where(r => r.RankingId == series.Tier1RankingId).ToListAsync();
        Assert.Equal(2, primaryRows.Count);
        Assert.All(primaryRows, r => { Assert.Equal(0, r.PointsAchived); Assert.Equal(1, r.PointsMax); });
        var secondaryRow = await db.RankingDatas.SingleAsync(r => r.RankingId == series.Tier2RankingId);
        Assert.Equal(2, secondaryRow.PointsAchived);
        Assert.Equal(2, secondaryRow.PointsMax);
        Assert.False(series.AreRankingsPublic);
        Assert.Equal(4, await db.Rankings.CountAsync());
    }

    [Fact]
    public async Task GenerateSeriesRanking_ReplacesOnlyRowsOwnedByThatSeries()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var series = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, true);
        db.TaskParts.Add(CoreTestDatabase.Part(CoreTestDatabase.Task(series)));
        var preserved = Row(edition.Tier1RankingTotal, "Manual total", 8, 10);
        db.RankingDatas.AddRange(preserved, Row(series.Tier1Ranking, "Old team", 9, 10));
        await db.SaveChangesAsync();
        var service = new RankingService(db, Accounts(edition.Id, Team(edition.Id, CompetitionTiers.TIER_1, "New team")).Object);

        await service.CreateRankingsFromEtap1SeriesAsync(CoreTestDatabase.Admin(), edition.Id, series.Id);
        await service.CreateRankingsFromEtap1SeriesAsync(CoreTestDatabase.Admin(), edition.Id, series.Id);

        Assert.Equal(2, await db.RankingDatas.CountAsync());
        Assert.True(await db.RankingDatas.AnyAsync(r => r.Id == preserved.Id));
        Assert.Equal("New team", (await db.RankingDatas.SingleAsync(r => r.RankingId == series.Tier1RankingId)).TeamName);
    }

    [Fact]
    public async Task GenerateTotal_SumsSeriesByTeamNameAndKeepsTiersSeparate()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var first = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, true, "First");
        var second = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, true, "Second");
        db.Etap1Series.AddRange(first, second);
        db.RankingDatas.AddRange(Row(first.Tier1Ranking, "Same name", 2, 3), Row(second.Tier1Ranking, "Same name", 3, 5),
            Row(first.Tier2Ranking, "Same name", 2, 4), Row(second.Tier2Ranking, "Same name", 4, 6),
            Row(edition.Tier1RankingTotal, "Stale", 99, 99), Row(edition.Tier2RankingTotal, "Stale", 99, 99));
        await db.SaveChangesAsync();
        var service = new RankingService(db, null!);

        await service.GenereteEditionTotalRanking(CoreTestDatabase.Admin(), edition.Id);
        await service.GenereteEditionTotalRanking(CoreTestDatabase.Admin(), edition.Id);

        var primary = await db.RankingDatas.SingleAsync(r => r.RankingId == edition.Tier1RankingTotalId);
        Assert.Equal("Same name", primary.TeamName);
        Assert.Equal(5, primary.PointsAchived);
        Assert.Equal(8, primary.PointsMax);
        var secondary = await db.RankingDatas.SingleAsync(r => r.RankingId == edition.Tier2RankingTotalId);
        Assert.Equal("Same name", secondary.TeamName);
        Assert.Equal(6, secondary.PointsAchived);
        Assert.Equal(10, secondary.PointsMax);
        Assert.Equal(6, await db.RankingDatas.CountAsync());
    }

    [Fact]
    public async Task PublishAndUnpublish_ControlPublicCatalogForSeriesAndTotals()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        var series = CoreTestDatabase.Series(edition);
        db.Etap1Series.Add(series);
        await db.SaveChangesAsync();
        var service = new RankingService(db, null!);
        Assert.Equal(4, (await service.GetEditionRankingsAsync(CoreTestDatabase.Admin(), edition.Id)).Count);
        Assert.Empty(await service.GetEditionRankingsAsync(null!, edition.Id));

        await service.MakeSeriesRankingPublicAsync(CoreTestDatabase.Admin(), series.Id);
        var catalog = await service.GetEditionRankingsAsync(null!, edition.Id);
        Assert.Equal(2, catalog.Count);
        Assert.All(catalog, r => Assert.Equal(series.Id, r.Etap1SeriesId));
        await service.MakeTotalRankingPublicAsync(CoreTestDatabase.Admin(), edition.Id);
        Assert.Equal(4, (await service.GetEditionRankingsAsync(null!, edition.Id)).Count);
        await service.MakeSeriesRankingNotPublicAsync(CoreTestDatabase.Admin(), series.Id);
        await service.MakeTotalRankingNotPublicAsync(CoreTestDatabase.Admin(), edition.Id);
        Assert.Empty(await service.GetEditionRankingsAsync(null!, edition.Id));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task PublicRows_FilterZeroScoresBeforePaginationAndSortTies(bool total)
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        var series = CoreTestDatabase.Series(edition);
        series.AreRankingsPublic = true;
        edition.AreRankingsPublic = true;
        db.Etap1Series.Add(series);
        var ranking = total ? edition.Tier1RankingTotal : series.Tier1Ranking;
        db.RankingDatas.AddRange(Row(ranking, "Beta", 2, 3), Row(ranking, "Alpha", 2, 3), Row(ranking, "Zero", 0, 3));
        await db.SaveChangesAsync();
        var service = new RankingService(db, null!);
        var page = new PageQueryDto { PageNumber = 0, PageSize = 1 };
        var (rows, pagination) = total
            ? await service.GetEditionRankingDataAsync(null!, ranking.RankingId, edition.Id, page)
            : await service.GetEtap1SeriesRankingDataAsync(null!, ranking.RankingId, series.Id, page);
        Assert.Equal("Alpha", Assert.Single(rows).TeamName);
        Assert.Equal(2, pagination.TotalNumber);
        var (_, adminPagination) = total
            ? await service.GetEditionRankingDataAsync(CoreTestDatabase.Admin(), ranking.RankingId, edition.Id, page)
            : await service.GetEtap1SeriesRankingDataAsync(CoreTestDatabase.Admin(), ranking.RankingId, series.Id, page);
        Assert.Equal(3, adminPagination.TotalNumber);
    }

    [Fact]
    public async Task ManualRows_CreateUpdateQualificationAndDeleteWithoutReplacingHeader()
    {
        await using var db = CoreTestDatabase.Create();
        var ranking = CoreTestDatabase.Ranking();
        db.Rankings.Add(ranking);
        await db.SaveChangesAsync();
        var service = new RankingService(db, null!);
        var created = await service.UpsertRankingDataAsync(CoreTestDatabase.Admin(), ranking.RankingId, Guid.NewGuid(), new("Team", false, 1, 3, null));
        var updated = await service.UpsertRankingDataAsync(CoreTestDatabase.Admin(), ranking.RankingId, created.Id, new("Edited", true, 2, 3, created.Version));
        Assert.Equal(created.Id, updated.Id);
        Assert.Equal(2, updated.Version);
        Assert.True(updated.HasQualifiedToNextEtap);
        Assert.Equal(2, updated.PointsAchived);
        await service.DeleteRankingDataAsync(CoreTestDatabase.Admin(), ranking.RankingId, created.Id);
        Assert.Empty(db.RankingDatas);
        Assert.Single(db.Rankings);
    }

}
