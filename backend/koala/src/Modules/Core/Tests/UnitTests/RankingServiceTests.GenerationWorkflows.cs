using koala.src.Modules.Core.Dtos;
using koala.src.Modules.Core.Entities;
using koala.src.Modules.Core.Services;
using koala.src.Shared;
using Microsoft.EntityFrameworkCore;
using Moq;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class RankingServiceTests
{
    public enum FullRankingOutcome { AllCorrect, UnansweredPart, ConflictAccepted, ConflictRejected, AppealAfterClosure }

    public static IEnumerable<object[]> FullRankingWorkflowCases()
    {
        foreach (var tier in new[] { CompetitionTiers.TIER_1, CompetitionTiers.TIER_2 })
        foreach (var incompleteRoster in new[] { false, true })
        foreach (var outcome in Enum.GetValues<FullRankingOutcome>())
            yield return [tier, incompleteRoster, outcome];
    }

    [Theory]
    [MemberData(nameof(FullRankingWorkflowCases))]
    public async Task RankingWorkflow_SubmitReviewCloseGenerateAndPublishAcrossBothTiers(string tier, bool incompleteRoster,
        FullRankingOutcome outcome)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_ACTIVE);
        var earlier = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, expired: true, name: "Earlier series");
        var series = CoreTestDatabase.Series(edition, name: "Current series");
        bool primary = tier == CompetitionTiers.TIER_1;
        var school = RankingSchool();
        school.Tier = tier;
        var team = Team(edition.Id, tier, "Target team") with { SchoolId = school.Id, MemberCount = incompleteRoster ? 2 : 3 };
        var other = Team(edition.Id, primary ? CompetitionTiers.TIER_2 : CompetitionTiers.TIER_1, "Other category");
        var oldPart = CoreTestDatabase.Part(CoreTestDatabase.Task(earlier));
        var shared = CoreTestDatabase.Task(series, name: "Two-part shared task");
        var firstPart = CoreTestDatabase.Part(shared, "First part");
        var lastPart = CoreTestDatabase.Part(shared, "Decisive part");
        var ownPart = CoreTestDatabase.Part(CoreTestDatabase.Task(series, primary, !primary, "Target category task"));
        var otherPart = CoreTestDatabase.Part(CoreTestDatabase.Task(series, !primary, primary, "Other category task"));
        db.Schools.Add(school);
        db.TaskParts.AddRange(firstPart, lastPart, ownPart, otherPart);
        db.TaskSubmissions.AddRange(Reviewed(oldPart, team.TeamId, true), Reviewed(oldPart, other.TeamId, true));
        await db.SaveChangesAsync();

        var reviewer1 = Guid.NewGuid();
        var reviewer2 = Guid.NewGuid();
        var account = Accounts(edition.Id, team, other);
        account.Setup(a => a.Internal_GetTeamInfo(team.TeamId)).ReturnsAsync(team);
        account.Setup(a => a.Internal_GetTeamInfo(other.TeamId)).ReturnsAsync(other);
        account.Setup(a => a.Internal_GetTeamForCaptainAsync(team.CaptainId)).ReturnsAsync(team);
        account.Setup(a => a.Internal_GetReviewerIdsAsync(It.Is<List<Guid>>(ids => ids.SequenceEqual(new[] { reviewer1, reviewer2 }))))
            .ReturnsAsync([reviewer1, reviewer2]);
        var tasks = new TaskService(db, account.Object);
        var editions = new EditionService(db, account.Object, string.Empty);
        var rankings = new RankingService(db, account.Object);
        var admin = CoreTestDatabase.Admin();
        var captain = RankingCaller(RoleNames.NAME_TEAM_CAPTAIN, team.CaptainId);
        var peerCaptain = RankingCaller(RoleNames.NAME_TEAM_CAPTAIN, other.CaptainId);
        var firstReviewer = RankingCaller(RoleNames.NAME_ORGANIZATION_REVIEWER, reviewer1);
        var secondReviewer = RankingCaller(RoleNames.NAME_ORGANIZATION_REVIEWER, reviewer2);
        var targetRankingId = primary ? series.Tier1RankingId : series.Tier2RankingId;
        var otherRankingId = primary ? series.Tier2RankingId : series.Tier1RankingId;
        var targetTotalId = primary ? edition.Tier1RankingTotalId : edition.Tier2RankingTotalId;
        var earlierRankingId = primary ? earlier.Tier1RankingId : earlier.Tier2RankingId;

        await rankings.CreateRankingsFromEtap1SeriesAsync(admin, edition.Id, earlier.Id);
        var preserved = await db.RankingDatas.AsNoTracking().SingleAsync(row => row.RankingId == earlierRankingId);
        var earlyTotal = await Assert.ThrowsAsync<KoalaException>(() => rankings.GenereteEditionTotalRanking(admin, edition.Id));
        Assert.Equal(KoalaErrorCodes.Conflict, earlyTotal.ErrorCode);

        var seedAnswer = await tasks.UpdateTaskSubmissionTeamAsync(captain, series.Id, firstPart.Id, team.TeamId, new("draft answer", 0));
        var latest = await tasks.UpdateTaskSubmissionTeamAsync(captain, series.Id, firstPart.Id, team.TeamId, new("final answer", seedAnswer.Version!.Value));
        Assert.Equal(2, latest.Version);
        await tasks.UpdateTaskSubmissionTeamAsync(captain, series.Id, ownPart.Id, team.TeamId, new("correct answer", 0));
        bool missing = outcome == FullRankingOutcome.UnansweredPart;
        if (!missing)
            await tasks.UpdateTaskSubmissionTeamAsync(captain, series.Id, lastPart.Id, team.TeamId, new("decisive answer", 0));
        foreach (var part in new[] { firstPart, lastPart, otherPart })
            await tasks.UpdateTaskSubmissionTeamAsync(peerCaptain, series.Id, part.Id, other.TeamId, new("peer answer", 0));

        series.AnswerClose = DateTime.UtcNow.AddHours(-1);
        await db.SaveChangesAsync();
        var unreviewed = await Assert.ThrowsAsync<KoalaException>(() => editions.CloseEtap1SeriesAsync(admin, edition.Id, series.Id));
        Assert.Equal(KoalaErrorCodes.Conflict, unreviewed.ErrorCode);
        foreach (var task in new[] { shared, ownPart.TaskItem, otherPart.TaskItem })
            await tasks.AssignReviewersAsync(admin, series.Id, task.Id, new(reviewer1, reviewer2));

        async Task ScoreAsync(TaskPart part, Guid teamId, bool first, bool second)
        {
            await tasks.UpsertScoreByReviewerAsync(firstReviewer, reviewer1, part.Id, teamId, series.Id, new(first));
            await tasks.UpsertScoreByReviewerAsync(secondReviewer, reviewer2, part.Id, teamId, series.Id, new(second));
        }

        await ScoreAsync(firstPart, team.TeamId, true, true);
        await ScoreAsync(ownPart, team.TeamId, true, true);
        foreach (var part in new[] { firstPart, lastPart, otherPart })
            await ScoreAsync(part, other.TeamId, true, true);

        bool conflict = outcome is FullRankingOutcome.ConflictAccepted or FullRankingOutcome.ConflictRejected;
        if (!missing)
        {
            bool appeal = outcome == FullRankingOutcome.AppealAfterClosure;
            await ScoreAsync(lastPart, team.TeamId, !appeal, !appeal && !conflict);
        }

        var (pending, _) = await tasks.GetTaskSubmissionsTeamAsync(captain, series.Id, team.TeamId, new());
        Assert.Equal(missing ? 2 : 3, pending.Count);
        Assert.Equal("final answer", Assert.Single(pending, row => row.TaskPartId == firstPart.Id).Submission);
        Assert.All(pending, row =>
        {
            Assert.Equal(TaskSubmissionStates.STATE_SUBMITTED, row.State);
            Assert.Null(row.Version);
        });
        if (conflict)
        {
            var closeError = await Assert.ThrowsAsync<KoalaException>(() => editions.CloseEtap1SeriesAsync(admin, edition.Id, series.Id));
            Assert.Equal(KoalaErrorCodes.Conflict, closeError.ErrorCode);
            var (conflicts, pagination) = await tasks.GetAdminReviewConflictsAsync(admin, new(), series.Id);
            var question = Assert.Single(conflicts);
            Assert.Equal((team.TeamId, lastPart.Id, 1), (question.TeamId, question.TaskPartId, pagination.TotalNumber));
            await tasks.ResolveReviewConflictAsync(admin, series.Id, lastPart.Id, team.TeamId,
                new(outcome == FullRankingOutcome.ConflictAccepted, question.Version!.Value));
        }

        await editions.CloseEtap1SeriesAsync(admin, edition.Id, series.Id);
        await rankings.CreateRankingsFromEtap1SeriesAsync(admin, edition.Id, series.Id);
        await rankings.GenereteEditionTotalRanking(admin, edition.Id);
        int expectedScore = outcome is FullRankingOutcome.AllCorrect or FullRankingOutcome.ConflictAccepted ? 2 : 1;
        var ownRow = await db.RankingDatas.AsNoTracking().SingleAsync(row => row.RankingId == targetRankingId);
        Assert.Equal(expectedScore, ownRow.PointsAchived);

        if (outcome == FullRankingOutcome.AppealAfterClosure)
        {
            var (catalog, _) = await tasks.GetAdminTeamSubmissionsAsync(admin, series.Id, team.TeamId, new(), shared.Id);
            var answer = Assert.Single(catalog, row => row.TaskPartId == lastPart.Id);
            await tasks.UpdateAdminSubmissionReviewAsync(admin, series.Id, team.TeamId, lastPart.Id, new(true, answer.Version!.Value));
            Assert.Equal(1, (await db.RankingDatas.AsNoTracking().SingleAsync(row => row.RankingId == targetRankingId)).PointsAchived);
            await rankings.CreateRankingsFromEtap1SeriesAsync(admin, edition.Id, series.Id);
            await rankings.GenereteEditionTotalRanking(admin, edition.Id);
            expectedScore = 2;
            var rebuilt = await db.RankingDatas.AsNoTracking().SingleAsync(row => row.RankingId == targetRankingId);
            Assert.NotEqual(ownRow.Id, rebuilt.Id);
        }

        var notPublished = await Assert.ThrowsAsync<KoalaException>(() => rankings.GetEtap1SeriesRankingDataAsync(captain, targetRankingId, series.Id, new()));
        Assert.Equal(KoalaErrorCodes.RankingNotFound, notPublished.ErrorCode);
        await rankings.MakeSeriesRankingPublicAsync(admin, series.Id);
        await rankings.MakeTotalRankingPublicAsync(admin, edition.Id);
        var (seriesRows, _) = await rankings.GetEtap1SeriesRankingDataAsync(admin, targetRankingId, series.Id,
            new(SortBy: RankingDataSortBy.SchoolCity, SchoolCity: school.City));
        var target = Assert.Single(seriesRows);
        Assert.Equal((expectedScore, 2, school.NameFull, school.City, incompleteRoster),
            (target.PointsAchived, target.PointsMax, target.SchoolName, target.SchoolCity, target.IsPointsCensored));
        var peer = await db.RankingDatas.AsNoTracking().SingleAsync(row => row.RankingId == otherRankingId);
        Assert.Equal((other.TeamId, 2, 2, false), (peer.SourceTeamId, peer.PointsAchived, peer.PointsMax, peer.IsPointsCensored));
        Assert.True(await db.RankingDatas.AnyAsync(row => row.Id == preserved.Id && row.PointsAchived == 1));

        var total = Assert.Single((await rankings.GetEditionRankingDataAsync(admin, targetTotalId, edition.Id, new())).Item1);
        Assert.Equal((expectedScore + 1, 3, incompleteRoster), (total.PointsAchived, total.PointsMax, total.IsPointsCensored));
        var captainTotal = Assert.Single((await rankings.GetEditionRankingDataAsync(captain, targetTotalId, edition.Id, new())).Item1);
        Assert.Equal(team.TeamId, captainTotal.TeamId);
        Assert.Equal(incompleteRoster ? (int?)null : expectedScore + 1, captainTotal.PointsAchived);
        var publicTotal = Assert.Single((await rankings.GetEditionRankingDataAsync(null, targetTotalId, edition.Id, new())).Item1);
        Assert.Null(publicTotal.TeamId);
        Assert.Equal(captainTotal.PointsAchived, publicTotal.PointsAchived);
    }
}
