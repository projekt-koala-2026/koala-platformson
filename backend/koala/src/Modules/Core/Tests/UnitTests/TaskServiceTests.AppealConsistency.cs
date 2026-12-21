using System.Text.Json;
using koala.src.Modules.Core.Entities;
using koala.src.Modules.Core.Services;
using koala.src.Shared;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class TaskServiceTests
{
    public enum AppealVersion { Current, Stale, Future }
    public enum StoredReviews { Matching, Conflicting, Incomplete }
    public enum InterveningReview { FirstReviewer, SecondReviewer, AutomaticCheck, OtherTeamCorrection, Administrator }
    public enum AppealAnswerState { NoAnswer, Unreviewed, OneReview, Conflict, Graded }
    public enum IncompleteReview
    {
        MissingFirstReviewer, MissingSecondReviewer, SameReviewer, MissingFirstScore, MissingSecondScore,
        FirstRejects, SecondRejects, NoReviewers, NoScores
    }

    public static IEnumerable<object[]> AppealCorrectionPreconditions()
    {
        foreach (var version in Enum.GetValues<AppealVersion>())
        foreach (var reviews in Enum.GetValues<StoredReviews>())
        foreach (var onlyConflict in AppealOutcomes)
        foreach (var closed in AppealOutcomes)
            yield return [version, reviews, onlyConflict, closed];
    }

    [Theory]
    [MemberData(nameof(AppealCorrectionPreconditions))]
    public async Task AppealReviewWrites_EnforceTheCurrentVersionAndTheScopeOfTheOperation(AppealVersion version,
        StoredReviews reviews, bool onlyConflict, bool closed)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var (_, series, part) = await AddActiveTaskAsync(db);
        series.AnswerClose = DateTime.UtcNow.AddHours(-2);
        if (closed) series.State = LifecycleStates.STATE_CLOSED;
        var teamId = Guid.NewGuid();
        var secondScore = reviews switch { StoredReviews.Matching => (bool?)true, StoredReviews.Conflicting => false, _ => null };
        var answer = AddReviewAnswer(db, part, teamId, true, secondScore);
        answer.Version = 5;
        var outOfScope = AddReviewAnswer(db, part, Guid.NewGuid(), true, false);
        await db.SaveChangesAsync();
        var tasks = new TaskService(db, null!);
        var admin = CoreTestDatabase.Admin();
        int requestVersion = version switch { AppealVersion.Stale => 4, AppealVersion.Future => 6, _ => 5 };

        Task<koala.src.Modules.Core.Dtos.AdminTaskReviewDto> Correct() => onlyConflict
            ? tasks.ResolveReviewConflictAsync(admin, series.Id, part.Id, teamId, new(false, requestVersion))
            : tasks.UpdateAdminSubmissionReviewAsync(admin, series.Id, teamId, part.Id, new(false, requestVersion));

        var expectedError = version != AppealVersion.Current ? KoalaErrorCodes.ResourceVersionConflict
            : reviews == StoredReviews.Incomplete || (onlyConflict && reviews != StoredReviews.Conflicting)
                ? KoalaErrorCodes.Conflict : null;
        if (expectedError == null)
        {
            var decision = await Correct();
            Assert.Equal(6, decision.Version);
            Assert.Equal(TaskSubmissionStates.STATE_FAIL, decision.State);
        }
        else
        {
            var error = await Assert.ThrowsAsync<KoalaException>(() => Correct());
            Assert.Equal(expectedError, error.ErrorCode);
        }

        var saved = await db.TaskSubmissions.AsNoTracking().SingleAsync(s => s.TeamId == teamId);
        Assert.Equal(expectedError == null ? (false, (bool?)false, 6) : (true, secondScore, 5),
            (saved.Review1Score, saved.Review2Score, saved.Version));
        var preserved = await db.TaskSubmissions.AsNoTracking().SingleAsync(s => s.TeamId == outOfScope.TeamId);
        Assert.Equal((true, false, 1), (preserved.Review1Score, preserved.Review2Score, preserved.Version));
    }

    public static IEnumerable<object[]> InterveningReviewCases()
    {
        foreach (var operation in Enum.GetValues<InterveningReview>())
        foreach (var original in AppealOutcomes)
        foreach (var corrected in AppealOutcomes)
            yield return [operation, original, corrected];
    }

    [Theory]
    [MemberData(nameof(InterveningReviewCases))]
    public async Task AppealCorrection_RefreshesAfterAnInterveningReviewWrite(InterveningReview operation,
        bool original, bool corrected)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var (_, series, part) = await AddActiveTaskAsync(db);
        series.AnswerClose = DateTime.UtcNow.AddHours(-1);
        var team = CompetitionTeam(series);
        var otherTeam = CompetitionTeam(series);
        var answer = AddReviewAnswer(db, part, team.TeamId, original, original);
        AddReviewAnswer(db, part, otherTeam.TeamId, true, true);
        db.TaskAnswers.Add(new TaskPartAnswer
        {
            Id = Guid.NewGuid(), TaskPart = part, TaskPartId = part.Id, Answer = answer.Submission,
            CreatedAt = DateTime.UnixEpoch, UpdatedAt = DateTime.UnixEpoch, Version = 1
        });
        await db.SaveChangesAsync();
        var tasks = new TaskService(db, SubmissionAccounts(team).Object);
        var admin = CoreTestDatabase.Admin();
        var initial = Assert.Single((await tasks.GetAdminTeamSubmissionsAsync(admin, series.Id, team.TeamId, new(), null)).Item1);

        switch (operation)
        {
            case InterveningReview.FirstReviewer:
            case InterveningReview.SecondReviewer:
                var reviewer = operation == InterveningReview.FirstReviewer ? answer.Reviewer1Id!.Value : answer.Reviewer2Id!.Value;
                await tasks.UpsertScoreByReviewerAsync(Reviewer(reviewer), reviewer, part.Id, team.TeamId, series.Id, new(!original));
                break;
            case InterveningReview.AutomaticCheck:
                await tasks.AutoCheckEtap1SeriesubmissionsAsync(admin, series.Id);
                break;
            case InterveningReview.OtherTeamCorrection:
                await tasks.UpdateAdminSubmissionReviewAsync(admin, series.Id, otherTeam.TeamId, part.Id, new(false, 1));
                break;
            case InterveningReview.Administrator:
                await tasks.UpdateAdminSubmissionReviewAsync(admin, series.Id, team.TeamId, part.Id, new(!original, 1));
                break;
        }

        int latestVersion = initial.Version!.Value;
        if (operation != InterveningReview.OtherTeamCorrection)
        {
            var error = await Assert.ThrowsAsync<KoalaException>(() =>
                tasks.UpdateAdminSubmissionReviewAsync(admin, series.Id, team.TeamId, part.Id, new(corrected, initial.Version.Value)));
            Assert.Equal(KoalaErrorCodes.ResourceVersionConflict, error.ErrorCode);
            var view = Assert.Single((await tasks.GetAdminTeamSubmissionsAsync(admin, series.Id, team.TeamId, new(), null)).Item1);
            Assert.Equal(2, view.Version);
            latestVersion = view.Version!.Value;
        }

        var result = await tasks.UpdateAdminSubmissionReviewAsync(admin, series.Id, team.TeamId, part.Id, new(corrected, latestVersion));

        Assert.Equal(latestVersion + 1, result.Version);
        Assert.Equal(AppealVerdict(corrected), result.State);
        Assert.Equal((initial.Reviewer1Id, initial.Reviewer2Id), (result.Reviewer1Id, result.Reviewer2Id));
    }

    public static IEnumerable<object[]> AppealAnswerPayloadCases()
    {
        foreach (var state in Enum.GetValues<AppealAnswerState>())
        foreach (var admin in AppealOutcomes)
        foreach (var closed in AppealOutcomes)
            yield return [state, admin, closed];
    }

    [Theory]
    [MemberData(nameof(AppealAnswerPayloadCases))]
    public async Task AppealAnswerPayload_OnlyContainsReviewFieldsForStaff(AppealAnswerState state, bool staff, bool closed)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var (_, series, part) = await AddActiveTaskAsync(db);
        series.AnswerClose = DateTime.UtcNow.AddHours(-2);
        if (closed) series.State = LifecycleStates.STATE_CLOSED;
        var team = CompetitionTeam(series);
        if (state != AppealAnswerState.NoAnswer)
        {
            bool? first = state == AppealAnswerState.Unreviewed ? null : true;
            bool? second = state switch { AppealAnswerState.Graded => true, AppealAnswerState.Conflict => false, _ => null };
            AddReviewAnswer(db, part, team.TeamId, first, second);
        }
        await db.SaveChangesAsync();
        var tasks = new TaskService(db, SubmissionAccounts(team).Object);
        var admin = CoreTestDatabase.Admin();
        var captain = Captain(team.CaptainId);
        var jsonOptions = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        if (staff)
        {
            var (rows, _) = await tasks.GetAdminTeamSubmissionsAsync(admin, series.Id, team.TeamId, new(), null);
            var item = JsonSerializer.SerializeToElement(Assert.Single(rows), jsonOptions);
            var expectedState = state switch
            {
                AppealAnswerState.NoAnswer => TaskSubmissionStates.STATE_UNANSWERED,
                AppealAnswerState.Conflict => TaskSubmissionStates.STATE_CONFLICT,
                AppealAnswerState.Graded => TaskSubmissionStates.STATE_PASS,
                _ => TaskSubmissionStates.STATE_SUBMITTED
            };
            Assert.Equal(expectedState, item.GetProperty("state").GetString());
            Assert.Equal(state == AppealAnswerState.NoAnswer, item.GetProperty("submission").ValueKind == JsonValueKind.Null);
            Assert.Equal(state == AppealAnswerState.NoAnswer, item.GetProperty("version").ValueKind == JsonValueKind.Null);
            Assert.True(item.TryGetProperty("reviewer1Id", out _));
            Assert.True(item.TryGetProperty("reviewer2Id", out _));
            Assert.True(item.TryGetProperty("review1Score", out _));
            Assert.True(item.TryGetProperty("review2Score", out _));
        }
        else if (state == AppealAnswerState.NoAnswer)
        {
            var error = await Assert.ThrowsAsync<KoalaException>(() => tasks.GetTaskSubmissionTeamAsync(captain, series.Id, part.Id, team.TeamId));
            Assert.Equal(KoalaErrorCodes.TaskSubmissionNotFound, error.ErrorCode);
        }
        else
        {
            var answer = await tasks.GetTaskSubmissionTeamAsync(captain, series.Id, part.Id, team.TeamId);
            Assert.Equal(closed && state == AppealAnswerState.Graded ? TaskSubmissionStates.STATE_PASS : TaskSubmissionStates.STATE_SUBMITTED, answer.State);
            Assert.Null(answer.Version);
            Assert.Null(answer.UpdatedAt);
            AssertHiddenReviews(answer);
        }
    }

    public static IEnumerable<object[]> RankingReviewGateCases()
    {
        foreach (var invalid in Enum.GetValues<IncompleteReview>())
        foreach (var tier in AppealTiers)
        foreach (var sameSeries in AppealOutcomes)
            yield return [invalid, tier, sameSeries];
    }

    [Theory]
    [MemberData(nameof(RankingReviewGateCases))]
    public async Task AppealRanking_OneIncompleteReviewBlocksOnlyItsOwnSeries(IncompleteReview invalid, string tier, bool sameSeries)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var selected = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, true, "Selected series");
        var other = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED, true, "Other series");
        var team = CompetitionTeam(selected, tier) with { Name = "Reviewed team" };
        var another = CompetitionTeam(selected, tier) with { Name = "Incomplete team" };
        var checkedPart = CoreTestDatabase.Part(CoreTestDatabase.Task(selected));
        var disputedPart = sameSeries ? checkedPart : CoreTestDatabase.Part(CoreTestDatabase.Task(other));
        AddReviewAnswer(db, checkedPart, team.TeamId, true, true);
        var incomplete = AddReviewAnswer(db, disputedPart, another.TeamId, true, true);
        switch (invalid)
        {
            case IncompleteReview.MissingFirstReviewer: incomplete.Reviewer1Id = null; break;
            case IncompleteReview.MissingSecondReviewer: incomplete.Reviewer2Id = null; break;
            case IncompleteReview.SameReviewer: incomplete.Reviewer2Id = incomplete.Reviewer1Id; break;
            case IncompleteReview.MissingFirstScore: incomplete.Review1Score = null; break;
            case IncompleteReview.MissingSecondScore: incomplete.Review2Score = null; break;
            case IncompleteReview.FirstRejects: incomplete.Review1Score = false; break;
            case IncompleteReview.SecondRejects: incomplete.Review2Score = false; break;
            case IncompleteReview.NoReviewers: incomplete.Reviewer1Id = null; incomplete.Reviewer2Id = null; break;
            case IncompleteReview.NoScores: incomplete.Review1Score = null; incomplete.Review2Score = null; break;
        }
        var header = tier == CompetitionTiers.TIER_2 ? selected.Tier2Ranking : selected.Tier1Ranking;
        var old = AppealRankRow(header, team.Name, 7, 9, team.TeamId);
        var foreign = AppealRankRow(other.Tier1Ranking, "Preserved team", 6, 8, Guid.NewGuid());
        db.Etap1Series.AddRange(selected, other);
        db.RankingDatas.AddRange(old, foreign);
        await db.SaveChangesAsync();
        var rankings = new RankingService(db, AppealAccounts(edition.Id, team, another).Object);
        var admin = CoreTestDatabase.Admin();

        if (sameSeries)
        {
            var error = await Assert.ThrowsAsync<KoalaException>(() => rankings.CreateRankingsFromEtap1SeriesAsync(admin, edition.Id, selected.Id));
            Assert.Equal(KoalaErrorCodes.Conflict, error.ErrorCode);
            Assert.True(await db.RankingDatas.AsNoTracking().AnyAsync(row => row.Id == old.Id && row.PointsAchived == 7));
            Assert.Equal(2, await db.RankingDatas.CountAsync());
        }
        else
        {
            await rankings.CreateRankingsFromEtap1SeriesAsync(admin, edition.Id, selected.Id);
            var rebuilt = await FindAppealRankAsync(db, header.RankingId, team.TeamId);
            Assert.NotEqual(old.Id, rebuilt.Id);
            Assert.Equal((1, 1), (rebuilt.PointsAchived, rebuilt.PointsMax));
            Assert.Equal(0, (await FindAppealRankAsync(db, header.RankingId, another.TeamId)).PointsAchived);
        }
        Assert.True(await db.RankingDatas.AsNoTracking().AnyAsync(row => row.Id == foreign.Id && row.PointsAchived == 6));
    }
}
