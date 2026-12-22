using koala.src.Modules.Core.Entities;
using koala.src.Shared;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class EditionServiceTests
{
    [Theory]
    [InlineData("missing-first-reviewer")]
    [InlineData("missing-second-reviewer")]
    [InlineData("duplicate-reviewer")]
    [InlineData("missing-first-score")]
    [InlineData("missing-second-score")]
    [InlineData("different-scores")]
    [InlineData("missing-final-score")]
    [InlineData("both-correct")]
    [InlineData("both-incorrect")]
    public async Task CloseSeries_RequiresDistinctReviewersMatchingScoresAndFinalResult(string review)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var series = CoreTestDatabase.Series(edition, expired: true);
        var otherSeries = CoreTestDatabase.Series(edition, expired: true, name: "Other series");
        var part = CoreTestDatabase.Part(CoreTestDatabase.Task(series));
        var otherPart = CoreTestDatabase.Part(CoreTestDatabase.Task(otherSeries));
        var submission = NewSubmission(part);
        submission.Reviewer1Id = Guid.NewGuid();
        submission.Reviewer2Id = Guid.NewGuid();
        submission.Review1Score = true;
        submission.Review2Score = true;
        submission.AutoReviewState = true;
        switch (review)
        {
            case "missing-first-reviewer": submission.Reviewer1Id = null; break;
            case "missing-second-reviewer": submission.Reviewer2Id = null; break;
            case "duplicate-reviewer": submission.Reviewer2Id = submission.Reviewer1Id; break;
            case "missing-first-score": submission.Review1Score = null; break;
            case "missing-second-score": submission.Review2Score = null; break;
            case "different-scores": submission.Review2Score = false; break;
            case "missing-final-score": submission.AutoReviewState = null; break;
            case "both-incorrect":
                submission.Review1Score = false;
                submission.Review2Score = false;
                submission.AutoReviewState = false;
                break;
        }
        db.TaskSubmissions.AddRange(submission, NewSubmission(otherPart));
        await db.SaveChangesAsync();
        db.ChangeTracker.Clear();
        var service = CreateService(db);
        var canClose = review is "both-correct" or "both-incorrect";

        if (canClose)
        {
            var result = await service.CloseEtap1SeriesAsync(CoreTestDatabase.Admin(), edition.Id, series.Id);
            Assert.Equal(LifecycleStates.STATE_CLOSED, result.State);
            Assert.Equal(2, result.Version);
        }
        else
        {
            var error = await Assert.ThrowsAsync<KoalaException>(() => service.CloseEtap1SeriesAsync(CoreTestDatabase.Admin(), edition.Id, series.Id));
            Assert.Equal(KoalaErrorCodes.Conflict, error.ErrorCode);
        }

        var saved = await db.Etap1Series.AsNoTracking().SingleAsync(s => s.Id == series.Id);
        Assert.Equal(canClose ? (LifecycleStates.STATE_CLOSED, 2) : (LifecycleStates.STATE_ACTIVE, 1),
            (saved.State, saved.Version));
        Assert.Equal(LifecycleStates.STATE_ACTIVE, (await db.Etap1Series.AsNoTracking().SingleAsync(s => s.Id == otherSeries.Id)).State);
        Assert.Equal(2, await db.TaskSubmissions.CountAsync());
    }

    [Theory]
    [InlineData(null, KoalaErrorCodes.Unauthenticated)]
    [InlineData(RoleNames.NAME_ORGANIZATION_REVIEWER, KoalaErrorCodes.Forbidden)]
    [InlineData(RoleNames.NAME_ORGANIZATION_EDITOR, KoalaErrorCodes.Forbidden)]
    public async Task CloseSeries_RejectsUnauthorizedCallsBeforeResourceLookup(string? role, string expected)
    {
        await using var db = CoreTestDatabase.Create();
        var caller = role is null ? null : CoreTestDatabase.Principal(role);

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).CloseEtap1SeriesAsync(caller, Guid.Empty, Guid.Empty));

        Assert.Equal(expected, error.ErrorCode);
    }

    private static TaskPartSubmission NewSubmission(TaskPart part) => new()
    {
        TaskPartId = part.Id, TaskPart = part, TeamId = Guid.NewGuid(), Submission = "answer",
        State = TaskSubmissionStates.STATE_UNCHECKED, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
    };
}
