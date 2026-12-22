using System.Security.Claims;
using koala.src.Modules.Core.Services;
using koala.src.Shared;
using koala.src.Shared.Account;
using Microsoft.EntityFrameworkCore;
using Moq;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class RankingServiceTests
{
    public static IEnumerable<object[]> RosterCensorshipCases()
    {
        foreach (var tier in new[] { CompetitionTiers.TIER_1, CompetitionTiers.TIER_2 })
        {
            yield return [tier, 0, true, true];
            yield return [tier, 1, true, true];
            yield return [tier, 2, true, true];
            yield return [tier, 3, true, false];
            yield return [tier, 4, true, false];
            yield return [tier, 2, false, true];
            yield return [tier, 3, false, true];
            yield return [tier, 4, false, true];
        }
    }

    [Theory]
    [MemberData(nameof(RosterCensorshipCases))]
    public async Task Generation_CensorsAnIncompleteRosterInBothRankingsAndKeepsTheActualScore(
        string tier, int members, bool hasGuardian, bool censored)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_ACTIVE);
        var series = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, expired: true);
        edition.AreRankingsPublic = true;
        series.AreRankingsPublic = true;
        var team = Team(edition.Id, tier, "Team") with { MemberCount = members, GuardianId = hasGuardian ? Guid.NewGuid() : null };
        var part = CoreTestDatabase.Part(CoreTestDatabase.Task(series));
        db.TaskParts.Add(part);
        db.TaskSubmissions.Add(Reviewed(part, team.TeamId, true));
        await db.SaveChangesAsync();
        var account = Accounts(edition.Id, team);
        account.Setup(a => a.Internal_GetTeamForCaptainAsync(team.CaptainId)).ReturnsAsync(team);
        var service = new RankingService(db, account.Object);
        var admin = CoreTestDatabase.Admin();
        var captain = CoreTestDatabase.Principal(RoleNames.NAME_TEAM_CAPTAIN);
        ((ClaimsIdentity)captain.Identity!).AddClaim(new(ClaimTypes.NameIdentifier, team.CaptainId.ToString()));

        await service.CreateRankingsFromEtap1SeriesAsync(admin, edition.Id, series.Id);
        await service.GenereteEditionTotalRanking(admin, edition.Id);

        var rows = await db.RankingDatas.AsNoTracking().ToListAsync();
        Assert.Equal(2, rows.Count);
        Assert.All(rows, row =>
        {
            Assert.Equal(team.TeamId, row.SourceTeamId);
            Assert.Equal(1, row.PointsAchived);
            Assert.Equal(censored, row.IsPointsCensored);
        });
        var primary = tier == CompetitionTiers.TIER_1;
        var seriesRankingId = primary ? series.Tier1RankingId : series.Tier2RankingId;
        var totalRankingId = primary ? edition.Tier1RankingTotalId : edition.Tier2RankingTotalId;
        foreach (var (total, ownerId, rankingId) in new[] { (false, series.Id, seriesRankingId), (true, edition.Id, totalRankingId) })
        {
            var adminRow = Assert.Single((await ReadRankingPageAsync(service, admin, total, ownerId, rankingId, new())).Item1);
            Assert.Equal(1, adminRow.PointsAchived);
            Assert.Equal(censored, adminRow.IsPointsCensored);
            var captainRow = Assert.Single((await ReadRankingPageAsync(service, captain, total, ownerId, rankingId, new())).Item1);
            Assert.Equal(team.TeamId, captainRow.TeamId);
            Assert.Equal(censored ? (int?)null : 1, captainRow.PointsAchived);
            Assert.Equal(censored, captainRow.IsPointsCensored);
            var publicRow = Assert.Single((await ReadRankingPageAsync(service, null, total, ownerId, rankingId, new())).Item1);
            Assert.Null(publicRow.TeamId);
            Assert.Equal(censored ? (int?)null : 1, publicRow.PointsAchived);
            Assert.Equal(censored, publicRow.IsPointsCensored);
        }
    }

    [Theory]
    [InlineData(2, true)]
    [InlineData(4, false)]
    public async Task TotalGeneration_ChecksTheCurrentRosterEvenWhenStoredSeriesPointsWereVisible(int members, bool hasGuardian)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_ACTIVE);
        var series = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED);
        var team = Team(edition.Id, CompetitionTiers.TIER_1, "Renamed team") with
        {
            MemberCount = members,
            GuardianId = hasGuardian ? Guid.NewGuid() : null
        };
        var seriesRow = Row(series.Tier1Ranking, "Historical name", 2, 4);
        seriesRow.SourceTeamId = team.TeamId;
        db.Etap1Series.Add(series);
        db.RankingDatas.Add(seriesRow);
        await db.SaveChangesAsync();
        var service = new RankingService(db, Accounts(edition.Id, team).Object);

        await service.GenereteEditionTotalRanking(CoreTestDatabase.Admin(), edition.Id);

        var total = await db.RankingDatas.SingleAsync(row => row.RankingId == edition.Tier1RankingTotalId);
        Assert.True(total.IsPointsCensored);
        Assert.Equal((team.TeamId, 2, 4), (total.SourceTeamId, total.PointsAchived, total.PointsMax));
        Assert.False(seriesRow.IsPointsCensored);
    }

    [Fact]
    public async Task TotalGeneration_ForAClosedEditionPropagatesStoredSeriesCensorshipWithoutLiveTeams()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_CLOSED);
        var first = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, name: "First series");
        var second = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, name: "Second series");
        var firstRow = Row(first.Tier1Ranking, "Archived team", 2, 4);
        firstRow.IsPointsCensored = true;
        var secondRow = Row(second.Tier1Ranking, firstRow.TeamName, 1, 4);
        var otherTier = Row(first.Tier2Ranking, firstRow.TeamName, 3, 4);
        db.Etap1Series.AddRange(first, second);
        db.RankingDatas.AddRange(firstRow, secondRow, otherTier);
        await db.SaveChangesAsync();
        var account = new Mock<IAccountModule>(MockBehavior.Strict);
        var service = new RankingService(db, account.Object);

        await service.GenereteEditionTotalRanking(CoreTestDatabase.Admin(), edition.Id);

        var total = await db.RankingDatas.SingleAsync(row => row.RankingId == edition.Tier1RankingTotalId);
        Assert.True(total.IsPointsCensored);
        Assert.Null(total.SourceTeamId);
        Assert.Equal((3, 8), (total.PointsAchived, total.PointsMax));
        Assert.False((await db.RankingDatas.SingleAsync(row => row.RankingId == edition.Tier2RankingTotalId)).IsPointsCensored);
        account.VerifyNoOtherCalls();
    }
}
