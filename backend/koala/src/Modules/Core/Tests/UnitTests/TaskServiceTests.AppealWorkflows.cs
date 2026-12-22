using System.Security.Claims;
using koala.src.Modules.Core.Data;
using koala.src.Modules.Core.Entities;
using koala.src.Modules.Core.Services;
using koala.src.Shared;
using koala.src.Shared.Account;
using Microsoft.EntityFrameworkCore;
using Moq;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class TaskServiceTests
{
    public enum AppealPartShape { SinglePart, OtherPartCorrect, OtherPartIncorrect, OtherPartUnanswered }
    public enum AppealRankingHistory { OneSeries, TwoGeneratedSeries, PreviousSeriesWithoutTeamLink }
    public enum AppealPublication { Private, SeriesOnly, TotalOnly }

    private static readonly string[] AppealTiers = [CompetitionTiers.TIER_1, CompetitionTiers.TIER_2];
    private static readonly bool[] AppealOutcomes = [false, true];

    public static IEnumerable<object[]> AppealRebuildCases()
    {
        foreach (var tier in AppealTiers)
        foreach (var score in AppealOutcomes)
        foreach (var shape in Enum.GetValues<AppealPartShape>())
        foreach (var published in AppealOutcomes)
        foreach (var history in Enum.GetValues<AppealRankingHistory>())
            yield return [tier, score, shape, published, history];
    }

    [Theory]
    [MemberData(nameof(AppealRebuildCases))]
    public async Task TeamDefendsClosedSeriesAnswer_AdminCorrectionAndRebuildAgree(string tier, bool correctedScore,
        AppealPartShape shape, bool published, AppealRankingHistory history)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_ACTIVE);
        edition.AreRankingsPublic = published;
        var series = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, true, "Appealed series");
        series.AreRankingsPublic = published;
        db.Etap1Series.Add(series);
        var school = AppealSchool(tier);
        db.Schools.Add(school);
        var team = CompetitionTeam(series, tier) with { Name = "Challenging team", SchoolId = school.Id };
        var opponent = CompetitionTeam(series, tier) with { Name = "Other team" };
        var task = CoreTestDatabase.Task(series, name: "Challenged task");
        var part = CoreTestDatabase.Part(task, "Appealed part");
        var answer = AddReviewAnswer(db, part, team.TeamId, !correctedScore, !correctedScore, "Challenged answer");
        AddReviewAnswer(db, part, opponent.TeamId, true, true);
        if (shape != AppealPartShape.SinglePart)
        {
            var otherPart = CoreTestDatabase.Part(task, "Other part");
            AddReviewAnswer(db, otherPart, opponent.TeamId, true, true);
            if (shape != AppealPartShape.OtherPartUnanswered)
            {
                bool correct = shape == AppealPartShape.OtherPartCorrect;
                AddReviewAnswer(db, otherPart, team.TeamId, correct, correct);
            }
        }

        Etap1Series? previousSeries = null;
        if (history != AppealRankingHistory.OneSeries)
        {
            previousSeries = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, true, "Earlier series");
            db.Etap1Series.Add(previousSeries);
            if (history == AppealRankingHistory.TwoGeneratedSeries)
            {
                var previousPart = CoreTestDatabase.Part(CoreTestDatabase.Task(previousSeries));
                AddReviewAnswer(db, previousPart, team.TeamId, true, true);
                AddReviewAnswer(db, previousPart, opponent.TeamId, false, false);
            }
            else
            {
                var header = tier == CompetitionTiers.TIER_2 ? previousSeries.Tier2Ranking : previousSeries.Tier1Ranking;
                db.RankingDatas.Add(AppealRankRow(header, team.Name, 1, 1, null));
            }
        }
        await db.SaveChangesAsync();

        var account = AppealAccounts(edition.Id, team, opponent);
        var tasks = new TaskService(db, account.Object);
        var rankings = new RankingService(db, account.Object);
        var admin = CoreTestDatabase.Admin();
        var captain = Captain(team.CaptainId);
        if (history == AppealRankingHistory.TwoGeneratedSeries)
            await rankings.CreateRankingsFromEtap1SeriesAsync(admin, edition.Id, previousSeries!.Id);
        await BuildAppealRankingsAsync(rankings, admin, series);

        var rankingId = AppealSeriesRankingId(series, tier);
        var totalId = AppealTotalRankingId(edition, tier);
        int previousPoints = history == AppealRankingHistory.OneSeries ? 0 : 1;
        bool wholeTaskCanPass = shape is AppealPartShape.SinglePart or AppealPartShape.OtherPartCorrect;
        int originalScore = !correctedScore && wholeTaskCanPass ? 1 : 0;
        int revisedScore = correctedScore && wholeTaskCanPass ? 1 : 0;
        var oldRank = await FindAppealRankAsync(db, rankingId, team.TeamId);
        Assert.Equal(originalScore, oldRank.PointsAchived);
        Assert.Equal(originalScore + previousPoints, (await FindAppealRankAsync(db, totalId, team.TeamId)).PointsAchived);

        var original = await tasks.GetTaskSubmissionTeamAsync(captain, series.Id, part.Id, team.TeamId);
        Assert.Equal(AppealVerdict(!correctedScore), original.State);
        var (catalog, _) = await tasks.GetAdminTeamSubmissionsAsync(admin, series.Id, team.TeamId, new(), task.Id);
        var challenged = Assert.Single(catalog, item => item.TaskPartId == part.Id);
        Assert.Equal("Challenged answer", challenged.Submission);
        Assert.Equal((answer.Reviewer1Id, answer.Reviewer2Id), (challenged.Reviewer1Id, challenged.Reviewer2Id));
        Assert.NotNull(challenged.Version);

        var correction = await tasks.UpdateAdminSubmissionReviewAsync(admin, series.Id, team.TeamId, part.Id, new(correctedScore, challenged.Version.Value));
        Assert.Equal((correctedScore, correctedScore, correctedScore),
            (correction.Review1Score, correction.Review2Score, correction.AutoReviewState));
        Assert.Equal(AppealVerdict(correctedScore), correction.State);
        Assert.Equal((challenged.Reviewer1Id, challenged.Reviewer2Id), (correction.Reviewer1Id, correction.Reviewer2Id));
        Assert.Equal(challenged.Version.Value + 1, correction.Version);
        Assert.Equal(originalScore, (await FindAppealRankAsync(db, rankingId, team.TeamId)).PointsAchived);
        var corrected = await tasks.GetTaskSubmissionTeamAsync(captain, series.Id, part.Id, team.TeamId);
        Assert.Equal(original with { State = AppealVerdict(correctedScore) }, corrected);
        AssertHiddenReviews(corrected);

        await BuildAppealRankingsAsync(rankings, admin, series);

        var newRank = await FindAppealRankAsync(db, rankingId, team.TeamId);
        var total = await FindAppealRankAsync(db, totalId, team.TeamId);
        Assert.NotEqual(oldRank.Id, newRank.Id);
        Assert.Equal((revisedScore, 1), (newRank.PointsAchived, newRank.PointsMax));
        Assert.Equal((revisedScore + previousPoints, previousPoints + 1), (total.PointsAchived, total.PointsMax));
        Assert.Equal((school.NameFull, school.City), (total.SchoolName, total.SchoolCity));
        Assert.Equal(1, (await FindAppealRankAsync(db, rankingId, opponent.TeamId)).PointsAchived);
        var visible = await rankings.GetEditionRankingsAsync(null!, edition.Id);
        Assert.Equal(published, visible.Any(item => item.RankingId == rankingId));
        Assert.Equal(published, visible.Any(item => item.RankingId == totalId));
        if (published)
        {
            var (rows, _) = await rankings.GetEtap1SeriesRankingDataAsync(null!, rankingId, series.Id, new());
            Assert.Equal(revisedScore > 0, rows.Any(item => item.TeamName == team.Name));
        }
    }

    public static IEnumerable<object[]> ConflictDefenseCases()
    {
        foreach (var tier in AppealTiers)
        foreach (var firstScore in AppealOutcomes)
        foreach (var verdict in AppealOutcomes)
        foreach (var multipart in AppealOutcomes)
        foreach (var useConflictEndpoint in AppealOutcomes)
            yield return [tier, firstScore, verdict, multipart, useConflictEndpoint];
    }

    [Theory]
    [MemberData(nameof(ConflictDefenseCases))]
    public async Task TeamDefendsConflictingAnswer_AdministratorUnlocksClosingAndGeneration(string tier,
        bool firstScore, bool verdict, bool multipart, bool useConflictEndpoint)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var series = AddSubedition(db, DateTime.UtcNow.AddHours(-2));
        var team = CompetitionTeam(series, tier);
        var task = CoreTestDatabase.Task(series);
        var disputed = CoreTestDatabase.Part(task, "Conflicting part");
        var submission = AddReviewAnswer(db, disputed, team.TeamId, firstScore, !firstScore);
        var oldReviewer = submission.Reviewer1Id!.Value;
        TaskPartSubmission? pending = null;
        if (multipart)
        {
            pending = AddReviewAnswer(db, CoreTestDatabase.Part(task, "Part awaiting a replacement reviewer"), team.TeamId, null, true);
            pending.Reviewer1Id = oldReviewer;
        }
        await db.SaveChangesAsync();
        var account = AppealAccounts(series.EditionId, team);
        var tasks = new TaskService(db, account.Object);
        var rankings = new RankingService(db, account.Object);
        var editions = new EditionService(db, account.Object, string.Empty);
        var admin = CoreTestDatabase.Admin();
        var captain = Captain(team.CaptainId);

        var blockedClose = await Assert.ThrowsAsync<KoalaException>(() => editions.CloseEtap1SeriesAsync(admin, series.EditionId, series.Id));
        var blockedRank = await Assert.ThrowsAsync<KoalaException>(() => rankings.CreateRankingsFromEtap1SeriesAsync(admin, series.EditionId, series.Id));
        Assert.Equal(KoalaErrorCodes.Conflict, blockedClose.ErrorCode);
        Assert.Equal(KoalaErrorCodes.Conflict, blockedRank.ErrorCode);
        Assert.Empty(await db.RankingDatas.AsNoTracking().ToListAsync());
        var (conflicts, _) = await tasks.GetAdminReviewConflictsAsync(admin, new(), series.Id);
        Assert.Equal(TaskSubmissionStates.STATE_CONFLICT, Assert.Single(conflicts).State);
        var before = await tasks.GetTaskSubmissionTeamAsync(captain, series.Id, disputed.Id, team.TeamId);
        Assert.Equal(TaskSubmissionStates.STATE_SUBMITTED, before.State);

        var replacement = Guid.NewGuid();
        account.Setup(a => a.Internal_GetReviewerIdsAsync(It.Is<List<Guid>>(ids => ids.Count == 1 && ids[0] == replacement)))
            .ReturnsAsync(new List<Guid> { replacement });
        await tasks.UpdateAssignedReviewer(admin, series.Id, task.Id, new(oldReviewer, replacement));
        var updatedConflict = Assert.Single((await tasks.GetAdminReviewConflictsAsync(admin, new(), series.Id)).Item1);
        Assert.Equal(replacement, updatedConflict.Reviewer1Id);
        Assert.Equal(firstScore, updatedConflict.Review1Score);
        Assert.Equal(!firstScore, updatedConflict.Review2Score);
        if (pending != null)
        {
            Assert.Equal(replacement, pending.Reviewer1Id);
            await tasks.UpsertScoreByReviewerAsync(Reviewer(replacement), replacement, pending.TaskPartId, team.TeamId, series.Id, new(true));
        }

        var decision = useConflictEndpoint
            ? await tasks.ResolveReviewConflictAsync(admin, series.Id, disputed.Id, team.TeamId, new(verdict, submission.Version))
            : await tasks.UpdateAdminSubmissionReviewAsync(admin, series.Id, team.TeamId, disputed.Id, new(verdict, submission.Version));

        Assert.Equal(AppealVerdict(verdict), decision.State);
        Assert.Equal(before, await tasks.GetTaskSubmissionTeamAsync(captain, series.Id, disputed.Id, team.TeamId));
        Assert.Empty((await tasks.GetAdminReviewConflictsAsync(admin, new(), series.Id)).Item1);
        await editions.CloseEtap1SeriesAsync(admin, series.EditionId, series.Id);
        await BuildAppealRankingsAsync(rankings, admin, series);

        var after = await tasks.GetTaskSubmissionTeamAsync(captain, series.Id, disputed.Id, team.TeamId);
        Assert.Equal(AppealVerdict(verdict), after.State);
        AssertHiddenReviews(after);
        var rank = await FindAppealRankAsync(db, AppealSeriesRankingId(series, tier), team.TeamId);
        Assert.Equal((verdict ? 1 : 0, 1), (rank.PointsAchived, rank.PointsMax));
    }

    public static IEnumerable<object[]> AppealArchiveCases()
    {
        foreach (var tier in AppealTiers)
        foreach (var score in AppealOutcomes)
        foreach (var publication in Enum.GetValues<AppealPublication>())
        foreach (var twoSeries in AppealOutcomes)
            yield return [tier, score, publication, twoSeries];
    }

    [Theory]
    [MemberData(nameof(AppealArchiveCases))]
    public async Task FinalEditionClosure_ArchivesCorrectedRankAndEndsTheAppealAccess(string tier, bool score,
        AppealPublication publication, bool twoSeries)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_ACTIVE);
        edition.AreRankingsPublic = publication == AppealPublication.TotalOnly;
        var series = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, true);
        series.AreRankingsPublic = publication == AppealPublication.SeriesOnly;
        var school = AppealSchool(tier);
        db.Schools.Add(school);
        var team = CompetitionTeam(series, tier) with { SchoolId = school.Id };
        var part = CoreTestDatabase.Part(CoreTestDatabase.Task(series));
        AddReviewAnswer(db, part, team.TeamId, !score, !score);
        var earlier = twoSeries ? CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, true, "Earlier") : null;
        if (earlier != null)
            AddReviewAnswer(db, CoreTestDatabase.Part(CoreTestDatabase.Task(earlier)), team.TeamId, true, true);
        await db.SaveChangesAsync();
        var foreignEdition = CoreTestDatabase.Edition();
        var foreignRow = AppealRankRow(foreignEdition.Tier1RankingTotal, "Foreign team", 6, 8, Guid.NewGuid());
        db.Editions.Add(foreignEdition);
        db.RankingDatas.Add(foreignRow);
        await db.SaveChangesAsync();

        var account = AppealAccounts(edition.Id, team);
        account.Setup(a => a.Internal_DeleteUserAndTeamDataAfterEditionCloses(edition.Id)).Returns(async () =>
        {
            Assert.Null((await db.RankingDatas.AsNoTracking().SingleAsync(r => r.RankingId == AppealSeriesRankingId(series, tier))).SourceTeamId);
            Assert.Empty(await db.TaskSubmissions.ToListAsync());
        });
        var tasks = new TaskService(db, account.Object);
        var rankings = new RankingService(db, account.Object);
        var editions = new EditionService(db, account.Object, string.Empty);
        var admin = CoreTestDatabase.Admin();
        if (earlier != null)
            await rankings.CreateRankingsFromEtap1SeriesAsync(admin, edition.Id, earlier.Id);
        await BuildAppealRankingsAsync(rankings, admin, series);
        await tasks.UpdateAdminSubmissionReviewAsync(admin, series.Id, team.TeamId, part.Id, new(score, 1));
        await BuildAppealRankingsAsync(rankings, admin, series);

        await editions.EditionCloseAsync(admin, edition.Id);

        var detail = await Assert.ThrowsAsync<KoalaException>(() => tasks.GetTaskSubmissionTeamAsync(Captain(team.CaptainId), series.Id, part.Id, team.TeamId));
        var list = await Assert.ThrowsAsync<KoalaException>(() => tasks.GetAdminTeamSubmissionsAsync(admin, series.Id, team.TeamId, new(), null));
        var write = await Assert.ThrowsAsync<KoalaException>(() => tasks.UpdateAdminSubmissionReviewAsync(admin, series.Id, team.TeamId, part.Id, new(!score, 2)));
        Assert.Equal(KoalaErrorCodes.TaskSubmissionNotFound, detail.ErrorCode);
        Assert.Equal(KoalaErrorCodes.EditionNotFound, list.ErrorCode);
        Assert.Equal(KoalaErrorCodes.TaskSubmissionNotFound, write.ErrorCode);

        var archived = await db.RankingDatas.AsNoTracking().Where(r => r.Id != foreignRow.Id).ToListAsync();
        Assert.Equal(twoSeries ? 3 : 2, archived.Count);
        Assert.All(archived, row =>
        {
            Assert.Null(row.SourceTeamId);
            Assert.Equal((school.NameFull, school.City), (row.SchoolName, row.SchoolCity));
        });
        Assert.Equal(score ? 1 : 0, Assert.Single(archived, r => r.RankingId == AppealSeriesRankingId(series, tier)).PointsAchived);
        Assert.Equal((score ? 1 : 0) + (twoSeries ? 1 : 0),
            Assert.Single(archived, r => r.RankingId == AppealTotalRankingId(edition, tier)).PointsAchived);
        Assert.Equal(foreignRow.SourceTeamId, (await db.RankingDatas.AsNoTracking().SingleAsync(r => r.Id == foreignRow.Id)).SourceTeamId);
        var publicRanks = await rankings.GetEditionRankingsAsync(null!, edition.Id);
        Assert.Equal(publication == AppealPublication.Private ? 0 : 2, publicRanks.Count);
        account.Verify(a => a.Internal_DeleteUserAndTeamDataAfterEditionCloses(edition.Id), Times.Once);
    }

    private static string AppealVerdict(bool score) => score ? TaskSubmissionStates.STATE_PASS : TaskSubmissionStates.STATE_FAIL;

    private static Guid AppealSeriesRankingId(Etap1Series series, string tier) =>
        tier == CompetitionTiers.TIER_2 ? series.Tier2RankingId : series.Tier1RankingId;

    private static Guid AppealTotalRankingId(Edition edition, string tier) =>
        tier == CompetitionTiers.TIER_2 ? edition.Tier2RankingTotalId : edition.Tier1RankingTotalId;

    private static async Task BuildAppealRankingsAsync(RankingService rankings, ClaimsPrincipal admin, Etap1Series series)
    {
        await rankings.CreateRankingsFromEtap1SeriesAsync(admin, series.EditionId, series.Id);
        await rankings.GenereteEditionTotalRanking(admin, series.EditionId);
    }

    private static Mock<IAccountModule> AppealAccounts(Guid editionId, params _TeamResponseDto[] teams)
    {
        var account = SubmissionAccounts(teams);
        account.Setup(a => a.Internal_GetTeamsForEditionAsync(editionId)).ReturnsAsync(teams.ToList());
        account.Setup(a => a.Internal_GetTeamForCaptainAsync(It.IsAny<Guid>()))
            .ReturnsAsync((Guid id) => teams.SingleOrDefault(team => team.CaptainId == id));
        return account;
    }

    private static Task<RankingData> FindAppealRankAsync(CoreDbContext db, Guid rankingId, Guid teamId) =>
        db.RankingDatas.AsNoTracking().SingleAsync(row => row.RankingId == rankingId && row.SourceTeamId == teamId);

    private static RankingData AppealRankRow(Ranking ranking, string teamName, int score, int max, Guid? teamId) => new()
    {
        Id = Guid.NewGuid(), RankingId = ranking.RankingId, Ranking = ranking, SourceTeamId = teamId,
        TeamName = teamName, PointsAchived = score, PointsMax = max,
        CreatedAt = DateTime.UnixEpoch, UpdatedAt = DateTime.UnixEpoch, Version = 1
    };

    private static School AppealSchool(string tier) => new()
    {
        Id = Guid.NewGuid(), NameFull = "Appeal School", NameShort = "AS", Rspo = "123456",
        State = "State", City = "Appeal City", Road = "Main Street", Building = "1",
        Type = tier == CompetitionTiers.TIER_2 ? SchoolTypes.TYPE_3_TIER_2 : SchoolTypes.TYPE_3_TIER_1,
        Tier = tier, Email = "appeal@example.test", Version = 1, CreatedAt = DateTime.UnixEpoch, UpdatedAt = DateTime.UnixEpoch
    };
}
