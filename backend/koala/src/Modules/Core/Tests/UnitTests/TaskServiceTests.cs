using koala.src.Modules.Core.Entities;
using koala.src.Modules.Core.Dtos;
using koala.src.Modules.Core;
using koala.src.Modules.Core.Services;
using koala.src.Shared;
using System.Security.Claims;
using koala.src.Shared.Account;
using Moq;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class TaskServiceTests
{
    [Fact]
    public async Task AutoCheck_RejectsAnonymousCaller()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, null!).AutoCheckEtap1SeriesubmissionsAsync(null, Guid.NewGuid()));
        Assert.Equal(KoalaErrorCodes.Unauthenticated, error.ErrorCode);
    }

    [Fact]
    public async Task AutoCheck_RejectsNonAdminCaller()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var user = CoreTestDatabase.Principal(RoleNames.NAME_ORGANIZATION_REVIEWER);

        var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, null!).AutoCheckEtap1SeriesubmissionsAsync(user, Guid.NewGuid()));

        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
    }



    [Fact]
    public async Task AutoCheck_ScoresPartSubmissionsCaseInsensitively()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
        var task = AddTask(subedition);
        db.TaskAnswers.Add(new TaskPartAnswer
        {
            Id = Guid.NewGuid(), TaskPartId = task.Id, TaskPart = task, Answer = "correct answer",
            CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
        });
        var correctSubmission = AddSubmission(task, "  CORRECT ANSWER ", Guid.NewGuid());
        var wrongSubmission = AddSubmission(task, "wrong", Guid.NewGuid());
        db.TaskSubmissions.AddRange(correctSubmission, wrongSubmission);
        await db.SaveChangesAsync();

        await new TaskService(db, null!).AutoCheckEtap1SeriesubmissionsAsync(CoreTestDatabase.Admin(), subedition.Id);

        Assert.True(correctSubmission.AutoReviewState);
        Assert.False(wrongSubmission.AutoReviewState);
        Assert.Equal(2, correctSubmission.Version);
        Assert.Equal(2, wrongSubmission.Version);
    }



    [Fact]
    public async Task AutoCheck_AcceptsAlternateKeyWithoutChangingManualReviews()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
        var task = AddTask(subedition);
        foreach (var answerText in new[] { "first key", "alternate key" })
        {
            db.TaskAnswers.Add(new TaskPartAnswer
            {
                Id = Guid.NewGuid(), TaskPartId = task.Id, TaskPart = task, Answer = answerText,
                CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
            });
        }
        var accepted = AddSubmission(task, " ALTERNATE KEY ", Guid.NewGuid());
        var reviewed = AddSubmission(task, "first key", Guid.NewGuid());
        reviewed.Review1Score = true;
        db.TaskSubmissions.AddRange(accepted, reviewed);
        await db.SaveChangesAsync();

        await new TaskService(db, null!).AutoCheckEtap1SeriesubmissionsAsync(CoreTestDatabase.Admin(), subedition.Id);

        Assert.True(accepted.AutoReviewState);
        Assert.True(reviewed.AutoReviewState);
        Assert.True(reviewed.Review1Score);
        Assert.Equal(2, reviewed.Version);
    }

    [Fact]
    public async Task GetAutoCheckProgress_RequiresOrganizationAdmin()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var user = CoreTestDatabase.Principal(RoleNames.NAME_ORGANIZATION_REVIEWER);

        var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, null!).GetEtap1SeriesAutoCheckProgressAsync(user, Guid.NewGuid()));

        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
    }

    [Fact]
    public async Task GetAutoCheckProgress_ReturnsZeroesWhenThereAreNoSubmissions()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
        await db.SaveChangesAsync();

        var progress = await new TaskService(db, null!).GetEtap1SeriesAutoCheckProgressAsync(CoreTestDatabase.Admin(), subedition.Id);

        Assert.Equal(0, progress.Total);
        Assert.Equal(0, progress.ReadyToCheck);
        Assert.Equal(0, progress.MissingKey);
        Assert.Equal(0, progress.AlreadyReviewedWithoutResult);
    }

    [Fact]
    public async Task GetAutoCheckProgress_RejectsUnknownSubedition()
    {
        await using var db = CoreTestDatabase.CreateRelational();

        var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, null!).GetEtap1SeriesAutoCheckProgressAsync(
            CoreTestDatabase.Admin(), Guid.NewGuid()));

        Assert.Equal(KoalaErrorCodes.Etap1SeriesNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task GetAutoCheckProgress_CategorizesPendingSubmissions()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
        var hasKeyTask = AddTask(subedition);
        var missingKeyTask = AddTask(subedition);
        var reviewedTask = AddTask(subedition);
        db.TaskAnswers.Add(new TaskPartAnswer
        {
            Id = Guid.NewGuid(), TaskPartId = hasKeyTask.Id, TaskPart = hasKeyTask, Answer = "key",
            CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
        });
        var ready = AddSubmission(hasKeyTask, "response", Guid.NewGuid());
        var missingKey = AddSubmission(missingKeyTask, "response", Guid.NewGuid());
        var reviewedWithoutResult = AddSubmission(reviewedTask, "response", Guid.NewGuid());
        reviewedWithoutResult.Review1Score = true;
        db.TaskSubmissions.AddRange(ready, missingKey, reviewedWithoutResult);
        await db.SaveChangesAsync();

        var progress = await new TaskService(db, null!).GetEtap1SeriesAutoCheckProgressAsync(CoreTestDatabase.Admin(), subedition.Id);

        Assert.Equal(3, progress.Total);
        Assert.Equal(1, progress.ReadyToCheck);
        Assert.Equal(1, progress.MissingKey);
        Assert.Equal(1, progress.AlreadyReviewedWithoutResult);
    }

    [Fact]
    public async Task GetTaskAnswers_ReturnsRequestedPageWithTotalCount()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
        var task = AddTask(subedition);
        for (var i = 0; i < 4; i++)
        {
            db.TaskAnswers.Add(new TaskPartAnswer
            {
                Id = Guid.NewGuid(), TaskPartId = task.Id, TaskPart = task, Answer = $"answer {i}",
                CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
            });
        }
        await db.SaveChangesAsync();

        var (answers, pagination) = await new TaskService(db, null!).GetTaskPartAnswersAsync(
            CoreTestDatabase.Admin(), task.Id, new PageQueryDto(1, 2));

        Assert.Equal(2, answers.Count);
        Assert.Equal(4, pagination.TotalNumber);
        Assert.Equal(1, pagination.PageNumber);
    }

    [Fact]
    public async Task GetTaskAnswers_ReturnsEmptyForTaskWithoutAnswers()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
        var task = AddTask(subedition);
        await db.SaveChangesAsync();

        var (answers, pagination) = await new TaskService(db, null!).GetTaskPartAnswersAsync(
            CoreTestDatabase.Admin(), task.Id, new PageQueryDto());

        Assert.Empty(answers);
        Assert.Equal(0, pagination.TotalNumber);
    }

    [Fact]
    public async Task GetTaskAnswers_RejectsAnonymousCaller()
    {
        await using var db = CoreTestDatabase.CreateRelational();

        var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, null!).GetTaskPartAnswersAsync(
            null, Guid.NewGuid(), new PageQueryDto()));

        Assert.Equal(KoalaErrorCodes.Unauthenticated, error.ErrorCode);
    }

    [Fact]
    public async Task GetTaskAnswers_RejectsNonAdminCaller()
    {
        await using var db = CoreTestDatabase.CreateRelational();

        var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, null!).GetTaskPartAnswersAsync(
            CoreTestDatabase.Principal(RoleNames.NAME_ORGANIZATION_REVIEWER), Guid.NewGuid(), new PageQueryDto()));

        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
    }

    [Fact]
    public async Task GetTasksToReview_ReturnsOnlyAssignmentsForCurrentReviewer()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
        var firstTask = AddTask(subedition);
        var secondTask = AddTask(subedition);
        var reviewer = Guid.NewGuid();
        var otherReviewer = Guid.NewGuid();
        var assigned = AddSubmission(firstTask, "first", Guid.NewGuid());
        assigned.Reviewer1Id = reviewer;
        var notAssigned = AddSubmission(secondTask, "second", Guid.NewGuid());
        notAssigned.Reviewer1Id = otherReviewer;
        db.TaskSubmissions.AddRange(assigned, notAssigned);
        await db.SaveChangesAsync();

        var (tasks, pagination) = await new TaskService(db, null!).GetTasksToReviewAsync(Reviewer(reviewer), reviewer, new PageQueryDto());

        Assert.Single(tasks);
        Assert.Equal(assigned.TeamId, tasks[0].TeamId);
        Assert.Equal(1, pagination.TotalNumber);
    }

    [Fact]
    public async Task GetTasksToReview_RejectsReviewerIdDifferentFromCaller()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, null!).GetTasksToReviewAsync(
            Reviewer(Guid.NewGuid()), Guid.NewGuid(), new PageQueryDto()));

        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
    }

    [Fact]
    public async Task GetTasksToReview_RejectsNonReviewerRole()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var user = CoreTestDatabase.Principal(RoleNames.NAME_ORGANIZATION_EDITOR);

        var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, null!).GetTasksToReviewAsync(
            user, Guid.NewGuid(), new PageQueryDto()));

        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
    }

    [Fact]
    public async Task GetTaskSubmissions_ReturnsRequestedPageAndTotalCount()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
        var task = AddTask(subedition);
        db.TaskSubmissions.AddRange(
            AddSubmission(task, "first", Guid.NewGuid()),
            AddSubmission(task, "second", Guid.NewGuid()),
            AddSubmission(task, "third", Guid.NewGuid()));
        await db.SaveChangesAsync();

        var (submissions, pagination) = await new TaskService(db, null!).GetTaskItemSubmissionsAsync(
            CoreTestDatabase.Admin(), task.TaskItemId, new PageQueryDto(1, 1));

        Assert.Single(submissions);
        Assert.Equal(3, pagination.TotalNumber);
        Assert.Equal(1, pagination.PageNumber);
    }

    [Fact]
    public async Task GetTasksWithConflicts_ReturnsOnlyConflictingReviewsForReviewer()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
        var task = AddTask(subedition);
        var reviewer = Guid.NewGuid();
        var otherReviewer = Guid.NewGuid();
        var conflict = AddSubmission(task, "needs review", Guid.NewGuid());
        conflict.Reviewer1Id = reviewer;
        conflict.Reviewer2Id = otherReviewer;
        conflict.Review1Score = true;
        conflict.Review2Score = false;
        var resolved = AddSubmission(task, "resolved", Guid.NewGuid());
        resolved.Reviewer1Id = reviewer;
        resolved.Reviewer2Id = otherReviewer;
        resolved.Review1Score = true;
        resolved.Review2Score = true;
        db.TaskSubmissions.AddRange(conflict, resolved);
        await db.SaveChangesAsync();

        var (results, pagination) = await new TaskService(db, null!).GetTasksWithConflictsAsync(
            Reviewer(reviewer), reviewer, new PageQueryDto());

        Assert.Single(results);
        Assert.Equal(conflict.TeamId, results[0].TeamId);
        Assert.Equal(1, pagination.TotalNumber);
    }

    [Fact]
    public async Task GetTasksWithConflicts_RejectsMismatchedReviewerIdentity()
    {
        await using var db = CoreTestDatabase.CreateRelational();

        var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, null!).GetTasksWithConflictsAsync(
            Reviewer(Guid.NewGuid()), Guid.NewGuid(), new PageQueryDto()));

        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
    }

    [Fact]
    public async Task GetTaskSubmissionTeam_RejectsNonCaptainRole()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var user = CoreTestDatabase.Principal(RoleNames.NAME_TEAM_GUARDIAN);

        var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, null!).GetTaskSubmissionTeamAsync(
            user, Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid()));

        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
    }

    [Fact]
    public async Task GetTaskSubmissionTeam_RejectsCallerWhoIsNotTheCaptain()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var teamId = Guid.NewGuid();
        var account = new Mock<IAccountModule>();
        account.Setup(module => module.Internal_GetTeamInfo(teamId)).ReturnsAsync(
            new _TeamResponseDto(teamId, Guid.NewGuid(), Guid.NewGuid(), null, CompetitionTiers.TIER_1, "Team"));

        var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, account.Object).GetTaskSubmissionTeamAsync(
            Captain(Guid.NewGuid()), Guid.NewGuid(), Guid.NewGuid(), teamId));

        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
    }

    [Fact]
    public async Task GetTaskSubmissionTeam_ReturnsSubmissionForAuthorizedCaptain()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var captainId = Guid.NewGuid();
        var teamId = Guid.NewGuid();
        var (edition, subedition, task) = await AddActiveTaskAsync(db);
        var submission = AddSubmission(task, "saved answer", teamId);
        db.TaskSubmissions.Add(submission);
        var account = new Mock<IAccountModule>();
        account.Setup(module => module.Internal_GetTeamInfo(teamId)).ReturnsAsync(
            new _TeamResponseDto(teamId, edition.Id, captainId, null, CompetitionTiers.TIER_1, "Team"));
        await db.SaveChangesAsync();

        var result = await new TaskService(db, account.Object).GetTaskSubmissionTeamAsync(
            Captain(captainId), subedition.Id, task.Id, teamId);

        Assert.Equal("saved answer", result.Submission);
        Assert.Equal(teamId, result.TeamId);
    }

    [Fact]
    public async Task TeamSubmissionAfterDeadline_CanBeReadButCannotBeEdited()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var captainId = Guid.NewGuid();
        var teamId = Guid.NewGuid();
        var (edition, subedition, task) = await AddActiveTaskAsync(db);
        subedition.AnswerClose = DateTime.UtcNow.AddDays(-1);
        db.TaskSubmissions.Add(AddSubmission(task, "saved answer", teamId));
        var account = new Mock<IAccountModule>();
        account.Setup(module => module.Internal_GetTeamInfo(teamId)).ReturnsAsync(
            new _TeamResponseDto(teamId, edition.Id, captainId, null, CompetitionTiers.TIER_1, "Team"));
        await db.SaveChangesAsync();

        var service = new TaskService(db, account.Object);
        var captain = Captain(captainId);
        var answer = await service.GetTaskSubmissionTeamAsync(captain, subedition.Id, task.Id, teamId);
        var error = await Assert.ThrowsAsync<KoalaException>(() => service.UpdateTaskSubmissionTeamAsync(
            captain, subedition.Id, task.Id, teamId, new("edited answer", 1)));

        Assert.Equal("saved answer", answer.Submission);
        Assert.Equal(TaskSubmissionStates.STATE_SUBMITTED, answer.State);
        Assert.Equal(KoalaErrorCodes.Conflict, error.ErrorCode);
    }











    [Fact]
    public async Task GetTaskReviewProgress_AggregatesReviewerWorkAndUnassignedSubmissions()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
        var task = AddTask(subedition);
        var reviewer1 = Guid.NewGuid();
        var reviewer2 = Guid.NewGuid();
        var assignedReviewed = AddSubmission(task, "one", Guid.NewGuid());
        assignedReviewed.Reviewer1Id = reviewer1;
        assignedReviewed.Reviewer2Id = reviewer2;
        assignedReviewed.Review1Score = true;
        var assignedPending = AddSubmission(task, "two", Guid.NewGuid());
        assignedPending.Reviewer1Id = reviewer1;
        assignedPending.Reviewer2Id = reviewer2;
        var unassigned = AddSubmission(task, "three", Guid.NewGuid());
        db.TaskSubmissions.AddRange(assignedReviewed, assignedPending, unassigned);
        await db.SaveChangesAsync();

        var progress = await new TaskService(db, null!).GetTaskItemReviewProgressAsync(CoreTestDatabase.Admin(), task.TaskItemId);

        Assert.Equal(3, progress.TotalSubmissions);
        Assert.Equal(1, progress.Unassigned);
        Assert.Equal(0, progress.Incomplete);
        var pair = Assert.Single(progress.Pairs);
        Assert.Equal(2, pair.Total);
        Assert.Equal(1, pair.Reviewer1Reviewed);
        Assert.Equal(0, pair.Reviewer2Reviewed);
        Assert.Equal(2, pair.PendingSubmissions);
    }

    [Fact]
    public async Task GetTaskReviewProgress_RejectsUnknownTask()
    {
        await using var db = CoreTestDatabase.CreateRelational();

        var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, null!).GetTaskItemReviewProgressAsync(CoreTestDatabase.Admin(), Guid.NewGuid()));

        Assert.Equal(KoalaErrorCodes.TaskNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task GetTaskReviewProgress_CountsIncompleteSingleReviewerAssignments()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
        var task = AddTask(subedition);
        var reviewer1 = Guid.NewGuid();
        var reviewer2 = Guid.NewGuid();
        var incompleteReviewer = Guid.NewGuid();
        var first = AddSubmission(task, "one", Guid.NewGuid());
        first.Reviewer1Id = reviewer1;
        first.Reviewer2Id = reviewer2;
        first.Review1Score = true;
        var second = AddSubmission(task, "two", Guid.NewGuid());
        second.Reviewer1Id = reviewer1;
        second.Reviewer2Id = reviewer2;
        var incomplete = AddSubmission(task, "three", Guid.NewGuid());
        incomplete.Reviewer1Id = incompleteReviewer;
        db.TaskSubmissions.AddRange(first, second, incomplete);
        await db.SaveChangesAsync();

        var progress = await new TaskService(db, null!).GetTaskItemReviewProgressAsync(CoreTestDatabase.Admin(), task.TaskItemId);

        Assert.Equal(1, progress.Incomplete);
        Assert.Equal(0, progress.Unassigned);
        Assert.Single(progress.Pairs);
    }

    [Fact]
    public async Task GetTaskPendingReviewers_ReturnsOnlyReviewersWithWorkRemaining()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
        var task = AddTask(subedition);
        var reviewer1 = Guid.NewGuid();
        var reviewer2 = Guid.NewGuid();
        var reviewed = AddSubmission(task, "one", Guid.NewGuid());
        reviewed.Reviewer1Id = reviewer1;
        reviewed.Reviewer2Id = reviewer2;
        reviewed.Review1Score = true;
        var pending = AddSubmission(task, "two", Guid.NewGuid());
        pending.Reviewer1Id = reviewer1;
        pending.Reviewer2Id = reviewer2;
        var unassigned = AddSubmission(task, "three", Guid.NewGuid());
        db.TaskSubmissions.AddRange(reviewed, pending, unassigned);
        await db.SaveChangesAsync();

        var reviewers = await new TaskService(db, null!).GetTaskItemPendingReviewersAsync(CoreTestDatabase.Admin(), task.TaskItemId);

        Assert.Equal(2, reviewers.Count);
        Assert.Equal(1, reviewers.Single(r => r.ReviewerId == reviewer1).Pending);
        Assert.Equal(2, reviewers.Single(r => r.ReviewerId == reviewer2).Pending);
        Assert.Contains(reviewer2, reviewers.Single(r => r.ReviewerId == reviewer1).UnavailableReplacements);
    }

    [Fact]
    public async Task GetTaskPendingReviewers_ReturnsEmptyForTaskWithoutSubmissions()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
        var task = AddTask(subedition);
        await db.SaveChangesAsync();

        var reviewers = await new TaskService(db, null!).GetTaskItemPendingReviewersAsync(CoreTestDatabase.Admin(), task.TaskItemId);

        Assert.Empty(reviewers);
    }

    [Fact]
    public async Task GetTaskPendingReviewers_RejectsUnknownTask()
    {
        await using var db = CoreTestDatabase.CreateRelational();

        var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, null!)
            .GetTaskItemPendingReviewersAsync(CoreTestDatabase.Admin(), Guid.NewGuid()));

        Assert.Equal(KoalaErrorCodes.TaskNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task CreateTaskAnswer_RejectsAnonymousCaller()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, null!).CreateTaskAnswerAsync(null, Guid.NewGuid(), new("answer")));
        Assert.Equal(KoalaErrorCodes.Unauthenticated, error.ErrorCode);
    }

    [Fact]
    public async Task CreateTaskAnswer_RejectsNonAdminCaller()
    {
        await using var db = CoreTestDatabase.CreateRelational();

        var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, null!).CreateTaskAnswerAsync(
            Reviewer(Guid.NewGuid()), Guid.NewGuid(), new("answer")));

        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
        Assert.Empty(db.TaskAnswers);
    }

    [Fact]
    public async Task UpdateTaskAnswer_RejectsUnknownTask()
    {
        await using var db = CoreTestDatabase.CreateRelational();

        var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, null!).UpdateTaskAnswerAsync(
            CoreTestDatabase.Admin(), Guid.NewGuid(), Guid.NewGuid(), new("answer", 1)));

        Assert.Equal(KoalaErrorCodes.TaskNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task UpdateTaskAnswer_RejectsAnswerBelongingToDifferentTask()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
        var originalTask = AddTask(subedition);
        var otherTask = AddTask(subedition);
        var answer = new TaskPartAnswer
        {
            Id = Guid.NewGuid(), TaskPartId = otherTask.Id, TaskPart = otherTask, Answer = "other answer",
            CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
        };
        db.TaskAnswers.Add(answer);
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, null!).UpdateTaskAnswerAsync(
            CoreTestDatabase.Admin(), originalTask.Id, answer.Id, new("changed", answer.Version)));

        Assert.Equal(KoalaErrorCodes.TaskAnswerNotFound, error.ErrorCode);
        Assert.Equal("other answer", answer.Answer);
    }



    [Fact]
    public async Task CreateTaskAnswer_AllowsExplicitRecheckWithNewKey()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
        var task = AddTask(subedition);
        var submission = AddSubmission(task, "old answer", Guid.NewGuid());
        submission.AutoReviewState = false;
        db.TaskSubmissions.Add(submission);
        await db.SaveChangesAsync();

        var answer = await new TaskService(db, null!).CreateTaskAnswerAsync(CoreTestDatabase.Admin(), task.Id, new("old answer"));

        Assert.Equal("old answer", answer.Answer);
        Assert.Equal(1, answer.Version);
        await new TaskService(db, null!).AutoCheckEtap1SeriesubmissionsAsync(CoreTestDatabase.Admin(), subedition.Id);
        Assert.True(submission.AutoReviewState);
        Assert.Equal(2, submission.Version);
    }





    [Fact]
    public async Task UpdateTaskAnswer_ChangesAnswerAndIncrementsVersion()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
        var task = AddTask(subedition);
        var answer = new TaskPartAnswer
        {
            Id = Guid.NewGuid(), TaskPartId = task.Id, TaskPart = task, Answer = "current",
            CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
        };
        db.TaskAnswers.Add(answer);
        await db.SaveChangesAsync();

        var result = await new TaskService(db, null!).UpdateTaskAnswerAsync(
            CoreTestDatabase.Admin(), task.Id, answer.Id, new("updated", 1));

        Assert.Equal("updated", result.Answer);
        Assert.Equal(2, result.Version);
    }

    [Fact]
    public async Task DeleteTaskAnswer_RemovesAnswer()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
        var task = AddTask(subedition);
        var answer = new TaskPartAnswer
        {
            Id = Guid.NewGuid(), TaskPartId = task.Id, TaskPart = task, Answer = "current",
            CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
        };
        db.TaskAnswers.Add(answer);
        await db.SaveChangesAsync();

        await new TaskService(db, null!).DeleteTaskAnswerAsync(CoreTestDatabase.Admin(), task.Id, answer.Id);

        Assert.Empty(db.TaskAnswers);
    }

    [Fact]
    public async Task DeleteTaskAnswer_RemovesOnlyTheKeyAndPreservesManualReviews()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
        var task = AddTask(subedition);
        var answer = new TaskPartAnswer
        {
            Id = Guid.NewGuid(), TaskPartId = task.Id, TaskPart = task, Answer = "old key",
            CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
        };
        var pendingReview = AddSubmission(task, "old key", Guid.NewGuid());
        pendingReview.AutoReviewState = true;
        var alreadyReviewed = AddSubmission(task, "manual review", Guid.NewGuid());
        alreadyReviewed.Reviewer1Id = Guid.NewGuid();
        alreadyReviewed.Review1Score = true;
        alreadyReviewed.AutoReviewState = true;
        db.TaskAnswers.Add(answer);
        db.TaskSubmissions.AddRange(pendingReview, alreadyReviewed);
        await db.SaveChangesAsync();

        await new TaskService(db, null!).DeleteTaskAnswerAsync(CoreTestDatabase.Admin(), task.Id, answer.Id);

        Assert.Empty(db.TaskAnswers);
        Assert.True(pendingReview.AutoReviewState);
        Assert.Equal(1, pendingReview.Version);
        Assert.True(alreadyReviewed.AutoReviewState);
        Assert.Equal(1, alreadyReviewed.Version);
    }

    [Fact]
    public async Task UpdateTaskAnswer_UsesNewKeyOnExplicitRecheck()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
        var task = AddTask(subedition);
        var answer = new TaskPartAnswer
        {
            Id = Guid.NewGuid(), TaskPartId = task.Id, TaskPart = task, Answer = "old key",
            CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
        };
        var submission = AddSubmission(task, "new key", Guid.NewGuid());
        submission.AutoReviewState = false;
        db.TaskAnswers.Add(answer);
        db.TaskSubmissions.Add(submission);
        await db.SaveChangesAsync();

        var updated = await new TaskService(db, null!).UpdateTaskAnswerAsync(CoreTestDatabase.Admin(), task.Id, answer.Id,
            new TaskAnswerUpdateDto("new key", answer.Version));

        Assert.Equal("new key", updated.Answer);
        Assert.Equal(2, updated.Version);
        await new TaskService(db, null!).AutoCheckEtap1SeriesubmissionsAsync(CoreTestDatabase.Admin(), subedition.Id);
        Assert.True(submission.AutoReviewState);
        Assert.Equal(2, submission.Version);
    }

    [Fact]
    public async Task DeleteTaskAnswer_RejectsUnknownAnswer()
    {
        await using var db = CoreTestDatabase.CreateRelational();

        var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, null!).DeleteTaskAnswerAsync(
            CoreTestDatabase.Admin(), Guid.NewGuid(), Guid.NewGuid()));

        Assert.Equal(KoalaErrorCodes.TaskAnswerNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task GetTaskAnswer_ReturnsAnswerDetails()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
        var task = AddTask(subedition);
        var answer = new TaskPartAnswer
        {
            Id = Guid.NewGuid(), TaskPartId = task.Id, TaskPart = task, Answer = "expected",
            CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 3
        };
        db.TaskAnswers.Add(answer);
        await db.SaveChangesAsync();

        var result = await new TaskService(db, null!).GetTaskPartAnswerAsync(CoreTestDatabase.Admin(), task.Id, answer.Id);

        Assert.Equal(answer.Id, result.Id);
        Assert.Equal("expected", result.Answer);
        Assert.Equal(3, result.Version);
    }

    [Fact]
    public async Task GetTaskAnswer_RejectsMissingAnswer()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var taskId = Guid.NewGuid();

        var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, null!).GetTaskPartAnswerAsync(
            CoreTestDatabase.Admin(), taskId, Guid.NewGuid()));

        Assert.Equal(KoalaErrorCodes.TaskAnswerNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task ScoreByReviewer_RejectsIdentityMismatch()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var reviewerId = Guid.NewGuid();
        var principal = new ClaimsPrincipal(new ClaimsIdentity(
        [
            new Claim(ClaimTypes.Role, RoleNames.NAME_ORGANIZATION_REVIEWER),
            new Claim(ClaimTypes.NameIdentifier, Guid.NewGuid().ToString())
        ], "CoreTest"));

        var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, null!).UpsertScoreByReviewerAsync(
            principal, reviewerId, Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), new(true)));

        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
    }

    [Fact]
    public async Task ScoreByReviewer_StoresMatchingReviewsAsFinalAutoScore()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
        subedition.State = LifecycleStates.STATE_ACTIVE;
        var task = AddTask(subedition);
        var teamId = Guid.NewGuid();
        var reviewer1 = Guid.NewGuid();
        var reviewer2 = Guid.NewGuid();
        var submission = AddSubmission(task, "answer", teamId);
        submission.Reviewer1Id = reviewer1;
        submission.Reviewer2Id = reviewer2;
        submission.Review2Score = true;
        db.TaskSubmissions.Add(submission);
        await db.SaveChangesAsync();
        var principal = new ClaimsPrincipal(new ClaimsIdentity(
        [
            new Claim(ClaimTypes.Role, RoleNames.NAME_ORGANIZATION_REVIEWER),
            new Claim(ClaimTypes.NameIdentifier, reviewer1.ToString())
        ], "CoreTest"));

        var result = await new TaskService(db, null!).UpsertScoreByReviewerAsync(
            principal, reviewer1, task.Id, teamId, subedition.Id, new(true));

        Assert.True(result.Review1Score);
        Assert.True(result.Review2Score);
        Assert.True(result.AutoReviewState);
        Assert.Equal(2, result.Version);
    }

    [Fact]
    public async Task ScoreByReviewer_RejectsReviewerWhoIsNotAssigned()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
        subedition.State = LifecycleStates.STATE_ACTIVE;
        var task = AddTask(subedition);
        var teamId = Guid.NewGuid();
        var reviewer1 = Guid.NewGuid();
        var reviewer2 = Guid.NewGuid();
        var otherReviewer = Guid.NewGuid();
        var submission = AddSubmission(task, "answer", teamId);
        submission.Reviewer1Id = reviewer1;
        submission.Reviewer2Id = reviewer2;
        db.TaskSubmissions.Add(submission);
        await db.SaveChangesAsync();
        var principal = Reviewer(otherReviewer);

        var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, null!).UpsertScoreByReviewerAsync(
            principal, otherReviewer, task.Id, teamId, subedition.Id, new(true)));

        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
    }

    [Fact]
    public async Task ScoreByReviewer_RejectsScoringBeforeAnswerPeriodEnds()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var reviewer = Guid.NewGuid();
        var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(1));
        subedition.State = LifecycleStates.STATE_ACTIVE;
        var task = AddTask(subedition);
        var teamId = Guid.NewGuid();
        var submission = AddSubmission(task, "answer", teamId);
        submission.Reviewer1Id = reviewer;
        submission.Reviewer2Id = Guid.NewGuid();
        db.TaskSubmissions.Add(submission);
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, null!).UpsertScoreByReviewerAsync(
            Reviewer(reviewer), reviewer, task.Id, teamId, subedition.Id, new(true)));

        Assert.Equal(KoalaErrorCodes.Conflict, error.ErrorCode);
    }

    [Fact]
    public async Task ScoreByReviewer_RejectsMissingSubmission()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var reviewer = Guid.NewGuid();
        var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
        subedition.State = LifecycleStates.STATE_ACTIVE;
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, null!).UpsertScoreByReviewerAsync(
            Reviewer(reviewer), reviewer, Guid.NewGuid(), Guid.NewGuid(), subedition.Id, new(true)));

        Assert.Equal(KoalaErrorCodes.TaskSubmissionNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task ScoreByReviewer_ClearsFinalScoreWhenReviewersDisagree()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
        subedition.State = LifecycleStates.STATE_ACTIVE;
        var task = AddTask(subedition);
        var teamId = Guid.NewGuid();
        var reviewer1 = Guid.NewGuid();
        var reviewer2 = Guid.NewGuid();
        var submission = AddSubmission(task, "answer", teamId);
        submission.Reviewer1Id = reviewer1;
        submission.Reviewer2Id = reviewer2;
        submission.Review2Score = true;
        submission.AutoReviewState = true;
        db.TaskSubmissions.Add(submission);
        await db.SaveChangesAsync();

        var result = await new TaskService(db, null!).UpsertScoreByReviewerAsync(
            Reviewer(reviewer1), reviewer1, task.Id, teamId, subedition.Id, new(false));

        Assert.False(result.Review1Score);
        Assert.True(result.Review2Score);
        Assert.Null(result.AutoReviewState);
    }

    [Theory]
    [InlineData(CompetitionTiers.TIER_1, true, false)]
    [InlineData(CompetitionTiers.TIER_2, false, true)]
    [InlineData(CompetitionTiers.TIER_1, true, true)]
    [InlineData(CompetitionTiers.TIER_2, true, true)]
    public async Task UpdateTeamSubmission_StoresOnlyTheLatestAnswerForEligibleTasks(string tier, bool primary, bool secondary)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var captainId = Guid.NewGuid();
        var teamId = Guid.NewGuid();
        var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(1));
        subedition.State = LifecycleStates.STATE_ACTIVE;
        subedition.Edition.State = LifecycleStates.STATE_ACTIVE;
        var task = AddTask(subedition);
        task.TaskItem.IsPrimarySchoolTask = primary;
        task.TaskItem.IsSecondarySchoolTask = secondary;
        var account = new Mock<IAccountModule>();
        account.Setup(module => module.Internal_GetTeamInfo(teamId)).ReturnsAsync(
            new _TeamResponseDto(teamId, subedition.EditionId, captainId, null, tier, "Team"));
        await db.SaveChangesAsync();

        var service = new TaskService(db, account.Object);
        var result = await service.UpdateTaskSubmissionTeamAsync(
            Captain(captainId), subedition.Id, task.Id, teamId, new UpsertTaskSubmissionDto("my answer", 0));

        Assert.Equal("my answer", result.Submission);
        Assert.Equal(1, result.Version);
        Assert.Equal(TaskSubmissionStates.STATE_SUBMITTED, result.State);
        AssertHiddenReviews(result);
        var updated = await service.UpdateTaskSubmissionTeamAsync(
            Captain(captainId), subedition.Id, task.Id, teamId, new UpsertTaskSubmissionDto("latest answer", result.Version!.Value));
        Assert.Equal(2, updated.Version);
        Assert.Equal("latest answer", Assert.Single(db.TaskSubmissions).Submission);
    }







    [Theory]
    [InlineData(CompetitionTiers.TIER_1, false, true)]
    [InlineData(CompetitionTiers.TIER_2, true, false)]
    [InlineData(CompetitionTiers.TIER_1, false, false)]
    [InlineData(CompetitionTiers.TIER_2, false, false)]
    public async Task UpdateTeamSubmission_RejectsTasksWithoutTheTeamsSchoolFlag(string tier, bool primary, bool secondary)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var captainId = Guid.NewGuid();
        var teamId = Guid.NewGuid();
        var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(1));
        subedition.State = LifecycleStates.STATE_ACTIVE;
        subedition.Edition.State = LifecycleStates.STATE_ACTIVE;
        var task = AddTask(subedition);
        task.TaskItem.IsPrimarySchoolTask = primary;
        task.TaskItem.IsSecondarySchoolTask = secondary;
        var account = new Mock<IAccountModule>();
        account.Setup(module => module.Internal_GetTeamInfo(teamId)).ReturnsAsync(
            new _TeamResponseDto(teamId, subedition.EditionId, captainId, null, tier, "Team"));
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, account.Object).UpdateTaskSubmissionTeamAsync(
            Captain(captainId), subedition.Id, task.Id, teamId, new UpsertTaskSubmissionDto("answer", 0)));

        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
        Assert.Empty(db.TaskSubmissions);
    }

}
