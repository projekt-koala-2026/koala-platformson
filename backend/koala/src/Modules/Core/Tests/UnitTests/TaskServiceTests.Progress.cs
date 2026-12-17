using koala.src.Modules.Core.Dtos;
using koala.src.Modules.Core.Entities;
using koala.src.Modules.Core.Services;
using koala.src.Shared;
using koala.src.Shared.Account;
using Moq;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class TaskServiceTests
{
    [Theory]
    [InlineData("automatic", null, KoalaErrorCodes.Unauthenticated)]
    [InlineData("pairs", null, KoalaErrorCodes.Unauthenticated)]
    [InlineData("pairs", RoleNames.NAME_TEAM_CAPTAIN, KoalaErrorCodes.Forbidden)]
    [InlineData("pairs", RoleNames.NAME_ORGANIZATION_ADMIN, KoalaErrorCodes.TaskNotFound)]
    [InlineData("pending", null, KoalaErrorCodes.Unauthenticated)]
    [InlineData("pending", RoleNames.NAME_ORGANIZATION_EDITOR, KoalaErrorCodes.Forbidden)]
    [InlineData("pending", RoleNames.NAME_ORGANIZATION_ADMIN, KoalaErrorCodes.TaskNotFound)]
    [InlineData("submissions", null, KoalaErrorCodes.Unauthenticated)]
    [InlineData("submissions", RoleNames.NAME_ORGANIZATION_REVIEWER, KoalaErrorCodes.Forbidden)]
    public async Task AdminProgress_ValidatesAccessAndRequestedResource(string report, string? role, string expected)
    {
        await using var db = CoreTestDatabase.Create();
        var service = new TaskService(db, Mock.Of<IAccountModule>());
        var caller = role is null ? null : CoreTestDatabase.Principal(role);

        Task Read() => report switch
        {
            "automatic" => service.GetEtap1SeriesAutoCheckProgressAsync(caller, Guid.Empty),
            "pairs" => service.GetTaskItemReviewProgressAsync(caller, Guid.Empty),
            "pending" => service.GetTaskItemPendingReviewersAsync(caller, Guid.Empty),
            "submissions" => service.GetTaskItemSubmissionsAsync(caller, Guid.Empty, new()),
            _ => throw new ArgumentOutOfRangeException(nameof(report))
        };

        var error = await Assert.ThrowsAsync<KoalaException>(Read);
        Assert.Equal(expected, error.ErrorCode);
    }

    [Fact]
    public async Task AutoCheckProgress_SeparatesReadyMissingKeyManualAndAlreadyCheckedSubmissions()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var now = DateTime.UtcNow;
        var series = AddSubedition(db, now.AddDays(-1));
        var otherSeries = AddSubedition(db, now.AddDays(-2));
        var keyedPart = AddTask(series);
        var unkeyedPart = AddTask(series);
        keyedPart.TaskAnswers.Add(new TaskPartAnswer
        {
            Id = Guid.NewGuid(), TaskPartId = keyedPart.Id, Answer = "correct",
            CreatedAt = now, UpdatedAt = now, Version = 1
        });
        var manuallyReviewedFirst = AddSubmission(keyedPart, "manual", Guid.NewGuid());
        manuallyReviewedFirst.Review1Score = false;
        var manuallyReviewedSecond = AddSubmission(unkeyedPart, "manual", Guid.NewGuid());
        manuallyReviewedSecond.Review2Score = true;
        var autoCorrect = AddSubmission(keyedPart, "correct", Guid.NewGuid());
        autoCorrect.AutoReviewState = true;
        var autoIncorrect = AddSubmission(keyedPart, "wrong", Guid.NewGuid());
        autoIncorrect.AutoReviewState = false;
        db.TaskSubmissions.AddRange(manuallyReviewedFirst, manuallyReviewedSecond, autoCorrect, autoIncorrect,
            AddSubmission(keyedPart, "ready", Guid.NewGuid()), AddSubmission(unkeyedPart, "no key", Guid.NewGuid()),
            AddSubmission(AddTask(otherSeries), "outside series", Guid.NewGuid()));
        await db.SaveChangesAsync();
        db.ChangeTracker.Clear();
        var service = new TaskService(db, Mock.Of<IAccountModule>());

        var progress = await service.GetEtap1SeriesAutoCheckProgressAsync(CoreTestDatabase.Admin(), series.Id);

        Assert.Equal(new AutoCheckProgressDto(6, 1, 1, 2), progress);
    }

    [Fact]
    public async Task ReviewReports_SeparateUnassignedIncompleteAndPairedWorkAndDeduplicateReplacements()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var series = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
        var part = AddTask(series);
        var other = AddTask(series);
        var alice = Guid.NewGuid();
        var bob = Guid.NewGuid();
        var carol = Guid.NewGuid();
        var completed = Guid.NewGuid();
        db.TaskSubmissions.AddRange(
            ForReview(part, null, null),
            ForReview(part, alice, null),
            ForReview(part, null, bob, rightScore: false),
            ForReview(part, alice, bob),
            ForReview(part, alice, bob, leftScore: false),
            ForReview(part, alice, bob, leftScore: true, rightScore: false),
            ForReview(part, bob, alice, leftScore: true),
            ForReview(part, alice, carol, rightScore: true),
            ForReview(part, alice, completed, leftScore: true, rightScore: true),
            ForReview(other, alice, carol));
        await db.SaveChangesAsync();
        db.ChangeTracker.Clear();
        var service = new TaskService(db, Mock.Of<IAccountModule>());
        var admin = CoreTestDatabase.Admin();

        var report = await service.GetTaskItemReviewProgressAsync(admin, part.TaskItemId);
        var pending = await service.GetTaskItemPendingReviewersAsync(admin, part.TaskItemId);

        Assert.Equal((9, 1, 2), (report.TotalSubmissions, report.Unassigned, report.Incomplete));
        Assert.Equal(4, report.Pairs.Count);
        Assert.Contains(new ReviewPairProgressDto(alice, bob, 3, 2, 1, 1, 2, 2), report.Pairs);
        Assert.Contains(new ReviewPairProgressDto(bob, alice, 1, 1, 0, 0, 1, 1), report.Pairs);
        Assert.Contains(new ReviewPairProgressDto(alice, carol, 1, 0, 1, 1, 0, 1), report.Pairs);
        Assert.Contains(new ReviewPairProgressDto(alice, completed, 1, 1, 1, 0, 0, 0), report.Pairs);
        Assert.Equal(2, pending.Count);
        var pendingAlice = Assert.Single(pending, row => row.ReviewerId == alice);
        Assert.Equal(4, pendingAlice.Pending);
        Assert.Equal(new[] { bob, carol }.Order(), pendingAlice.UnavailableReplacements.Order());
        var pendingBob = Assert.Single(pending, row => row.ReviewerId == bob);
        Assert.Equal(2, pendingBob.Pending);
        Assert.Equal(alice, Assert.Single(pendingBob.UnavailableReplacements));
    }

    [Fact]
    public async Task ReviewProgressForExistingTaskWithoutSubmissionsIsZero()
    {
        await using var db = CoreTestDatabase.Create();
        var (_, _, part) = await AddActiveTaskAsync(db);
        var service = new TaskService(db, Mock.Of<IAccountModule>());
        var admin = CoreTestDatabase.Admin();

        var review = await service.GetTaskItemReviewProgressAsync(admin, part.TaskItemId);
        Assert.Equal((0, 0, 0), (review.TotalSubmissions, review.Unassigned, review.Incomplete));
        Assert.Empty(review.Pairs);
        Assert.Empty(await service.GetTaskItemPendingReviewersAsync(admin, part.TaskItemId));
    }

    [Theory]
    [InlineData(0, 2, 2)]
    [InlineData(1, 2, 1)]
    [InlineData(2, 2, 0)]
    [InlineData(0, 0, 0)]
    public async Task AdminSubmissions_PaginatesTheSelectedTaskAndRetainsReviewFields(int number, int size, int expectedRows)
    {
        await using var db = CoreTestDatabase.Create();
        var series = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
        var part = AddTask(series);
        var reviewerId = Guid.NewGuid();
        var rows = Enumerable.Range(0, 3).Select(_ => ForReview(part, reviewerId, null, leftScore: false)).ToArray();
        db.TaskSubmissions.AddRange(rows);
        db.TaskSubmissions.Add(ForReview(AddTask(series), Guid.NewGuid(), null));
        await db.SaveChangesAsync();
        var service = new TaskService(db, Mock.Of<IAccountModule>());

        var (result, pagination) = await service.GetTaskItemSubmissionsAsync(CoreTestDatabase.Admin(), part.TaskItemId, new(number, size));

        Assert.Equal(new ApiPagination(number, size, 3), pagination);
        Assert.Equal(expectedRows, result.Count);
        Assert.All(result, row =>
        {
            Assert.Equal(part.Id, row.TaskPartId);
            Assert.Equal(part.TaskItemId, row.TaskItemId);
            Assert.Equal(reviewerId, row.Reviewer1Id);
            Assert.False(row.Review1Score);
            Assert.Null(row.Review2Score);
            Assert.Contains(rows, item => item.TeamId == row.TeamId && item.Submission == row.Submission);
        });
    }

    private static TaskPartSubmission ForReview(TaskPart part, Guid? left, Guid? right, bool? leftScore = null,
        bool? rightScore = null)
    {
        var submission = AddSubmission(part, "answer", Guid.NewGuid());
        submission.Reviewer1Id = left;
        submission.Reviewer2Id = right;
        submission.Review1Score = leftScore;
        submission.Review2Score = rightScore;
        return submission;
    }
}
