using System.Security.Claims;
using koala.src.Modules.Core.Dtos;
using koala.src.Modules.Core.Services;
using koala.src.Shared;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class RankingServiceTests
{
    [Theory]
    [InlineData(false, false)]
    [InlineData(false, true)]
    [InlineData(true, false)]
    [InlineData(true, true)]
    public async Task RankingRows_SortByPointsThenNameThenIdAcrossPageBoundaries(bool total, bool signedIn)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var series = CoreTestDatabase.Series(edition);
        edition.AreRankingsPublic = true;
        series.AreRankingsPublic = true;
        var ranking = total ? edition.Tier1RankingTotal : series.Tier1Ranking;
        var ownerId = total ? edition.Id : series.Id;
        var highest = Row(ranking, "Zulu", 8, 20);
        var alphaFirst = Row(ranking, "Alpha", 7, 9);
        alphaFirst.Id = Guid.Parse("00000000-0000-0000-0000-000000000001");
        alphaFirst.SchoolName = "Example School";
        alphaFirst.SchoolCity = "City";
        var alphaSecond = Row(ranking, "Alpha", 7, 7);
        alphaSecond.Id = Guid.Parse("00000000-0000-0000-0000-000000000002");
        var beta = Row(ranking, "Beta", 7, 9);
        var lowest = Row(ranking, "Aardvark", 2, 2);
        lowest.HasQualifiedToNextEtap = true;
        db.Etap1Series.Add(series);
        db.RankingDatas.AddRange(lowest, alphaSecond, beta, alphaFirst, highest);
        await db.SaveChangesAsync();
        var service = new RankingService(db, null!);
        var caller = signedIn ? CoreTestDatabase.Principal(RoleNames.NAME_TEAM_CAPTAIN) : null;

        var (first, firstPagination) = await ReadRankingPageAsync(service, caller, total, ownerId, ranking.RankingId, new(0, 2));
        var (second, secondPagination) = await ReadRankingPageAsync(service, caller, total, ownerId, ranking.RankingId, new(1, 2));
        var (last, lastPagination) = await ReadRankingPageAsync(service, caller, total, ownerId, ranking.RankingId, new(2, 2));
        var (pastLast, pastLastPagination) = await ReadRankingPageAsync(service, caller, total, ownerId, ranking.RankingId, new(3, 2));

        Assert.Equal(new[] { highest.Id, alphaFirst.Id }, first.Select(row => row.Id));
        Assert.Equal(new[] { alphaSecond.Id, beta.Id }, second.Select(row => row.Id));
        var lastRow = Assert.Single(last);
        Assert.Equal(lowest.Id, lastRow.Id);
        Assert.True(lastRow.HasQualifiedToNextEtap);
        Assert.Empty(pastLast);
        Assert.Equal(new ApiPagination(0, 2, 5), firstPagination);
        Assert.Equal(new ApiPagination(1, 2, 5), secondPagination);
        Assert.Equal(new ApiPagination(2, 2, 5), lastPagination);
        Assert.Equal(new ApiPagination(3, 2, 5), pastLastPagination);
        Assert.Equal((alphaFirst.SchoolName, alphaFirst.SchoolCity), (first[1].SchoolName, first[1].SchoolCity));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task RankingRows_FilterScoresByAuthenticationAndCountOnlyTheRequestedRanking(bool total)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var series = CoreTestDatabase.Series(edition);
        edition.AreRankingsPublic = true;
        series.AreRankingsPublic = true;
        var ranking = total ? edition.Tier2RankingTotal : series.Tier2Ranking;
        var otherTier = total ? edition.Tier1RankingTotal : series.Tier1Ranking;
        var ownerId = total ? edition.Id : series.Id;
        var positive = Row(ranking, "Positive", 3, 5);
        var zero = Row(ranking, "Zero", 0, 5);
        var negative = Row(ranking, "Negative", -1, 5);
        db.Etap1Series.Add(series);
        db.RankingDatas.AddRange(zero, negative, positive, Row(otherTier, "Other tier", 5, 5));
        await db.SaveChangesAsync();
        var service = new RankingService(db, null!);

        var (publicRows, publicPagination) = await ReadRankingPageAsync(service, null, total, ownerId, ranking.RankingId, new(0, 2));

        Assert.Equal(positive.Id, Assert.Single(publicRows).Id);
        Assert.Equal(new ApiPagination(0, 2, 1), publicPagination);
        foreach (var caller in new[] { CoreTestDatabase.Principal(RoleNames.NAME_TEAM_CAPTAIN), CoreTestDatabase.Admin() })
        {
            var (rows, pagination) = await ReadRankingPageAsync(service, caller, total, ownerId, ranking.RankingId, new(0, 2));
            var (next, nextPagination) = await ReadRankingPageAsync(service, caller, total, ownerId, ranking.RankingId, new(1, 2));

            Assert.Equal(new[] { positive.Id, zero.Id }, rows.Select(row => row.Id));
            Assert.Equal(negative.Id, Assert.Single(next).Id);
            Assert.Equal(new ApiPagination(0, 2, 3), pagination);
            Assert.Equal(new ApiPagination(1, 2, 3), nextPagination);
        }
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task RankingCatalogAndRows_UseEachOwnersPublicationState(bool totalPublished)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var series = CoreTestDatabase.Series(edition);
        edition.AreRankingsPublic = totalPublished;
        series.AreRankingsPublic = !totalPublished;
        var totalRow = Row(edition.Tier1RankingTotal, "Total row", 2, 3);
        var seriesRow = Row(series.Tier1Ranking, "Series row", 1, 3);
        db.Etap1Series.Add(series);
        db.RankingDatas.AddRange(totalRow, seriesRow);
        await db.SaveChangesAsync();
        var service = new RankingService(db, null!);
        var captain = CoreTestDatabase.Principal(RoleNames.NAME_TEAM_CAPTAIN);
        var visibleOwner = totalPublished ? edition.Id : series.Id;
        var hiddenOwner = totalPublished ? series.Id : edition.Id;
        var visible = totalPublished ? totalRow : seriesRow;
        var hidden = totalPublished ? seriesRow : totalRow;
        var visibleTier2Id = totalPublished ? edition.Tier2RankingTotalId : series.Tier2RankingId;

        foreach (var caller in new ClaimsPrincipal?[] { null, captain })
        {
            var catalog = await service.GetEditionRankingsAsync(caller!, edition.Id);
            Assert.Equal(new[] { visible.RankingId, visibleTier2Id }.Order(), catalog.Select(ranking => ranking.RankingId).Order());
            Assert.All(catalog, ranking =>
            {
                Assert.True(ranking.IsPublic);
                Assert.Equal(totalPublished ? edition.Id : (Guid?)null, ranking.EditionId);
                Assert.Equal(totalPublished ? (Guid?)null : series.Id, ranking.Etap1SeriesId);
            });
            var (rows, _) = await ReadRankingPageAsync(service, caller, totalPublished, visibleOwner, visible.RankingId, new());
            Assert.Equal(visible.Id, Assert.Single(rows).Id);
            var error = await Assert.ThrowsAsync<KoalaException>(() =>
                ReadRankingPageAsync(service, caller, !totalPublished, hiddenOwner, hidden.RankingId, new()));
            Assert.Equal(KoalaErrorCodes.RankingNotFound, error.ErrorCode);
        }

        var admin = CoreTestDatabase.Admin();
        var adminCatalog = await service.GetEditionRankingsAsync(admin, edition.Id);
        Assert.Equal(4, adminCatalog.Count);
        Assert.False(Assert.Single(adminCatalog, ranking => ranking.RankingId == hidden.RankingId).IsPublic);
        var (hiddenRows, _) = await ReadRankingPageAsync(service, admin, !totalPublished, hiddenOwner, hidden.RankingId, new());
        Assert.Equal(hidden.Id, Assert.Single(hiddenRows).Id);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task RankingRows_RejectAnIdFromAnotherPublishedEditionOrSeries(bool total)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var otherEdition = CoreTestDatabase.Edition();
        var series = CoreTestDatabase.Series(edition);
        var otherSeries = CoreTestDatabase.Series(edition);
        edition.AreRankingsPublic = true;
        otherEdition.AreRankingsPublic = true;
        series.AreRankingsPublic = true;
        otherSeries.AreRankingsPublic = true;
        var ownerId = total ? edition.Id : series.Id;
        var foreignRanking = total ? otherEdition.Tier1RankingTotal : otherSeries.Tier1Ranking;
        db.Editions.Add(otherEdition);
        db.Etap1Series.AddRange(series, otherSeries);
        db.RankingDatas.Add(Row(foreignRanking, "Other ranking row", 2, 3));
        await db.SaveChangesAsync();
        var service = new RankingService(db, null!);

        foreach (var caller in new[] { null, CoreTestDatabase.Admin() })
        {
            var error = await Assert.ThrowsAsync<KoalaException>(() =>
                ReadRankingPageAsync(service, caller, total, ownerId, foreignRanking.RankingId, new()));
            Assert.Equal(KoalaErrorCodes.RankingNotFound, error.ErrorCode);
        }
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task RankingRows_ValidPublishedRankingCanHaveNoVisibleResults(bool total)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var series = CoreTestDatabase.Series(edition);
        edition.AreRankingsPublic = true;
        series.AreRankingsPublic = true;
        var ranking = total ? edition.Tier1RankingTotal : series.Tier1Ranking;
        var ownerId = total ? edition.Id : series.Id;
        db.Etap1Series.Add(series);
        db.RankingDatas.Add(Row(ranking, "No points", 0, 3));
        await db.SaveChangesAsync();
        var service = new RankingService(db, null!);

        var (rows, pagination) = await ReadRankingPageAsync(service, null, total, ownerId, ranking.RankingId, new(0, 5));

        Assert.Empty(rows);
        Assert.Equal(new ApiPagination(0, 5, 0), pagination);
    }

    private static Task<(List<RankingDataDto>, ApiPagination)> ReadRankingPageAsync(RankingService service,
        ClaimsPrincipal? caller, bool total, Guid ownerId, Guid rankingId, RankingDataQueryDto page) => total
        ? service.GetEditionRankingDataAsync(caller!, rankingId, ownerId, page)
        : service.GetEtap1SeriesRankingDataAsync(caller!, rankingId, ownerId, page);
}
