using koala.src.Modules.Core.Services;
using koala.src.Shared;
using koala.src.Shared.Account;
using Microsoft.EntityFrameworkCore;
using Moq;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class RankingServiceTests
{
    [Theory]
    [InlineData("New school", "New city", "New school", "New city")]
    [InlineData(null, null, "Old school", "Old city")]
    [InlineData("Name only", null, "Name only", null)]
    [InlineData(null, "City only", null, "City only")]
    public async Task TotalSnapshot_KeepsSchoolNameAndCityFromTheSameSeries(string? latestSchool, string? latestCity,
        string? expectedSchool, string? expectedCity)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var first = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, name: "First series");
        var second = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, name: "Second series");
        var old = Row(first.Tier1Ranking, "Old team name", 1, 2);
        old.SourceTeamId = Guid.NewGuid();
        old.SchoolName = "Old school";
        old.SchoolCity = "Old city";
        var latest = Row(second.Tier1Ranking, "Current team name", 2, 4);
        latest.SourceTeamId = old.SourceTeamId;
        latest.UpdatedAt = old.UpdatedAt.AddMinutes(1);
        latest.SchoolName = latestSchool;
        latest.SchoolCity = latestCity;
        db.Etap1Series.AddRange(first, second);
        db.RankingDatas.AddRange(old, latest);
        await db.SaveChangesAsync();
        var service = new RankingService(db, Accounts(edition.Id).Object);

        await service.GenereteEditionTotalRanking(CoreTestDatabase.Admin(), edition.Id);

        var total = await db.RankingDatas.AsNoTracking().SingleAsync(row => row.RankingId == edition.Tier1RankingTotalId);
        Assert.Equal(old.SourceTeamId, total.SourceTeamId);
        Assert.Equal(latest.TeamName, total.TeamName);
        Assert.Equal((expectedSchool, expectedCity), (total.SchoolName, total.SchoolCity));
        Assert.Equal((3, 6), (total.PointsAchived, total.PointsMax));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task TotalGeneration_OnlyCombinesRowsFromItsEditionAndTier(bool secondary)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var foreignEdition = CoreTestDatabase.Edition();
        var series = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED);
        var foreignSeries = CoreTestDatabase.Series(foreignEdition, LifecycleStates.STATE_CLOSED);
        var target = Row(secondary ? series.Tier2Ranking : series.Tier1Ranking, "Same team name", 2, 4);
        var otherTier = Row(secondary ? series.Tier1Ranking : series.Tier2Ranking, target.TeamName, 5, 7);
        var foreign = Row(secondary ? foreignSeries.Tier2Ranking : foreignSeries.Tier1Ranking, target.TeamName, 9, 10);
        var foreignTotal = Row(secondary ? foreignEdition.Tier2RankingTotal : foreignEdition.Tier1RankingTotal, target.TeamName, 8, 10);
        var sharedSource = Guid.NewGuid();
        target.SourceTeamId = sharedSource;
        otherTier.SourceTeamId = sharedSource;
        foreign.SourceTeamId = sharedSource;
        foreignTotal.SourceTeamId = sharedSource;
        db.Etap1Series.AddRange(series, foreignSeries);
        db.RankingDatas.AddRange(target, otherTier, foreign, foreignTotal);
        await db.SaveChangesAsync();
        var service = new RankingService(db, Accounts(edition.Id).Object);

        await service.GenereteEditionTotalRanking(CoreTestDatabase.Admin(), edition.Id);

        var rows = await db.RankingDatas.AsNoTracking().ToListAsync();
        var targetTotalId = secondary ? edition.Tier2RankingTotalId : edition.Tier1RankingTotalId;
        var otherTotalId = secondary ? edition.Tier1RankingTotalId : edition.Tier2RankingTotalId;
        var total = Assert.Single(rows, row => row.RankingId == targetTotalId);
        var other = Assert.Single(rows, row => row.RankingId == otherTotalId);
        var preserved = Assert.Single(rows, row => row.RankingId == foreignTotal.RankingId);
        Assert.Equal(sharedSource, total.SourceTeamId);
        Assert.Equal((2, 4), (total.PointsAchived, total.PointsMax));
        Assert.Equal((5, 7), (other.PointsAchived, other.PointsMax));
        Assert.Equal(foreignTotal.Id, preserved.Id);
        Assert.Equal((8, 10), (preserved.PointsAchived, preserved.PointsMax));
    }

    public enum TotalSourceCondition
    {
        MissingEdition,
        NoSeries,
        OneActiveSeries,
        OneInactiveSeries
    }

    [Theory]
    [InlineData(TotalSourceCondition.MissingEdition, KoalaErrorCodes.EditionNotFound)]
    [InlineData(TotalSourceCondition.NoSeries, KoalaErrorCodes.Etap1SeriesNotFound)]
    [InlineData(TotalSourceCondition.OneActiveSeries, KoalaErrorCodes.Conflict)]
    [InlineData(TotalSourceCondition.OneInactiveSeries, KoalaErrorCodes.Conflict)]
    public async Task TotalGeneration_InvalidSourcesLeaveTheExistingTotalIntact(TotalSourceCondition condition,
        string expectedError)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var existing = Row(edition.Tier1RankingTotal, "Existing total", 8, 9);
        existing.Version = 3;
        db.Editions.Add(edition);
        db.RankingDatas.Add(existing);
        if (condition is TotalSourceCondition.OneActiveSeries or TotalSourceCondition.OneInactiveSeries)
        {
            var finished = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED);
            var unfinishedState = condition == TotalSourceCondition.OneActiveSeries
                ? LifecycleStates.STATE_ACTIVE : LifecycleStates.STATE_INACTIVE;
            db.Etap1Series.AddRange(finished, CoreTestDatabase.Series(edition, unfinishedState));
            db.RankingDatas.Add(Row(finished.Tier1Ranking, "New score from completed series", 3, 4));
        }
        await db.SaveChangesAsync();
        var targetId = condition == TotalSourceCondition.MissingEdition ? Guid.NewGuid() : edition.Id;
        var service = new RankingService(db, null!);

        var error = await Assert.ThrowsAsync<KoalaException>(() => service.GenereteEditionTotalRanking(CoreTestDatabase.Admin(), targetId));

        Assert.Equal(expectedError, error.ErrorCode);
        var preserved = await db.RankingDatas.AsNoTracking().SingleAsync(row => row.RankingId == edition.Tier1RankingTotalId);
        Assert.Equal(existing.Id, preserved.Id);
        Assert.Equal(existing.TeamName, preserved.TeamName);
        Assert.Equal((8, 9, 3), (preserved.PointsAchived, preserved.PointsMax, preserved.Version));
    }

    [Theory]
    [InlineData(false, false)]
    [InlineData(false, true)]
    [InlineData(true, false)]
    [InlineData(true, true)]
    public async Task ArchivedRanking_RecomputingTotalAfterClosureKeepsPublicResultsAndClearedLinks(bool total, bool secondary)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_ACTIVE);
        edition.AreRankingsPublic = true;
        var first = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, name: "First series");
        var second = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, name: "Second series");
        first.AreRankingsPublic = true;
        second.AreRankingsPublic = true;
        var primarySource = Guid.NewGuid();
        var secondarySource = Guid.NewGuid();
        db.Etap1Series.AddRange(first, second);
        foreach (var (series, points, max) in new[] { (first, 1, 2), (second, 2, 3) })
        {
            var primaryRow = Row(series.Tier1Ranking, "Primary team", points, max);
            primaryRow.SourceTeamId = primarySource;
            primaryRow.SchoolName = "Primary School";
            primaryRow.SchoolCity = "Primary City";
            var secondaryRow = Row(series.Tier2Ranking, "Secondary team", points, max);
            secondaryRow.SourceTeamId = secondarySource;
            secondaryRow.SchoolName = "Secondary School";
            secondaryRow.SchoolCity = "Secondary City";
            db.RankingDatas.AddRange(primaryRow, secondaryRow);
        }
        await db.SaveChangesAsync();
        var account = new Mock<IAccountModule>(MockBehavior.Strict);
        account.Setup(module => module.Internal_GetTeamsForEditionAsync(edition.Id)).ReturnsAsync([]);
        account.Setup(module => module.Internal_DeleteUserAndTeamDataAfterEditionCloses(edition.Id)).Returns(Task.CompletedTask);
        var service = new RankingService(db, account.Object);
        var editionService = new EditionService(db, account.Object, string.Empty);
        var admin = CoreTestDatabase.Admin();
        await service.GenereteEditionTotalRanking(admin, edition.Id);
        Assert.Equal(6, await db.RankingDatas.CountAsync(row => row.SourceTeamId != null));

        var closed = await editionService.EditionCloseAsync(admin, edition.Id);

        Assert.Equal(LifecycleStates.STATE_CLOSED, closed.State);
        Assert.False(await db.RankingDatas.AnyAsync(row => row.SourceTeamId != null));
        await service.GenereteEditionTotalRanking(admin, edition.Id);

        var ranking = (total, secondary) switch
        {
            (true, true) => edition.Tier2RankingTotal,
            (true, false) => edition.Tier1RankingTotal,
            (false, true) => first.Tier2Ranking,
            _ => first.Tier1Ranking
        };
        var ownerId = total ? edition.Id : first.Id;
        var (visible, pagination) = await ReadRankingPageAsync(service, null, total, ownerId, ranking.RankingId, new());
        var archived = Assert.Single(visible);
        Assert.Equal(1, pagination.TotalNumber);
        Assert.Equal(total ? (3, 5) : (1, 2), (archived.PointsAchived, archived.PointsMax));
        Assert.Equal(secondary ? "Secondary team" : "Primary team", archived.TeamName);
        Assert.Equal(secondary ? "Secondary School" : "Primary School", archived.SchoolName);
        Assert.Equal(secondary ? "Secondary City" : "Primary City", archived.SchoolCity);
        Assert.Equal(6, await db.RankingDatas.CountAsync());
        Assert.False(await db.RankingDatas.AnyAsync(row => row.SourceTeamId != null));
        account.Verify(module => module.Internal_DeleteUserAndTeamDataAfterEditionCloses(edition.Id), Times.Once);
        account.Verify(module => module.Internal_GetTeamsForEditionAsync(edition.Id), Times.Once);
    }
}
