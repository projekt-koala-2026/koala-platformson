using koala.src.Modules.Core.Dtos;
using koala.src.Modules.Core.Services;
using koala.src.Shared;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class TaskServiceTests
{
    public enum AppealIdentityHistory { RenamedTeam, UniqueLegacyName, AmbiguousLegacyName }
    public enum AppealLeaderboardChange { PromotedFromZero, DemotedToZero, UnansweredPartKeepsZero, OvertakesLeader, DropsBelowTie }

    public static IEnumerable<object[]> AppealIdentityCases()
    {
        foreach (var history in Enum.GetValues<AppealIdentityHistory>())
        foreach (var tier in AppealTiers)
        foreach (var published in AppealOutcomes)
        foreach (var verdict in AppealOutcomes)
            yield return [history, tier, published, verdict];
    }

    [Theory]
    [MemberData(nameof(AppealIdentityCases))]
    public async Task RebuiltAppealTotal_MergesOnlyRowsThatCanBeAttributedToTheSameTeam(AppealIdentityHistory history,
        string tier, bool published, bool verdict)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_ACTIVE);
        edition.AreRankingsPublic = published;
        var earlier = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, true, "Earlier");
        var corrected = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, true, "Corrected");
        db.Etap1Series.AddRange(earlier, corrected);
        var school = AppealSchool(tier);
        db.Schools.Add(school);
        var target = CompetitionTeam(corrected, tier) with { Name = "Current name", SchoolId = school.Id };
        var other = CompetitionTeam(corrected, tier) with
        {
            Name = history == AppealIdentityHistory.AmbiguousLegacyName ? target.Name : "Other team"
        };
        bool renamed = history == AppealIdentityHistory.RenamedTeam;
        var header = tier == CompetitionTiers.TIER_2 ? earlier.Tier2Ranking : earlier.Tier1Ranking;
        var historical = AppealRankRow(header, renamed ? "Former name" : target.Name, 2, 3, renamed ? target.TeamId : null);
        historical.SchoolName = "Old school snapshot";
        db.RankingDatas.Add(historical);
        var part = CoreTestDatabase.Part(CoreTestDatabase.Task(corrected));
        AddReviewAnswer(db, part, target.TeamId, !verdict, !verdict);
        AddReviewAnswer(db, part, other.TeamId, true, true);
        await db.SaveChangesAsync();

        var account = AppealAccounts(edition.Id, target, other);
        var admin = CoreTestDatabase.Admin();
        await new TaskService(db, account.Object).UpdateAdminSubmissionReviewAsync(admin, corrected.Id, target.TeamId, part.Id, new(verdict, 1));
        var rankings = new RankingService(db, account.Object);
        await BuildAppealRankingsAsync(rankings, admin, corrected);

        var totalId = AppealTotalRankingId(edition, tier);
        var rows = await db.RankingDatas.AsNoTracking().Where(r => r.RankingId == totalId).ToListAsync();
        bool ambiguous = history == AppealIdentityHistory.AmbiguousLegacyName;
        Assert.Equal(ambiguous ? 3 : 2, rows.Count);
        var scoredTarget = Assert.Single(rows, r => r.SourceTeamId == target.TeamId);
        Assert.Equal(target.Name, scoredTarget.TeamName);
        Assert.Equal((school.NameFull, school.City), (scoredTarget.SchoolName, scoredTarget.SchoolCity));
        Assert.Equal(((verdict ? 1 : 0) + (ambiguous ? 0 : 2), ambiguous ? 1 : 4),
            (scoredTarget.PointsAchived, scoredTarget.PointsMax));
        var scoredOther = Assert.Single(rows, r => r.SourceTeamId == other.TeamId);
        Assert.Equal((1, 1), (scoredOther.PointsAchived, scoredOther.PointsMax));
        if (ambiguous)
        {
            var unresolved = Assert.Single(rows, r => r.SourceTeamId == null);
            Assert.Equal((target.Name, "Old school snapshot", 2, 3),
                (unresolved.TeamName, unresolved.SchoolName, unresolved.PointsAchived, unresolved.PointsMax));
        }
        var publicCatalog = await rankings.GetEditionRankingsAsync(null!, edition.Id);
        Assert.Equal(published, publicCatalog.Any(row => row.RankingId == totalId));
    }

    public static IEnumerable<object[]> AppealedLeaderboardCases()
    {
        foreach (var scenario in Enum.GetValues<AppealLeaderboardChange>())
        foreach (var total in AppealOutcomes)
        foreach (var signedIn in AppealOutcomes)
        foreach (var tier in AppealTiers)
            yield return [scenario, total, signedIn, tier];
    }

    [Theory]
    [MemberData(nameof(AppealedLeaderboardCases))]
    public async Task AppealedLeaderboard_ReordersRebuiltPagesAndRecountsVisibleTeams(AppealLeaderboardChange scenario,
        bool total, bool signedIn, string tier)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_ACTIVE);
        edition.AreRankingsPublic = true;
        var series = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, true);
        series.AreRankingsPublic = true;
        var (oldReview, newReview, bonus, missingPart, otherBonus, expectedBefore, expectedAfter) = scenario switch
        {
            AppealLeaderboardChange.PromotedFromZero => (false, true, false, false, false, 0, 1),
            AppealLeaderboardChange.DemotedToZero => (true, false, false, false, false, 1, 0),
            AppealLeaderboardChange.UnansweredPartKeepsZero => (false, true, false, true, false, 0, 0),
            AppealLeaderboardChange.OvertakesLeader => (false, true, true, false, false, 1, 2),
            _ => (true, false, true, false, true, 2, 1)
        };
        var target = CompetitionTeam(series, tier) with { Name = "Beta" };
        var other = CompetitionTeam(series, tier) with { Name = "Alpha" };
        var disputedTask = CoreTestDatabase.Task(series, name: "Disputed task");
        var disputedPart = CoreTestDatabase.Part(disputedTask);
        var bonusPart = CoreTestDatabase.Part(CoreTestDatabase.Task(series, name: "Bonus task"));
        AddReviewAnswer(db, disputedPart, target.TeamId, oldReview, oldReview);
        AddReviewAnswer(db, disputedPart, other.TeamId, true, true);
        AddReviewAnswer(db, bonusPart, target.TeamId, bonus, bonus);
        AddReviewAnswer(db, bonusPart, other.TeamId, otherBonus, otherBonus);
        if (missingPart)
        {
            var skipped = CoreTestDatabase.Part(disputedTask, "Unanswered part");
            AddReviewAnswer(db, skipped, other.TeamId, true, true);
        }
        await db.SaveChangesAsync();
        var account = AppealAccounts(edition.Id, target, other);
        var rankings = new RankingService(db, account.Object);
        var tasks = new TaskService(db, account.Object);
        var admin = CoreTestDatabase.Admin();
        var reader = signedIn ? Captain(target.CaptainId) : null;
        int otherScore = otherBonus ? 2 : 1;
        var rankingId = total ? AppealTotalRankingId(edition, tier) : AppealSeriesRankingId(series, tier);

        async Task AssertPages(int targetScore)
        {
            var expected = new List<(string Team, int? Score)> { (other.Name, otherScore) };
            if (signedIn || targetScore > 0)
                expected.Insert(targetScore > otherScore ? 0 : 1, (target.Name, targetScore));
            for (int page = 0; page <= 2; page++)
            {
                var query = new RankingDataQueryDto(page, 1);
                var (rows, pagination) = total
                    ? await rankings.GetEditionRankingDataAsync(reader!, rankingId, edition.Id, query)
                    : await rankings.GetEtap1SeriesRankingDataAsync(reader!, rankingId, series.Id, query);
                Assert.Equal(new ApiPagination(page, 1, expected.Count), pagination);
                Assert.Equal(expected.Skip(page).Take(1), rows.Select(row => (row.TeamName, row.PointsAchived)));
                Assert.All(rows, row => Assert.Equal(2, row.PointsMax));
            }
        }

        await BuildAppealRankingsAsync(rankings, admin, series);
        await AssertPages(expectedBefore);
        await tasks.UpdateAdminSubmissionReviewAsync(admin, series.Id, target.TeamId, disputedPart.Id, new(newReview, 1));
        await BuildAppealRankingsAsync(rankings, admin, series);
        await AssertPages(expectedAfter);
    }
}
