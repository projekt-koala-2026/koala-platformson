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
        public async Task AssignReviewers_RejectsSameReviewerInBothSlots()
        {
            await using var db = CoreTestDatabase.CreateRelational();
            var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
            await db.SaveChangesAsync();
            var reviewer = Guid.NewGuid();

            var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, null!).AssignReviewersAsync(
                CoreTestDatabase.Admin(), subedition.Id, Guid.NewGuid(), new AssignReviewersDto(reviewer, reviewer)));

            Assert.Equal(KoalaErrorCodes.BadRequest, error.ErrorCode);
        }

        [Fact]
        public async Task AssignReviewers_RejectsAssignmentBeforeAnswerDeadline()
        {
            await using var db = CoreTestDatabase.CreateRelational();
            var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(1));
            await db.SaveChangesAsync();
            var reviewer1 = Guid.NewGuid();
            var reviewer2 = Guid.NewGuid();

            var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, null!).AssignReviewersAsync(
                CoreTestDatabase.Admin(), subedition.Id, Guid.NewGuid(), new AssignReviewersDto(reviewer1, reviewer2)));

            Assert.Equal(KoalaErrorCodes.Conflict, error.ErrorCode);
        }

        [Theory]
        [InlineData(0)]
        [InlineData(1)]
        [InlineData(3)]
        public async Task AssignReviewers_RejectsReviewerResultCountOtherThanTwo(int verifiedCount)
        {
            await using var db = CoreTestDatabase.CreateRelational();
            var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
            await db.SaveChangesAsync();
            var reviewer1 = Guid.NewGuid();
            var reviewer2 = Guid.NewGuid();
            var account = new Mock<IAccountModule>();
            account.Setup(module => module.Internal_GetReviewerIdsAsync(It.IsAny<List<Guid>>()))
                .ReturnsAsync(Enumerable.Range(0, verifiedCount).Select(_ => Guid.NewGuid()).ToList());

            var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, account.Object).AssignReviewersAsync(
                CoreTestDatabase.Admin(), subedition.Id, Guid.NewGuid(), new AssignReviewersDto(reviewer1, reviewer2)));

            Assert.Equal(KoalaErrorCodes.BadRequest, error.ErrorCode);
            account.Verify(module => module.Internal_GetReviewerIdsAsync(It.Is<List<Guid>>(ids => ids.Count == 2)), Times.Once);
            Assert.Empty(db.TaskSubmissions);
        }

        [Fact]
        public async Task UpdateAssignedReviewer_RejectsSameOldAndNewReviewer()
        {
            await using var db = CoreTestDatabase.CreateRelational();
            var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
            await db.SaveChangesAsync();
            var reviewer = Guid.NewGuid();

            var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, null!).UpdateAssignedReviewer(
                CoreTestDatabase.Admin(), subedition.Id, Guid.NewGuid(), new AdminUpdateReviewersDto(reviewer, reviewer)));

            Assert.Equal(KoalaErrorCodes.BadRequest, error.ErrorCode);
        }

        [Theory]
        [InlineData(0)]
        [InlineData(2)]
        public async Task UpdateAssignedReviewer_RejectsReplacementReviewerResultCountOtherThanOne(int verifiedCount)
        {
            await using var db = CoreTestDatabase.CreateRelational();
            var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
            await db.SaveChangesAsync();
            var replacementReviewer = Guid.NewGuid();
            var account = new Mock<IAccountModule>();
            account.Setup(module => module.Internal_GetReviewerIdsAsync(It.IsAny<List<Guid>>()))
                .ReturnsAsync(Enumerable.Range(0, verifiedCount).Select(_ => Guid.NewGuid()).ToList());

            var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, account.Object).UpdateAssignedReviewer(
                CoreTestDatabase.Admin(), subedition.Id, Guid.NewGuid(), new AdminUpdateReviewersDto(Guid.NewGuid(), replacementReviewer)));

            Assert.Equal(KoalaErrorCodes.BadRequest, error.ErrorCode);
            account.Verify(module => module.Internal_GetReviewerIdsAsync(It.Is<List<Guid>>(ids => ids.Count == 1)), Times.Once);
        }

        [Fact]
        public async Task CreateTaskAnswer_RejectsDuplicateAnswerForSameTask()
        {
            await using var db = CoreTestDatabase.CreateRelational();
            var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
            var task = AddTask(subedition);
            db.TaskAnswers.Add(new TaskPartAnswer
            {
                Id = Guid.NewGuid(), TaskPartId = task.Id, TaskPart = task, Answer = "answer",
                CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
            });
            await db.SaveChangesAsync();

            var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, null!).CreateTaskAnswerAsync(CoreTestDatabase.Admin(), task.Id, new("answer")));

            Assert.Equal(KoalaErrorCodes.TaskAnswerAlreadyExists, error.ErrorCode);
        }

        [Theory]
        [InlineData(-1)]
        [InlineData(0)]
        [InlineData(1)]
        [InlineData(3)]
        public async Task UpdateTaskAnswer_RejectsVersionWhenItDoesNotMatch(int requestVersion)
        {
            await using var db = CoreTestDatabase.CreateRelational();
            var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
            var task = AddTask(subedition);
            var answer = new TaskPartAnswer
            {
                Id = Guid.NewGuid(), TaskPartId = task.Id, TaskPart = task, Answer = "current",
                CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 2
            };
            db.TaskAnswers.Add(answer);
            await db.SaveChangesAsync();

            var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, null!).UpdateTaskAnswerAsync(
                CoreTestDatabase.Admin(), task.Id, answer.Id, new("updated", requestVersion)));

            Assert.Equal(KoalaErrorCodes.ResourceVersionConflict, error.ErrorCode);
            Assert.Equal("current", answer.Answer);
        }

        [Fact]
        public async Task UpdateTaskAnswer_RejectsDuplicateAnswerText()
        {
            await using var db = CoreTestDatabase.CreateRelational();
            var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
            var task = AddTask(subedition);
            var current = new TaskPartAnswer
            {
                Id = Guid.NewGuid(), TaskPartId = task.Id, TaskPart = task, Answer = "current",
                CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
            };
            var duplicate = new TaskPartAnswer
            {
                Id = Guid.NewGuid(), TaskPartId = task.Id, TaskPart = task, Answer = "already used",
                CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
            };
            db.TaskAnswers.AddRange(current, duplicate);
            await db.SaveChangesAsync();

            var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, null!).UpdateTaskAnswerAsync(
                CoreTestDatabase.Admin(), task.Id, current.Id, new("already used", current.Version)));

            Assert.Equal(KoalaErrorCodes.TaskAnswerAlreadyExists, error.ErrorCode);
        }

        [Fact]
        public async Task AutoCheck_RejectsBeforeAnswerPeriodEnds()
        {
            await using var db = CoreTestDatabase.CreateRelational();
            var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(1));
            await db.SaveChangesAsync();

            var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, null!).AutoCheckEtap1SeriesubmissionsAsync(CoreTestDatabase.Admin(), subedition.Id));

            Assert.Equal(KoalaErrorCodes.Conflict, error.ErrorCode);
        }

        [Fact]
        public async Task AutoCheck_SkipsFieldsWithoutAnswerKeys()
        {
            await using var db = CoreTestDatabase.CreateRelational();
            var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(-1));
            var part = AddTask(subedition);
            var submission = AddSubmission(part, "manual answer", Guid.NewGuid());
            db.TaskSubmissions.Add(submission);
            await db.SaveChangesAsync();

            await new TaskService(db, null!).AutoCheckEtap1SeriesubmissionsAsync(CoreTestDatabase.Admin(), subedition.Id);

            Assert.Null(submission.AutoReviewState);
            Assert.Equal(1, submission.Version);
        }

        [Theory]
        [InlineData(-1)]
        [InlineData(0)]
        [InlineData(1)]
        [InlineData(3)]
        public async Task UpdateTeamSubmission_RejectsVersionWhenItDoesNotMatch(int requestVersion)
        {
            await using var db = CoreTestDatabase.CreateRelational();
            var captainId = Guid.NewGuid();
            var teamId = Guid.NewGuid();
            var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(1));
            subedition.State = LifecycleStates.STATE_ACTIVE;
            subedition.Edition.State = LifecycleStates.STATE_ACTIVE;
            var task = AddTask(subedition);
            var submission = AddSubmission(task, "original", teamId);
            submission.Version = 2;
            db.TaskSubmissions.Add(submission);
            var account = new Mock<IAccountModule>();
            account.Setup(module => module.Internal_GetTeamInfo(teamId)).ReturnsAsync(
                new _TeamResponseDto(teamId, subedition.EditionId, captainId, null, CompetitionTiers.TIER_1, "Team"));
            await db.SaveChangesAsync();

            var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, account.Object).UpdateTaskSubmissionTeamAsync(
                Captain(captainId), subedition.Id, task.Id, teamId, new UpsertTaskSubmissionDto("new answer", requestVersion)));

            Assert.Equal(KoalaErrorCodes.ResourceVersionConflict, error.ErrorCode);
            Assert.Equal("original", submission.Submission);
        }

        [Theory]
        [InlineData(true)]
        [InlineData(false)]
        public async Task UpdateTeamSubmission_RejectsOutsideAnswerWindow(bool beforeOpening)
        {
            await using var db = CoreTestDatabase.CreateRelational();
            var captainId = Guid.NewGuid();
            var teamId = Guid.NewGuid();
            var now = DateTime.UtcNow;
            var subedition = AddSubedition(db, beforeOpening ? now.AddDays(2) : now.AddDays(-1));
            subedition.State = LifecycleStates.STATE_ACTIVE;
            subedition.Edition.State = LifecycleStates.STATE_ACTIVE;
            subedition.AnswerOpen = beforeOpening ? now.AddDays(1) : now.AddDays(-3);
            var account = new Mock<IAccountModule>();
            account.Setup(module => module.Internal_GetTeamInfo(teamId)).ReturnsAsync(
                new _TeamResponseDto(teamId, subedition.EditionId, captainId, null, CompetitionTiers.TIER_1, "Team"));
            await db.SaveChangesAsync();

            var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, account.Object).UpdateTaskSubmissionTeamAsync(
                Captain(captainId), subedition.Id, Guid.NewGuid(), teamId, new UpsertTaskSubmissionDto("answer", 0)));

            Assert.Equal(KoalaErrorCodes.Conflict, error.ErrorCode);
        }

        [Fact]
        public async Task UpdateTeamSubmission_RejectsTeamFromAnotherEdition()
        {
            await using var db = CoreTestDatabase.CreateRelational();
            var captainId = Guid.NewGuid();
            var teamId = Guid.NewGuid();
            var subedition = AddSubedition(db, DateTime.UtcNow.AddDays(1));
            var account = new Mock<IAccountModule>();
            account.Setup(module => module.Internal_GetTeamInfo(teamId)).ReturnsAsync(
                new _TeamResponseDto(teamId, Guid.NewGuid(), captainId, null, CompetitionTiers.TIER_1, "Foreign team"));
            await db.SaveChangesAsync();

            var error = await Assert.ThrowsAsync<KoalaException>(() => new TaskService(db, account.Object).UpdateTaskSubmissionTeamAsync(
                Captain(captainId), subedition.Id, Guid.NewGuid(), teamId, new UpsertTaskSubmissionDto("answer", 0)));

            Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
        }
}
