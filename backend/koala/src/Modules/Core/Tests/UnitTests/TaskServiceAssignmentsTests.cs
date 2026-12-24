using koala.src.Modules.Core.Dtos;
using koala.src.Modules.Core.Services;
using koala.src.Shared;
using koala.src.Shared.Account;
using Microsoft.EntityFrameworkCore;
using Moq;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class TaskServiceTests
{
    [Fact]
    public async Task AssignReviewers_AssignsEveryPartOfTaskButLeavesOtherTasksAlone()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var series = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
        var firstPart = AddTask(series);
        var secondPart = CoreTestDatabase.Part(firstPart.TaskItem, "b");
        var unrelatedPart = AddTask(series);
        var first = AddSubmission(firstPart, "one", Guid.NewGuid());
        var second = AddSubmission(secondPart, "two", Guid.NewGuid());
        var unrelated = AddSubmission(unrelatedPart, "other", Guid.NewGuid());
        db.TaskSubmissions.AddRange(first, second, unrelated);
        await db.SaveChangesAsync();
        var pair = new AssignReviewersDto(Guid.NewGuid(), Guid.NewGuid());
        var account = VerifiedReviewers();

        await new TaskService(db, account.Object).AssignReviewersAsync(CoreTestDatabase.Admin(), series.Id, firstPart.TaskItemId, pair);
        db.ChangeTracker.Clear();
        var assigned = await db.TaskSubmissions.Where(s => s.TaskPart.TaskItemId == firstPart.TaskItemId).ToListAsync();
        Assert.Equal(2, assigned.Count);
        Assert.All(assigned, s =>
        {
            Assert.Equal(pair.Reviewer1Id, s.Reviewer1Id);
            Assert.Equal(pair.Reviewer2Id, s.Reviewer2Id);
            Assert.Equal(2, s.Version);
        });
        var untouched = await db.TaskSubmissions.SingleAsync(s => s.TaskPartId == unrelatedPart.Id);
        Assert.Null(untouched.Reviewer1Id);
        Assert.Null(untouched.Reviewer2Id);
        Assert.Equal(1, untouched.Version);
    }

    [Theory]
    [InlineData(1)]
    [InlineData(2)]
    public async Task ReplaceReviewer_TransfersGradedAndUngradedSlotsWithoutChangingScores(int slot)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var series = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
        var part = AddTask(series);
        var old = Guid.NewGuid(); var partner = Guid.NewGuid(); var replacement = Guid.NewGuid();
        var graded = AddSubmission(part, "graded", Guid.NewGuid());
        var pending = AddSubmission(part, "pending", Guid.NewGuid());
        foreach (var submission in new[] { graded, pending })
        {
            submission.Reviewer1Id = slot == 1 ? old : partner;
            submission.Reviewer2Id = slot == 2 ? old : partner;
        }
        if (slot == 1) { graded.Review1Score = false; pending.Review2Score = true; }
        else { graded.Review2Score = false; pending.Review1Score = true; }
        db.TaskSubmissions.AddRange(graded, pending);
        await db.SaveChangesAsync();
        var service = new TaskService(db, VerifiedReviewers().Object);

        await service.UpdateAssignedReviewer(CoreTestDatabase.Admin(), series.Id, part.TaskItemId, new(old, replacement));
        db.ChangeTracker.Clear();
        var savedGraded = await db.TaskSubmissions.SingleAsync(s => s.TeamId == graded.TeamId);
        var savedPending = await db.TaskSubmissions.SingleAsync(s => s.TeamId == pending.TeamId);
        Assert.Equal(replacement, slot == 1 ? savedGraded.Reviewer1Id : savedGraded.Reviewer2Id);
        Assert.Equal(partner, slot == 1 ? savedGraded.Reviewer2Id : savedGraded.Reviewer1Id);
        Assert.False(slot == 1 ? savedGraded.Review1Score : savedGraded.Review2Score);
        Assert.Equal(2, savedGraded.Version);
        Assert.Equal(replacement, slot == 1 ? savedPending.Reviewer1Id : savedPending.Reviewer2Id);
        Assert.Null(slot == 1 ? savedPending.Review1Score : savedPending.Review2Score);
        Assert.True(slot == 1 ? savedPending.Review2Score : savedPending.Review1Score);
        Assert.Equal(2, savedPending.Version);
        var outstanding = await service.GetTaskItemPendingReviewersAsync(CoreTestDatabase.Admin(), part.TaskItemId);
        Assert.Contains(outstanding, r => r.ReviewerId == replacement && r.Pending == 1);
        Assert.DoesNotContain(outstanding, r => r.ReviewerId == old);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task ReplaceReviewer_RejectsDuplicatePairEvenOnFullyGradedSubmission(bool oldOccupiesBothSlots)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var series = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
        var part = AddTask(series);
        var old = Guid.NewGuid();
        var replacement = Guid.NewGuid();
        var submission = AddSubmission(part, "answer", Guid.NewGuid());
        submission.Reviewer1Id = old;
        submission.Reviewer2Id = oldOccupiesBothSlots ? old : replacement;
        submission.Review1Score = false;
        submission.Review2Score = true;
        db.TaskSubmissions.Add(submission);
        await db.SaveChangesAsync();
        var service = new TaskService(db, VerifiedReviewers().Object);

        var error = await Assert.ThrowsAsync<KoalaException>(() => service.UpdateAssignedReviewer(
            CoreTestDatabase.Admin(), series.Id, part.TaskItemId, new(old, replacement)));

        Assert.Equal(KoalaErrorCodes.Conflict, error.ErrorCode);
        db.ChangeTracker.Clear();
        var saved = await db.TaskSubmissions.SingleAsync();
        Assert.Equal((old, oldOccupiesBothSlots ? old : replacement, false, true, 1),
            (saved.Reviewer1Id, saved.Reviewer2Id, saved.Review1Score, saved.Review2Score, saved.Version));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task AssignmentConflicts_DoNotPartiallyWriteAnySubmission(bool replacement)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var series = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
        var part = AddTask(series);
        var old = Guid.NewGuid(); var partner = Guid.NewGuid();
        var assigned = AddSubmission(part, "assigned", Guid.NewGuid());
        assigned.Reviewer1Id = old; assigned.Reviewer2Id = partner;
        var unassigned = AddSubmission(part, "unassigned", Guid.NewGuid());
        db.TaskSubmissions.AddRange(assigned, unassigned);
        await db.SaveChangesAsync();
        var service = new TaskService(db, VerifiedReviewers().Object);
        var error = await Assert.ThrowsAsync<KoalaException>(() => replacement
            ? service.UpdateAssignedReviewer(CoreTestDatabase.Admin(), series.Id, part.TaskItemId, new(old, partner))
            : service.AssignReviewersAsync(CoreTestDatabase.Admin(), series.Id, part.TaskItemId, new(Guid.NewGuid(), Guid.NewGuid())));
        Assert.Equal(KoalaErrorCodes.Conflict, error.ErrorCode);
        db.ChangeTracker.Clear();
        var saved = await db.TaskSubmissions.SingleAsync(s => s.TeamId == assigned.TeamId);
        Assert.Equal(old, saved.Reviewer1Id); Assert.Equal(partner, saved.Reviewer2Id);
        var pending = await db.TaskSubmissions.SingleAsync(s => s.TeamId == unassigned.TeamId);
        Assert.Null(pending.Reviewer1Id); Assert.Null(pending.Reviewer2Id);
        Assert.All(await db.TaskSubmissions.ToListAsync(), s => Assert.Equal(1, s.Version));
    }

    private static Mock<IAccountModule> VerifiedReviewers()
    {
        var account = new Mock<IAccountModule>();
        account.Setup(a => a.Internal_GetReviewerIdsAsync(It.IsAny<List<Guid>>())).ReturnsAsync((List<Guid> ids) => ids);
        return account;
    }
}
