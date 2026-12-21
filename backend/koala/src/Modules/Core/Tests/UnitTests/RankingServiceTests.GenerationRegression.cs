using koala.src.Modules.Core.Services;
using koala.src.Shared;
using Microsoft.EntityFrameworkCore;
using Moq;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class RankingServiceTests
{
    public enum InvalidSubmissionReview
    {
        MissingFirstReviewer, MissingSecondReviewer, SameReviewer,
        MissingFirstScore, MissingSecondScore, MissingBothScores, FirstApproves, SecondApproves
    }

    public static IEnumerable<object[]> InvalidSubmissionReviewCases()
    {
        foreach (var tier in new[] { CompetitionTiers.TIER_1, CompetitionTiers.TIER_2 })
        foreach (var review in Enum.GetValues<InvalidSubmissionReview>())
            yield return [tier, review];
    }

    [Theory]
    [MemberData(nameof(InvalidSubmissionReviewCases))]
    public async Task Generation_OneUnfinishedReviewPreservesBothTiersAndCanBeRetried(string tier, InvalidSubmissionReview invalid)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_ACTIVE);
        var series = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, expired: true);
        var primary = Team(edition.Id, CompetitionTiers.TIER_1, "Primary team");
        var secondary = Team(edition.Id, CompetitionTiers.TIER_2, "Secondary team");
        var selected = tier == CompetitionTiers.TIER_1 ? primary : secondary;
        var other = selected == primary ? secondary : primary;
        var task = CoreTestDatabase.Task(series);
        var firstPart = CoreTestDatabase.Part(task, "First part");
        var secondPart = CoreTestDatabase.Part(task, "Second part");
        var blocked = Reviewed(secondPart, selected.TeamId, true);
        var firstReviewer = blocked.Reviewer1Id;
        var secondReviewer = blocked.Reviewer2Id;
        switch (invalid)
        {
            case InvalidSubmissionReview.MissingFirstReviewer: blocked.Reviewer1Id = null; break;
            case InvalidSubmissionReview.MissingSecondReviewer: blocked.Reviewer2Id = null; break;
            case InvalidSubmissionReview.SameReviewer: blocked.Reviewer2Id = blocked.Reviewer1Id; break;
            case InvalidSubmissionReview.MissingFirstScore: blocked.Review1Score = null; break;
            case InvalidSubmissionReview.MissingSecondScore: blocked.Review2Score = null; break;
            case InvalidSubmissionReview.MissingBothScores: (blocked.Review1Score, blocked.Review2Score) = (null, null); break;
            case InvalidSubmissionReview.FirstApproves: blocked.Review2Score = false; break;
            case InvalidSubmissionReview.SecondApproves: blocked.Review1Score = false; break;
        }

        var previousPrimary = Row(series.Tier1Ranking, primary.Name, 4, 5);
        var previousSecondary = Row(series.Tier2Ranking, secondary.Name, 2, 5);
        db.RankingDatas.AddRange(previousPrimary, previousSecondary);
        db.TaskSubmissions.AddRange(blocked, Reviewed(firstPart, selected.TeamId, true),
            Reviewed(firstPart, other.TeamId, true), Reviewed(secondPart, other.TeamId, true));
        await db.SaveChangesAsync();
        var account = Accounts(edition.Id, primary, secondary);
        var service = new RankingService(db, account.Object);
        var admin = CoreTestDatabase.Admin();

        var error = await Assert.ThrowsAsync<KoalaException>(() => service.CreateRankingsFromEtap1SeriesAsync(admin, edition.Id, series.Id));

        Assert.Equal(KoalaErrorCodes.Conflict, error.ErrorCode);
        Assert.Equal(new[] { previousPrimary.Id, previousSecondary.Id }.Order(),
            (await db.RankingDatas.AsNoTracking().Select(row => row.Id).ToListAsync()).Order());
        Assert.All(await db.Rankings.AsNoTracking().ToListAsync(), ranking => Assert.Equal(1, ranking.Version));
        account.Verify(a => a.Internal_GetTeamsForEditionAsync(edition.Id), Times.Never);

        blocked.Reviewer1Id = firstReviewer;
        blocked.Reviewer2Id = secondReviewer;
        blocked.Review1Score = false;
        blocked.Review2Score = false;
        blocked.AutoReviewState = false;
        await db.SaveChangesAsync();
        await service.CreateRankingsFromEtap1SeriesAsync(admin, edition.Id, series.Id);

        var rebuilt = await db.RankingDatas.AsNoTracking().ToListAsync();
        Assert.Equal(2, rebuilt.Count);
        var selectedRow = Assert.Single(rebuilt, row => row.SourceTeamId == selected.TeamId);
        var otherRow = Assert.Single(rebuilt, row => row.SourceTeamId == other.TeamId);
        Assert.Equal((0, 1), (selectedRow.PointsAchived, selectedRow.PointsMax));
        Assert.Equal((1, 1), (otherRow.PointsAchived, otherRow.PointsMax));
        Assert.DoesNotContain(rebuilt, row => row.Id == previousPrimary.Id || row.Id == previousSecondary.Id);
    }

    public enum GenerationScopeFailure
    {
        UnknownSeries, ForeignEdition, ActiveSeries, ClosedEdition,
        NoPrimaryTasks, NoSecondaryTasks, TaskWithoutParts, InvalidTierAfterValidTeam
    }

    [Theory]
    [InlineData(GenerationScopeFailure.UnknownSeries, KoalaErrorCodes.Etap1SeriesNotFound)]
    [InlineData(GenerationScopeFailure.ForeignEdition, KoalaErrorCodes.Etap1SeriesNotFound)]
    [InlineData(GenerationScopeFailure.ActiveSeries, KoalaErrorCodes.Conflict)]
    [InlineData(GenerationScopeFailure.ClosedEdition, KoalaErrorCodes.Conflict)]
    [InlineData(GenerationScopeFailure.NoPrimaryTasks, KoalaErrorCodes.TaskNotFound)]
    [InlineData(GenerationScopeFailure.NoSecondaryTasks, KoalaErrorCodes.TaskNotFound)]
    [InlineData(GenerationScopeFailure.TaskWithoutParts, KoalaErrorCodes.Conflict)]
    [InlineData(GenerationScopeFailure.InvalidTierAfterValidTeam, KoalaErrorCodes.Conflict)]
    public async Task Generation_InvalidSourceDoesNotModifyExistingRowsOrPublishedHeaders(GenerationScopeFailure scenario, string expected)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition(state: scenario == GenerationScopeFailure.ClosedEdition
            ? LifecycleStates.STATE_CLOSED : LifecycleStates.STATE_ACTIVE);
        var foreign = CoreTestDatabase.Edition(name: "Foreign edition");
        var series = CoreTestDatabase.Series(edition, scenario == GenerationScopeFailure.ActiveSeries
            ? LifecycleStates.STATE_ACTIVE : LifecycleStates.STATE_CLOSED, expired: true);
        series.AreRankingsPublic = true;
        var task = CoreTestDatabase.Task(series, primary: scenario != GenerationScopeFailure.NoPrimaryTasks,
            secondary: scenario != GenerationScopeFailure.NoSecondaryTasks);
        db.Editions.Add(foreign);
        db.TaskItems.Add(task);
        if (scenario != GenerationScopeFailure.TaskWithoutParts)
            db.TaskParts.Add(CoreTestDatabase.Part(task));

        var primary = Team(edition.Id, CompetitionTiers.TIER_1, "Primary");
        var secondary = Team(edition.Id, scenario == GenerationScopeFailure.InvalidTierAfterValidTeam ? "UNKNOWN" : CompetitionTiers.TIER_2, "Secondary");
        var previous = new[] { Row(series.Tier1Ranking, primary.Name, 7, 9), Row(series.Tier2Ranking, secondary.Name, 3, 5) };
        previous[0].IsPointsCensored = true;
        previous[1].HasQualifiedToNextEtap = true;
        db.RankingDatas.AddRange(previous);
        await db.SaveChangesAsync();
        var previousRows = previous.OrderBy(row => row.Id)
            .Select(row => (row.Id, row.PointsAchived, row.PointsMax, row.IsPointsCensored, row.HasQualifiedToNextEtap, row.Version)).ToArray();
        var previousHeaders = await db.Rankings.OrderBy(row => row.RankingId)
            .Select(row => new { row.RankingId, row.Name, row.Version }).ToListAsync();
        var service = new RankingService(db, Accounts(edition.Id, primary, secondary).Object);

        var error = await Assert.ThrowsAsync<KoalaException>(() => service.CreateRankingsFromEtap1SeriesAsync(CoreTestDatabase.Admin(),
            scenario == GenerationScopeFailure.ForeignEdition ? foreign.Id : edition.Id,
            scenario == GenerationScopeFailure.UnknownSeries ? Guid.NewGuid() : series.Id));

        Assert.Equal(expected, error.ErrorCode);
        var rows = await db.RankingDatas.AsNoTracking().ToListAsync();
        Assert.Equal(previousRows, rows.OrderBy(row => row.Id)
            .Select(row => (row.Id, row.PointsAchived, row.PointsMax, row.IsPointsCensored, row.HasQualifiedToNextEtap, row.Version)));
        Assert.Equal(previousHeaders, await db.Rankings.OrderBy(row => row.RankingId)
            .Select(row => new { row.RankingId, row.Name, row.Version }).ToListAsync());
        Assert.True((await db.Etap1Series.AsNoTracking().SingleAsync()).AreRankingsPublic);
        Assert.Null(db.Database.CurrentTransaction);
    }
}
