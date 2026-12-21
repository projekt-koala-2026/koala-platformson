using System.Security.Claims;
using koala.src.Modules.Core.Dtos;
using koala.src.Modules.Core.Services;
using koala.src.Shared;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class RankingServiceTests
{
    [Theory]
    [InlineData("generate")]
    [InlineData("total")]
    [InlineData("publishSeries")]
    [InlineData("hideSeries")]
    [InlineData("publishTotal")]
    [InlineData("hideTotal")]
    [InlineData("upsert")]
    [InlineData("delete")]
    public async Task RankingMutations_RequireAdminBeforeAccessingDatabase(string operation)
    {
        await using var db = CoreTestDatabase.Create();
        var service = new RankingService(db, null!);
        foreach (var caller in new ClaimsPrincipal?[] { null, CoreTestDatabase.Principal(RoleNames.NAME_ORGANIZATION_EDITOR), CoreTestDatabase.Principal(RoleNames.NAME_ORGANIZATION_REVIEWER) })
        {
            var id = Guid.NewGuid();
            var error = await Assert.ThrowsAsync<KoalaException>(() => operation switch
            {
                "generate" => service.CreateRankingsFromEtap1SeriesAsync(caller!, id, id),
                "total" => service.GenereteEditionTotalRanking(caller!, id),
                "publishSeries" => service.MakeSeriesRankingPublicAsync(caller!, id),
                "hideSeries" => service.MakeSeriesRankingNotPublicAsync(caller!, id),
                "publishTotal" => service.MakeTotalRankingPublicAsync(caller!, id),
                "hideTotal" => service.MakeTotalRankingNotPublicAsync(caller!, id),
                "upsert" => service.UpsertRankingDataAsync(caller!, id, id, new("Team", false, 1, 1, null)),
                _ => service.DeleteRankingDataAsync(caller!, id, id)
            });
            Assert.Equal(caller == null ? KoalaErrorCodes.Unauthenticated : KoalaErrorCodes.Forbidden, error.ErrorCode);
        }
        Assert.Empty(db.RankingDatas);
    }

    [Theory]
    [InlineData("unassigned")]
    [InlineData("one reviewer")]
    [InlineData("same reviewer")]
    [InlineData("missing score")]
    [InlineData("conflict")]
    public async Task GenerateSeries_RejectsIncompleteReviewsWithoutReplacingRows(string invalid)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var series = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, true);
        var part = CoreTestDatabase.Part(CoreTestDatabase.Task(series));
        var submission = Reviewed(part, Guid.NewGuid(), true);
        switch (invalid)
        {
            case "unassigned": submission.Reviewer1Id = null; submission.Reviewer2Id = null; break;
            case "one reviewer": submission.Reviewer2Id = null; break;
            case "same reviewer": submission.Reviewer2Id = submission.Reviewer1Id; break;
            case "missing score": submission.Review2Score = null; break;
            case "conflict": submission.Review2Score = false; break;
        }
        db.TaskSubmissions.Add(submission);
        var preserved = Row(series.Tier1Ranking, "Manual", 1, 1);
        db.RankingDatas.Add(preserved);
        await db.SaveChangesAsync();
        var error = await Assert.ThrowsAsync<KoalaException>(() => new RankingService(db, null!)
            .CreateRankingsFromEtap1SeriesAsync(CoreTestDatabase.Admin(), edition.Id, series.Id));
        Assert.Equal(KoalaErrorCodes.Conflict, error.ErrorCode);
        Assert.Equal(preserved.Id, Assert.Single(db.RankingDatas).Id);
    }

    [Theory]
    [InlineData(LifecycleStates.STATE_INACTIVE)]
    [InlineData(LifecycleStates.STATE_ACTIVE)]
    public async Task GenerateRankings_RequiresEveryRelevantSeriesClosed(string state)
    {
        await using var db = CoreTestDatabase.Create();
        var series = CoreTestDatabase.Series(CoreTestDatabase.Edition(), state);
        db.Etap1Series.Add(series);
        await db.SaveChangesAsync();
        var service = new RankingService(db, null!);
        var seriesError = await Assert.ThrowsAsync<KoalaException>(() => service.CreateRankingsFromEtap1SeriesAsync(CoreTestDatabase.Admin(), series.EditionId, series.Id));
        var totalError = await Assert.ThrowsAsync<KoalaException>(() => service.GenereteEditionTotalRanking(CoreTestDatabase.Admin(), series.EditionId));
        Assert.Equal(KoalaErrorCodes.Conflict, seriesError.ErrorCode);
        Assert.Equal(KoalaErrorCodes.Conflict, totalError.ErrorCode);
    }

    [Theory]
    [InlineData("noTeams")]
    [InlineData("invalidTier")]
    [InlineData("noParts")]
    [InlineData("noPrimaryTasks")]
    [InlineData("noSecondaryTasks")]
    public async Task GenerateSeries_RejectsInvalidSourceData(string invalid)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var series = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, true);
        var task = CoreTestDatabase.Task(series, primary: invalid != "noPrimaryTasks", secondary: invalid != "noSecondaryTasks");
        db.TaskItems.Add(task);
        if (invalid != "noParts") db.TaskParts.Add(CoreTestDatabase.Part(task));
        await db.SaveChangesAsync();
        var teams = invalid == "noTeams" ? Array.Empty<koala.src.Shared.Account._TeamResponseDto>()
            : new[] { Team(edition.Id, invalid == "invalidTier" ? "UNKNOWN" : CompetitionTiers.TIER_1, "Team") };
        var error = await Assert.ThrowsAsync<KoalaException>(() => new RankingService(db, Accounts(edition.Id, teams).Object)
            .CreateRankingsFromEtap1SeriesAsync(CoreTestDatabase.Admin(), edition.Id, series.Id));
        var expectedError = invalid is "noPrimaryTasks" or "noSecondaryTasks"
            ? KoalaErrorCodes.TaskNotFound : KoalaErrorCodes.Conflict;
        Assert.Equal(expectedError, error.ErrorCode);
        Assert.Empty(db.RankingDatas);
    }

    [Theory]
    [InlineData(null)]
    [InlineData(0)]
    [InlineData(2)]
    public async Task ManualEdit_RequiresCurrentRowVersion(int? version)
    {
        await using var db = CoreTestDatabase.Create();
        var ranking = CoreTestDatabase.Ranking();
        var row = Row(ranking, "Original", 1, 2);
        db.RankingDatas.Add(row);
        await db.SaveChangesAsync();
        var error = await Assert.ThrowsAsync<KoalaException>(() => new RankingService(db, null!).UpsertRankingDataAsync(
            CoreTestDatabase.Admin(), ranking.RankingId, row.Id, new("Changed", true, 2, 2, version)));
        Assert.Equal(version == null ? KoalaErrorCodes.BadRequest : KoalaErrorCodes.ResourceVersionConflict, error.ErrorCode);
        Assert.Equal("Original", row.TeamName);
        Assert.Equal(1, row.Version);
    }

    [Fact]
    public async Task PublicReads_RejectHiddenOrForeignRankingAndDeleteHonorsOwnership()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        var series = CoreTestDatabase.Series(edition);
        var row = Row(series.Tier1Ranking, "Team", 1, 1);
        db.Etap1Series.Add(series);
        db.RankingDatas.Add(row);
        await db.SaveChangesAsync();
        var service = new RankingService(db, null!);
        var hidden = await Assert.ThrowsAsync<KoalaException>(() => service.GetEtap1SeriesRankingDataAsync(null!, series.Tier1RankingId, series.Id, new()));
        var foreign = await Assert.ThrowsAsync<KoalaException>(() => service.GetEditionRankingDataAsync(CoreTestDatabase.Admin(), series.Tier1RankingId, edition.Id, new()));
        var deletion = await Assert.ThrowsAsync<KoalaException>(() => service.DeleteRankingDataAsync(CoreTestDatabase.Admin(), series.Tier2RankingId, row.Id));
        Assert.Equal(KoalaErrorCodes.RankingNotFound, hidden.ErrorCode);
        Assert.Equal(KoalaErrorCodes.RankingNotFound, foreign.ErrorCode);
        Assert.Equal(KoalaErrorCodes.RankingDataNotFound, deletion.ErrorCode);
        Assert.Single(db.RankingDatas);
    }
}
