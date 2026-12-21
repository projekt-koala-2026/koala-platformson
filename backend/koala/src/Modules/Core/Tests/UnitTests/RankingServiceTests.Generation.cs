using koala.src.Modules.Core.Services;
using koala.src.Shared;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class RankingServiceTests
{
    [Theory]
    [InlineData(CompetitionTiers.TIER_1)]
    [InlineData(CompetitionTiers.TIER_2)]
    public async Task GenerateSeries_MissingOrIncorrectPartsCostThePointForTheWholeTask(string tier)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var series = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED);
        bool isPrimary = tier == CompetitionTiers.TIER_1;

        var onePart = CoreTestDatabase.Part(CoreTestDatabase.Task(series, isPrimary, !isPrimary, "Single part"));
        var multipartTask = CoreTestDatabase.Task(series, name: "Three parts");
        var firstPart = CoreTestDatabase.Part(multipartTask, "First");
        var secondPart = CoreTestDatabase.Part(multipartTask, "Second");
        var lastPart = CoreTestDatabase.Part(multipartTask, "Third");
        var unanswered = CoreTestDatabase.Part(CoreTestDatabase.Task(series, isPrimary, !isPrimary, "Unanswered"));
        var otherTierPart = CoreTestDatabase.Part(CoreTestDatabase.Task(series, !isPrimary, isPrimary, "Other tier"));
        var unassignedTask = CoreTestDatabase.Task(series, false, false, "Neither tier");
        db.TaskItems.Add(unassignedTask);
        db.TaskParts.AddRange(onePart, firstPart, secondPart, lastPart, unanswered, otherTierPart);

        var complete = Team(edition.Id, tier, "Complete");
        var partial = Team(edition.Id, tier, "Partial");
        var wrong = Team(edition.Id, tier, "Incorrect last part");
        var absent = Team(edition.Id, tier, "No submissions");
        db.TaskSubmissions.AddRange(
            Reviewed(onePart, complete.TeamId, true), Reviewed(firstPart, complete.TeamId, true),
            Reviewed(secondPart, complete.TeamId, true), Reviewed(lastPart, complete.TeamId, true),
            Reviewed(onePart, partial.TeamId, true), Reviewed(firstPart, partial.TeamId, true),
            Reviewed(secondPart, partial.TeamId, true), Reviewed(otherTierPart, partial.TeamId, true),
            Reviewed(onePart, wrong.TeamId, true), Reviewed(firstPart, wrong.TeamId, true),
            Reviewed(secondPart, wrong.TeamId, true), Reviewed(lastPart, wrong.TeamId, false));
        await db.SaveChangesAsync();
        var service = new RankingService(db, Accounts(edition.Id, complete, partial, wrong, absent).Object);

        await service.CreateRankingsFromEtap1SeriesAsync(CoreTestDatabase.Admin(), edition.Id, series.Id);

        var rankingId = isPrimary ? series.Tier1RankingId : series.Tier2RankingId;
        var rows = await db.RankingDatas.AsNoTracking().ToDictionaryAsync(row => row.SourceTeamId!.Value);
        Assert.Equal(4, rows.Count);
        Assert.All(rows.Values, row =>
        {
            Assert.Equal(rankingId, row.RankingId);
            Assert.Equal(3, row.PointsMax);
        });
        Assert.Equal(2, rows[complete.TeamId].PointsAchived);
        Assert.Equal(1, rows[partial.TeamId].PointsAchived);
        Assert.Equal(1, rows[wrong.TeamId].PointsAchived);
        Assert.Equal(0, rows[absent.TeamId].PointsAchived);
    }

    [Fact]
    public async Task GenerateSeries_UnfinishedReviewsInAnotherSeriesDoNotBlockGeneration()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var completed = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, name: "Completed series");
        var other = CoreTestDatabase.Series(edition, name: "Other series");
        var team = Team(edition.Id, CompetitionTiers.TIER_1, "Team");
        var reviewedPart = CoreTestDatabase.Part(CoreTestDatabase.Task(completed));
        var unfinishedPart = CoreTestDatabase.Part(CoreTestDatabase.Task(other));
        var unfinishedSubmission = Reviewed(unfinishedPart, team.TeamId, true);
        unfinishedSubmission.Reviewer2Id = null;
        unfinishedSubmission.Review2Score = null;
        var existingForeignRow = Row(other.Tier1Ranking, "Other row", 4, 5);
        db.TaskSubmissions.AddRange(Reviewed(reviewedPart, team.TeamId, true), unfinishedSubmission);
        db.RankingDatas.Add(existingForeignRow);
        await db.SaveChangesAsync();
        var service = new RankingService(db, Accounts(edition.Id, team).Object);

        await service.CreateRankingsFromEtap1SeriesAsync(CoreTestDatabase.Admin(), edition.Id, completed.Id);

        var rows = await db.RankingDatas.AsNoTracking().ToListAsync();
        var completedRow = Assert.Single(rows, row => row.RankingId == completed.Tier1RankingId);
        Assert.Equal((1, 1), (completedRow.PointsAchived, completedRow.PointsMax));
        var foreignRow = Assert.Single(rows, row => row.RankingId == other.Tier1RankingId);
        Assert.Equal(existingForeignRow.Id, foreignRow.Id);
        Assert.Equal((4, 5), (foreignRow.PointsAchived, foreignRow.PointsMax));
    }

    [Fact]
    public async Task GenerateTotal_UnansweredSeriesStillCountsTowardsTeamMaximum()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var first = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, name: "First series");
        var second = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, name: "Second series");
        var team = Team(edition.Id, CompetitionTiers.TIER_2, "One series answered");
        var absent = Team(edition.Id, CompetitionTiers.TIER_2, "No series answered");
        var answeredPart = CoreTestDatabase.Part(CoreTestDatabase.Task(first));
        db.TaskSubmissions.Add(Reviewed(answeredPart, team.TeamId, true));
        db.TaskParts.AddRange(CoreTestDatabase.Part(CoreTestDatabase.Task(second, name: "Second series task one")),
            CoreTestDatabase.Part(CoreTestDatabase.Task(second, name: "Second series task two")));
        await db.SaveChangesAsync();
        var service = new RankingService(db, Accounts(edition.Id, team, absent).Object);
        var admin = CoreTestDatabase.Admin();

        await service.CreateRankingsFromEtap1SeriesAsync(admin, edition.Id, first.Id);
        await service.CreateRankingsFromEtap1SeriesAsync(admin, edition.Id, second.Id);
        await service.GenereteEditionTotalRanking(admin, edition.Id);

        var (rows, pagination) = await service.GetEditionRankingDataAsync(admin, edition.Tier2RankingTotalId, edition.Id, new());
        Assert.Equal(2, pagination.TotalNumber);
        Assert.Collection(rows,
            row =>
            {
                Assert.Equal(team.Name, row.TeamName);
                Assert.Equal((1, 3), (row.PointsAchived, row.PointsMax));
            },
            row =>
            {
                Assert.Equal(absent.Name, row.TeamName);
                Assert.Equal((0, 3), (row.PointsAchived, row.PointsMax));
            });
    }

    [Fact]
    public async Task GenerateTotal_LegacyRowsJoinOnlyAnUnambiguousTeamName()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var first = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, name: "Legacy series");
        var second = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, name: "Current series");
        var unique = Row(second.Tier1Ranking, "Unique name", 3, 4);
        unique.SourceTeamId = Guid.NewGuid();
        unique.SchoolName = "Example School";
        unique.SchoolCity = "City";
        var firstDuplicate = Row(second.Tier1Ranking, "Shared name", 3, 4);
        firstDuplicate.SourceTeamId = Guid.NewGuid();
        var secondDuplicate = Row(second.Tier1Ranking, "Shared name", 1, 4);
        secondDuplicate.SourceTeamId = Guid.NewGuid();
        db.Etap1Series.AddRange(first, second);
        db.RankingDatas.AddRange(Row(first.Tier1Ranking, "Unique name", 1, 2),
            Row(first.Tier1Ranking, "Shared name", 2, 3), unique, firstDuplicate, secondDuplicate);
        await db.SaveChangesAsync();
        var service = new RankingService(db, Accounts(edition.Id).Object);

        await service.GenereteEditionTotalRanking(CoreTestDatabase.Admin(), edition.Id);

        var totals = await db.RankingDatas.AsNoTracking().Where(row => row.RankingId == edition.Tier1RankingTotalId).ToListAsync();
        Assert.Equal(4, totals.Count);
        var matched = Assert.Single(totals, row => row.SourceTeamId == unique.SourceTeamId);
        Assert.Equal((4, 6), (matched.PointsAchived, matched.PointsMax));
        Assert.Equal((unique.SchoolName, unique.SchoolCity), (matched.SchoolName, matched.SchoolCity));
        var ambiguous = Assert.Single(totals, row => row.SourceTeamId == null);
        Assert.Equal("Shared name", ambiguous.TeamName);
        Assert.Equal((2, 3), (ambiguous.PointsAchived, ambiguous.PointsMax));
        var firstRow = Assert.Single(totals, row => row.SourceTeamId == firstDuplicate.SourceTeamId);
        var secondRow = Assert.Single(totals, row => row.SourceTeamId == secondDuplicate.SourceTeamId);
        Assert.Equal((3, 4), (firstRow.PointsAchived, firstRow.PointsMax));
        Assert.Equal((1, 4), (secondRow.PointsAchived, secondRow.PointsMax));
    }
}
