using koala.src.Modules.Core.Dtos;
using koala.src.Modules.Core.Services;
using koala.src.Shared;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class RankingServiceTests
{
    [Theory]
    [InlineData(false, false)]
    [InlineData(false, true)]
    [InlineData(true, false)]
    [InlineData(true, true)]
    public async Task Publication_RepeatingTheRequestChangesOnlyTheTargetSection(bool total, bool publish)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var series = CoreTestDatabase.Series(edition, name: "Target series");
        var sibling = CoreTestDatabase.Series(edition, name: "Sibling series");
        var foreignEdition = CoreTestDatabase.Edition();
        edition.AreRankingsPublic = !publish;
        series.AreRankingsPublic = !publish;
        sibling.AreRankingsPublic = !publish;
        foreignEdition.AreRankingsPublic = !publish;
        var ranking = total ? edition.Tier1RankingTotal : series.Tier1Ranking;
        var ownerId = total ? edition.Id : series.Id;
        var existing = Row(ranking, "Published team", 2, 5);
        db.Etap1Series.AddRange(series, sibling);
        db.Editions.Add(foreignEdition);
        db.RankingDatas.Add(existing);
        await db.SaveChangesAsync();
        var service = new RankingService(db, null!);

        await SetPublicationAsync(service, ownerId, total, publish);
        await SetPublicationAsync(service, ownerId, total, publish);

        var savedEdition = await db.Editions.AsNoTracking().SingleAsync(item => item.Id == edition.Id);
        var savedSeries = await db.Etap1Series.AsNoTracking().SingleAsync(item => item.Id == series.Id);
        var savedSibling = await db.Etap1Series.AsNoTracking().SingleAsync(item => item.Id == sibling.Id);
        var savedForeignEdition = await db.Editions.AsNoTracking().SingleAsync(item => item.Id == foreignEdition.Id);
        Assert.Equal(total ? publish : !publish, savedEdition.AreRankingsPublic);
        Assert.Equal(total ? !publish : publish, savedSeries.AreRankingsPublic);
        Assert.Equal(!publish, savedSibling.AreRankingsPublic);
        Assert.Equal(!publish, savedForeignEdition.AreRankingsPublic);
        var catalog = await service.GetEditionRankingsAsync(null!, edition.Id);
        Assert.Equal(publish, catalog.Any(item => item.RankingId == ranking.RankingId));
        var savedRow = await db.RankingDatas.AsNoTracking().SingleAsync();
        Assert.Equal(existing.Id, savedRow.Id);
        Assert.Equal((2, 5, 1), (savedRow.PointsAchived, savedRow.PointsMax, savedRow.Version));
    }

    [Theory]
    [InlineData(false, false)]
    [InlineData(false, true)]
    [InlineData(true, false)]
    [InlineData(true, true)]
    public async Task Publication_UnknownOwnerReturnsScopeSpecificError(bool total, bool publish)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var series = CoreTestDatabase.Series(edition);
        edition.AreRankingsPublic = !publish;
        series.AreRankingsPublic = !publish;
        db.Etap1Series.Add(series);
        await db.SaveChangesAsync();
        var service = new RankingService(db, null!);

        var error = await Assert.ThrowsAsync<KoalaException>(() => SetPublicationAsync(service, Guid.NewGuid(), total, publish));

        Assert.Equal(total ? KoalaErrorCodes.EditionNotFound : KoalaErrorCodes.Etap1SeriesNotFound, error.ErrorCode);
        Assert.Equal(!publish, (await db.Editions.AsNoTracking().SingleAsync()).AreRankingsPublic);
        Assert.Equal(!publish, (await db.Etap1Series.AsNoTracking().SingleAsync()).AreRankingsPublic);
    }

    [Theory]
    [InlineData(null, null)]
    [InlineData("New school", null)]
    [InlineData(null, "New city")]
    [InlineData("New school", "New city")]
    public async Task ManualEdit_SchoolFieldsCanBeUpdatedIndependentlyAndTeamLinkIsPreserved(string? name, string? city)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var ranking = CoreTestDatabase.Ranking();
        var row = Row(ranking, "Original team", 2, 5);
        var sourceId = Guid.NewGuid();
        row.SourceTeamId = sourceId;
        row.SchoolName = "Original school";
        row.SchoolCity = "Original city";
        row.CreatedAt = DateTime.UnixEpoch;
        row.UpdatedAt = DateTime.UnixEpoch.AddDays(1);
        row.Version = 5;
        db.RankingDatas.Add(row);
        await db.SaveChangesAsync();
        var service = new RankingService(db, null!);

        var result = await service.UpsertRankingDataAsync(CoreTestDatabase.Admin(), ranking.RankingId, row.Id,
            new("Corrected team", true, 4, 6, 5, name, city));

        var saved = await db.RankingDatas.AsNoTracking().SingleAsync();
        var expectedSchool = (name ?? "Original school", city ?? "Original city");
        Assert.Equal(expectedSchool, (result.SchoolName, result.SchoolCity));
        Assert.Equal(expectedSchool, (saved.SchoolName, saved.SchoolCity));
        Assert.Equal(row.Id, result.Id);
        Assert.Equal(sourceId, saved.SourceTeamId);
        Assert.Equal("Corrected team", result.TeamName);
        Assert.True(result.HasQualifiedToNextEtap);
        Assert.Equal((4, 6, 6), (saved.PointsAchived, saved.PointsMax, saved.Version));
        Assert.Equal(DateTime.UnixEpoch, result.CreatedAt);
        Assert.True(result.UpdatedAt > DateTime.UnixEpoch.AddDays(1));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task ManualMutation_RequiresAnExistingRanking(bool upsert)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var ranking = CoreTestDatabase.Ranking();
        var row = Row(ranking, "Existing team", 2, 5);
        db.RankingDatas.Add(row);
        await db.SaveChangesAsync();
        var service = new RankingService(db, null!);
        var admin = CoreTestDatabase.Admin();
        var unknownRanking = Guid.NewGuid();

        var error = await Assert.ThrowsAsync<KoalaException>(() => upsert
            ? service.UpsertRankingDataAsync(admin, unknownRanking, row.Id, new("Edited", true, 4, 5, row.Version))
            : service.DeleteRankingDataAsync(admin, unknownRanking, row.Id));

        Assert.Equal(KoalaErrorCodes.RankingNotFound, error.ErrorCode);
        var existing = await db.RankingDatas.AsNoTracking().SingleAsync();
        Assert.Equal(row.Id, existing.Id);
        Assert.Equal("Existing team", existing.TeamName);
        Assert.Equal((2, 5, 1), (existing.PointsAchived, existing.PointsMax, existing.Version));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task ManualMutation_ChangingThenDeletingAScoreRefreshesPublicPages(bool total)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var series = CoreTestDatabase.Series(edition);
        edition.AreRankingsPublic = true;
        series.AreRankingsPublic = true;
        var ranking = total ? edition.Tier1RankingTotal : series.Tier1Ranking;
        var ownerId = total ? edition.Id : series.Id;
        var originalLeader = Row(ranking, "Original leader", 2, 5);
        var corrected = Row(ranking, "Corrected team", 0, 5);
        db.Etap1Series.Add(series);
        db.RankingDatas.AddRange(originalLeader, corrected);
        await db.SaveChangesAsync();
        var service = new RankingService(db, null!);
        var admin = CoreTestDatabase.Admin();
        var firstPage = new RankingDataQueryDto(0, 1);
        var (before, beforeCount) = await ReadRankingPageAsync(service, null, total, ownerId, ranking.RankingId, firstPage);
        Assert.Equal(originalLeader.Id, Assert.Single(before).Id);
        Assert.Equal(new ApiPagination(0, 1, 1), beforeCount);

        await service.UpsertRankingDataAsync(admin, ranking.RankingId, corrected.Id,
            new(corrected.TeamName, false, 4, corrected.PointsMax, corrected.Version));

        var (afterEdit, afterEditCount) = await ReadRankingPageAsync(service, null, total, ownerId, ranking.RankingId, firstPage);
        var newLeader = Assert.Single(afterEdit);
        Assert.Equal(corrected.Id, newLeader.Id);
        Assert.Equal((4, 5), (newLeader.PointsAchived, newLeader.PointsMax));
        Assert.Equal(new ApiPagination(0, 1, 2), afterEditCount);
        var (nextPage, _) = await ReadRankingPageAsync(service, null, total, ownerId, ranking.RankingId, new(1, 1));
        Assert.Equal(originalLeader.Id, Assert.Single(nextPage).Id);

        await service.DeleteRankingDataAsync(admin, ranking.RankingId, corrected.Id);

        var (afterDelete, afterDeleteCount) = await ReadRankingPageAsync(service, null, total, ownerId, ranking.RankingId, firstPage);
        Assert.Equal(originalLeader.Id, Assert.Single(afterDelete).Id);
        Assert.Equal(new ApiPagination(0, 1, 1), afterDeleteCount);
        var error = await Assert.ThrowsAsync<KoalaException>(() => service.DeleteRankingDataAsync(admin, ranking.RankingId, corrected.Id));
        Assert.Equal(KoalaErrorCodes.RankingDataNotFound, error.ErrorCode);
    }

    [Theory]
    [InlineData("Żółte Żurawie – drużyna #2", null)]
    [InlineData("   ", KoalaValidationErrorCodes.TeamNameEmpty)]
    [InlineData("Drużyna 🦊", KoalaValidationErrorCodes.TeamNameInvalidCharacter)]
    public void ManualRankingValidation_ValidatesTeamName(string teamName, string? expectedError)
    {
        var validator = new RankingDataUpsertDtoValidator();

        var validation = validator.Validate(new RankingDataUpsertDto(teamName, false, 1, 3, null));

        if (expectedError is null)
        {
            Assert.Empty(validation.Errors);
        }
        else
        {
            var failure = Assert.Single(validation.Errors);
            Assert.Equal(nameof(RankingDataUpsertDto.TeamName), failure.PropertyName);
            Assert.Equal(expectedError, failure.ErrorCode);
        }
    }

    [Fact]
    public void ManualRankingValidation_AllowsOneHundredCharactersAndRejectsTheNext()
    {
        var validator = new RankingDataUpsertDtoValidator();
        var atLimit = new RankingDataUpsertDto(new string('Ą', 100), false, 1, 3, null);
        var overLimit = atLimit with { TeamName = atLimit.TeamName + "Ą" };

        Assert.Empty(validator.Validate(atLimit).Errors);
        Assert.Equal(KoalaValidationErrorCodes.TeamNameTooLong, Assert.Single(validator.Validate(overLimit).Errors).ErrorCode);
    }

    private static Task SetPublicationAsync(RankingService service, Guid ownerId, bool total, bool publish) => (total, publish) switch
    {
        (true, true) => service.MakeTotalRankingPublicAsync(CoreTestDatabase.Admin(), ownerId),
        (true, false) => service.MakeTotalRankingNotPublicAsync(CoreTestDatabase.Admin(), ownerId),
        (false, true) => service.MakeSeriesRankingPublicAsync(CoreTestDatabase.Admin(), ownerId),
        _ => service.MakeSeriesRankingNotPublicAsync(CoreTestDatabase.Admin(), ownerId)
    };
}
