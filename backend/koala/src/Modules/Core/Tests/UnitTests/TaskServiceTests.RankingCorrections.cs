using koala.src.Modules.Core.Services;
using koala.src.Shared;
using koala.src.Shared.Account;
using Microsoft.EntityFrameworkCore;
using Moq;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class TaskServiceTests
{
    public static IEnumerable<object[]> ClosedSeriesRankingCorrectionCases()
    {
        foreach (var tier in new[] { CompetitionTiers.TIER_1, CompetitionTiers.TIER_2 })
        foreach (var newScore in new[] { false, true })
        foreach (var otherPartCorrect in new[] { false, true })
        foreach (var published in new[] { false, true })
            yield return [tier, newScore, otherPartCorrect, published];
    }

    [Theory]
    [MemberData(nameof(ClosedSeriesRankingCorrectionCases))]
    public async Task AdminCorrection_AfterSeriesClosureCanRebuildSeriesAndEditionRankings(string tier, bool newScore,
        bool otherPartCorrect, bool published)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_ACTIVE);
        edition.AreRankingsPublic = published;
        var series = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, true, "Corrected series");
        series.AreRankingsPublic = published;
        var otherSeries = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, true, "Unchanged series");
        var team = CompetitionTeam(series, tier) with { Name = "Corrected team" };
        var otherTeam = CompetitionTeam(series, tier) with { Name = "Other team" };
        var task = CoreTestDatabase.Task(series);
        var correctedPart = CoreTestDatabase.Part(task, "Corrected part");
        var secondPart = CoreTestDatabase.Part(task, "Unchanged part");
        var otherSeriesPart = CoreTestDatabase.Part(CoreTestDatabase.Task(otherSeries), "Other series part");
        AddReviewAnswer(db, correctedPart, team.TeamId, !newScore, !newScore);
        AddReviewAnswer(db, secondPart, team.TeamId, otherPartCorrect, otherPartCorrect);
        AddReviewAnswer(db, correctedPart, otherTeam.TeamId, true, true);
        AddReviewAnswer(db, secondPart, otherTeam.TeamId, true, true);
        AddReviewAnswer(db, otherSeriesPart, team.TeamId, true, true);
        AddReviewAnswer(db, otherSeriesPart, otherTeam.TeamId, false, false);
        await db.SaveChangesAsync();
        var account = SubmissionAccounts(team);
        account.Setup(a => a.Internal_GetTeamsForEditionAsync(edition.Id)).ReturnsAsync(new List<_TeamResponseDto> { team, otherTeam });
        var tasks = new TaskService(db, account.Object);
        var rankings = new RankingService(db, account.Object);
        var admin = CoreTestDatabase.Admin();
        bool secondary = tier == CompetitionTiers.TIER_2;
        var rankingId = secondary ? series.Tier2RankingId : series.Tier1RankingId;
        var otherSeriesRankingId = secondary ? otherSeries.Tier2RankingId : otherSeries.Tier1RankingId;
        var totalId = secondary ? edition.Tier2RankingTotalId : edition.Tier1RankingTotalId;
        var previousPoints = !newScore && otherPartCorrect ? 1 : 0;
        var newPoints = newScore && otherPartCorrect ? 1 : 0;

        await rankings.CreateRankingsFromEtap1SeriesAsync(admin, edition.Id, series.Id);
        await rankings.CreateRankingsFromEtap1SeriesAsync(admin, edition.Id, otherSeries.Id);
        await rankings.GenereteEditionTotalRanking(admin, edition.Id);
        var oldRank = await db.RankingDatas.AsNoTracking().SingleAsync(r => r.RankingId == rankingId && r.SourceTeamId == team.TeamId);
        var oldTotal = await db.RankingDatas.AsNoTracking().SingleAsync(r => r.RankingId == totalId && r.SourceTeamId == team.TeamId);
        var preserved = await db.RankingDatas.AsNoTracking().SingleAsync(r => r.RankingId == otherSeriesRankingId && r.SourceTeamId == team.TeamId);
        Assert.Equal(previousPoints, oldRank.PointsAchived);
        Assert.Equal(previousPoints + 1, oldTotal.PointsAchived);

        var decision = await tasks.UpdateAdminSubmissionReviewAsync(admin, series.Id, team.TeamId, correctedPart.Id, new(newScore, 1));
        Assert.Equal(newScore ? TaskSubmissionStates.STATE_PASS : TaskSubmissionStates.STATE_FAIL, decision.State);
        Assert.True(await db.RankingDatas.AnyAsync(r => r.Id == oldRank.Id && r.PointsAchived == previousPoints));

        await rankings.CreateRankingsFromEtap1SeriesAsync(admin, edition.Id, series.Id);
        await rankings.GenereteEditionTotalRanking(admin, edition.Id);

        var newRank = await db.RankingDatas.AsNoTracking().SingleAsync(r => r.RankingId == rankingId && r.SourceTeamId == team.TeamId);
        var newTotal = await db.RankingDatas.AsNoTracking().SingleAsync(r => r.RankingId == totalId && r.SourceTeamId == team.TeamId);
        Assert.NotEqual(oldRank.Id, newRank.Id);
        Assert.NotEqual(oldTotal.Id, newTotal.Id);
        Assert.Equal((newPoints, 1), (newRank.PointsAchived, newRank.PointsMax));
        Assert.Equal((newPoints + 1, 2), (newTotal.PointsAchived, newTotal.PointsMax));
        Assert.True(await db.RankingDatas.AnyAsync(r => r.Id == preserved.Id && r.PointsAchived == 1));
        var otherTeamRank = await db.RankingDatas.AsNoTracking().SingleAsync(r => r.RankingId == rankingId && r.SourceTeamId == otherTeam.TeamId);
        Assert.Equal((1, 1), (otherTeamRank.PointsAchived, otherTeamRank.PointsMax));
        var catalog = await rankings.GetEditionRankingsAsync(null!, edition.Id);
        Assert.Equal(published, catalog.Any(r => r.RankingId == rankingId));
        Assert.Equal(published, catalog.Any(r => r.RankingId == totalId));
        var captainAnswer = await tasks.GetTaskSubmissionTeamAsync(Captain(team.CaptainId), series.Id, correctedPart.Id, team.TeamId);
        Assert.Equal(decision.State, captainAnswer.State);
        AssertHiddenReviews(captainAnswer);
    }
}
