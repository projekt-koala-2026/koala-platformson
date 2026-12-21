using koala.src.Modules.Core.Services;
using koala.src.Shared;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class RankingServiceTests
{
    [Theory]
    [InlineData(false, false, 1, 1)]
    [InlineData(true, false, 2, 1)]
    [InlineData(false, true, 1, 2)]
    [InlineData(true, true, 2, 2)]
    public async Task SeriesScoring_EachTaskFlagControlsOnlyItsOwnTier(bool primaryFlag, bool secondaryFlag,
        int expectedPrimary, int expectedSecondary)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var series = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED);
        var primary = Team(edition.Id, CompetitionTiers.TIER_1, "Primary team");
        var secondary = Team(edition.Id, CompetitionTiers.TIER_2, "Secondary team");
        var common = CoreTestDatabase.Part(CoreTestDatabase.Task(series, name: "Shared baseline"));
        var candidate = CoreTestDatabase.Part(CoreTestDatabase.Task(series, primaryFlag, secondaryFlag, "Flagged task"));
        db.TaskSubmissions.AddRange(Reviewed(common, primary.TeamId, true), Reviewed(common, secondary.TeamId, true),
            Reviewed(candidate, primary.TeamId, true), Reviewed(candidate, secondary.TeamId, true));
        await db.SaveChangesAsync();
        var service = new RankingService(db, Accounts(edition.Id, primary, secondary).Object);

        await service.CreateRankingsFromEtap1SeriesAsync(CoreTestDatabase.Admin(), edition.Id, series.Id);

        var rows = await db.RankingDatas.AsNoTracking().ToListAsync();
        Assert.Equal(2, rows.Count);
        var primaryRow = Assert.Single(rows, row => row.RankingId == series.Tier1RankingId);
        var secondaryRow = Assert.Single(rows, row => row.RankingId == series.Tier2RankingId);
        Assert.Equal(primary.TeamId, primaryRow.SourceTeamId);
        Assert.Equal(secondary.TeamId, secondaryRow.SourceTeamId);
        Assert.Equal((expectedPrimary, expectedPrimary), (primaryRow.PointsAchived, primaryRow.PointsMax));
        Assert.Equal((expectedSecondary, expectedSecondary), (secondaryRow.PointsAchived, secondaryRow.PointsMax));
    }

    [Theory]
    [InlineData(true, true, null, 1)]
    [InlineData(true, true, false, 1)]
    [InlineData(false, true, true, 0)]
    [InlineData(true, false, true, 0)]
    [InlineData(false, false, true, 0)]
    [InlineData(null, true, true, 0)]
    [InlineData(true, null, true, 0)]
    [InlineData(null, null, null, 0)]
    public async Task SeriesScoring_TwoPartTaskUsesFinalReviewsAndIsWorthOnePoint(bool? firstReview,
        bool? secondReview, bool? automaticReview, int expectedPoints)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var series = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED);
        var team = Team(edition.Id, CompetitionTiers.TIER_2, "Team");
        var task = CoreTestDatabase.Task(series);
        var firstPart = CoreTestDatabase.Part(task, "First part");
        var secondPart = CoreTestDatabase.Part(task, "Second part");
        db.TaskParts.AddRange(firstPart, secondPart);
        foreach (var (part, review) in new[] { (firstPart, firstReview), (secondPart, secondReview) })
        {
            if (review is bool score)
            {
                var submission = Reviewed(part, team.TeamId, score);
                submission.AutoReviewState = automaticReview;
                db.TaskSubmissions.Add(submission);
            }
        }
        await db.SaveChangesAsync();
        var service = new RankingService(db, Accounts(edition.Id, team).Object);

        await service.CreateRankingsFromEtap1SeriesAsync(CoreTestDatabase.Admin(), edition.Id, series.Id);

        var row = await db.RankingDatas.AsNoTracking().SingleAsync();
        Assert.Equal(series.Tier2RankingId, row.RankingId);
        Assert.Equal((expectedPoints, 1), (row.PointsAchived, row.PointsMax));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task SeriesSnapshot_SchoolRenameOrDeletionDoesNotRewriteAnExistingResult(bool rename)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var series = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED);
        var school = RankingSchool();
        var team = Team(edition.Id, CompetitionTiers.TIER_1, "Team") with { SchoolId = school.Id };
        var part = CoreTestDatabase.Part(CoreTestDatabase.Task(series));
        db.Schools.Add(school);
        db.TaskSubmissions.Add(Reviewed(part, team.TeamId, true));
        await db.SaveChangesAsync();
        var service = new RankingService(db, Accounts(edition.Id, team).Object);
        var admin = CoreTestDatabase.Admin();
        await service.CreateRankingsFromEtap1SeriesAsync(admin, edition.Id, series.Id);

        if (rename)
        {
            school.NameFull = "Renamed school";
            school.City = "New city";
        }
        else
        {
            db.Schools.Remove(school);
        }
        await db.SaveChangesAsync();

        var (rows, _) = await service.GetEtap1SeriesRankingDataAsync(admin, series.Tier1RankingId, series.Id, new());
        var row = Assert.Single(rows);
        Assert.Equal(("Original school", "Original city"), (row.SchoolName, row.SchoolCity));
        Assert.Equal((1, 1), (row.PointsAchived, row.PointsMax));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task SeriesSnapshot_MissingSchoolDoesNotPreventScoringOrBorrowAnotherSchool(bool hasUnknownSchoolId)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var series = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED);
        var team = Team(edition.Id, CompetitionTiers.TIER_1, "Team") with
        {
            SchoolId = hasUnknownSchoolId ? Guid.NewGuid() : null
        };
        db.Schools.Add(RankingSchool());
        db.TaskSubmissions.Add(Reviewed(CoreTestDatabase.Part(CoreTestDatabase.Task(series)), team.TeamId, true));
        await db.SaveChangesAsync();
        var service = new RankingService(db, Accounts(edition.Id, team).Object);

        await service.CreateRankingsFromEtap1SeriesAsync(CoreTestDatabase.Admin(), edition.Id, series.Id);

        var row = await db.RankingDatas.AsNoTracking().SingleAsync();
        Assert.Equal(team.TeamId, row.SourceTeamId);
        Assert.Equal((1, 1), (row.PointsAchived, row.PointsMax));
        Assert.Null(row.SchoolName);
        Assert.Null(row.SchoolCity);
    }

    private static School RankingSchool() => new()
    {
        Id = Guid.NewGuid(), NameFull = "Original school", NameShort = "OS", Rspo = "12345",
        State = "State", City = "Original city", Road = "Main Street", Building = "1",
        Type = SchoolTypes.TYPE_3_TIER_1, Tier = CompetitionTiers.TIER_1, Email = "school@example.test",
        Version = 1, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow
    };
}
