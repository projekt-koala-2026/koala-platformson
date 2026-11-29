using koala.src.Modules.Core.Entities;
using koala.src.Modules.Core;
using koala.src.Modules.Core.Services;
using koala.src.Shared;
using Xunit;
using Moq;
using koala.src.Shared.Account;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class RankingServiceTests
{

        [Theory]
        [InlineData("TIER_3")]
        [InlineData("tier_1")]
        [InlineData("Tier_2")]
        public async Task GetRanking_RejectsUnknownTier(string tier)
        {
            await using var db = CoreTestDatabase.Create();

            var error = await Assert.ThrowsAsync<KoalaException>(() => new RankingService(db, null!).GetRankingAsync(Guid.NewGuid(), tier, new PageQueryDto()));

            Assert.Equal(KoalaErrorCodes.BadRequest, error.ErrorCode);
        }

        [Fact]
        public async Task GenerateRanking_RejectsTeamWithUnknownTier()
        {
            await using var db = CoreTestDatabase.Create();
            var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_CLOSED);
            var subedition = NewSubedition(edition);
            db.SubEditions.Add(subedition);
            await db.SaveChangesAsync();
            var account = new Mock<IAccountModule>();
            account.Setup(module => module.Internal_GetTeamsForEditionAsync(edition.Id)).ReturnsAsync(
            [new _TeamResponseDto(Guid.NewGuid(), edition.Id, Guid.NewGuid(), null, "INVALID_TIER", "Invalid team")]);

            var error = await Assert.ThrowsAsync<KoalaException>(() => new RankingService(db, account.Object)
                .GenereteRankingFromSubEdtionAsync(CoreTestDatabase.Admin(), subedition.Id));

            Assert.Equal(KoalaErrorCodes.Conflict, error.ErrorCode);
        }

        [Fact]
        public async Task GenerateRanking_RejectsSubmissionWithoutFinalMatchingScores()
        {
            await using var db = CoreTestDatabase.Create();
            var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_CLOSED);
            var subedition = NewSubedition(edition);
            var task = NewTask(subedition, CompetitionTiers.TIER_1);
            var submission = new TaskSubmission
            {
                TaskId = task.Id, TaskItem = task, TeamId = Guid.NewGuid(), Submission = "answer", State = "SUBMITTED",
                Reviewer1Id = Guid.NewGuid(), Reviewer2Id = Guid.NewGuid(), Review1Score = true, Review2Score = false,
                AutoReviewState = null, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
            };
            db.SubEditions.Add(subedition);
            db.TaskSubmissions.Add(submission);
            await db.SaveChangesAsync();

            var error = await Assert.ThrowsAsync<KoalaException>(() => new RankingService(db, null!).GenereteRankingFromSubEdtionAsync(CoreTestDatabase.Admin(), subedition.Id));

            Assert.Equal(KoalaErrorCodes.Conflict, error.ErrorCode);
        }

        [Theory]
        [InlineData("missing-reviewer-one")]
        [InlineData("missing-reviewer-two")]
        [InlineData("same-reviewer-twice")]
        [InlineData("missing-score-one")]
        [InlineData("missing-score-two")]
        [InlineData("scores-disagree")]
        [InlineData("missing-final-score")]
        public async Task GenerateRanking_RejectsEachIncompleteReviewState(string invalidState)
        {
            await using var db = CoreTestDatabase.Create();
            var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_CLOSED);
            var subedition = NewSubedition(edition);
            var task = NewTask(subedition, CompetitionTiers.TIER_1);
            var reviewer1 = Guid.NewGuid();
            var reviewer2 = Guid.NewGuid();
            var submission = new TaskSubmission
            {
                TaskId = task.Id, TaskItem = task, TeamId = Guid.NewGuid(), Submission = "answer", State = "SUBMITTED",
                Reviewer1Id = reviewer1, Reviewer2Id = reviewer2, Review1Score = true, Review2Score = true,
                AutoReviewState = true, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
            };
            switch (invalidState)
            {
                case "missing-reviewer-one": submission.Reviewer1Id = null; break;
                case "missing-reviewer-two": submission.Reviewer2Id = null; break;
                case "same-reviewer-twice": submission.Reviewer2Id = reviewer1; break;
                case "missing-score-one": submission.Review1Score = null; break;
                case "missing-score-two": submission.Review2Score = null; break;
                case "scores-disagree": submission.Review2Score = false; break;
                case "missing-final-score": submission.AutoReviewState = null; break;
            }
            db.SubEditions.Add(subedition);
            db.TaskSubmissions.Add(submission);
            await db.SaveChangesAsync();

            var error = await Assert.ThrowsAsync<KoalaException>(() => new RankingService(db, null!)
                .GenereteRankingFromSubEdtionAsync(CoreTestDatabase.Admin(), subedition.Id));

            Assert.Equal(KoalaErrorCodes.Conflict, error.ErrorCode);
            Assert.Empty(db.Rankings);
        }

        [Fact]
        public async Task GenerateRanking_RejectsEditionWithoutTeams()
        {
            await using var db = CoreTestDatabase.Create();
            var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_CLOSED);
            var subedition = NewSubedition(edition);
            db.SubEditions.Add(subedition);
            await db.SaveChangesAsync();
            var account = new Mock<IAccountModule>();
            account.Setup(module => module.Internal_GetTeamsForEditionAsync(edition.Id)).ReturnsAsync([]);

            var error = await Assert.ThrowsAsync<KoalaException>(() => new RankingService(db, account.Object)
                .GenereteRankingFromSubEdtionAsync(CoreTestDatabase.Admin(), subedition.Id));

            Assert.Equal(KoalaErrorCodes.Conflict, error.ErrorCode);
        }

        [Fact]
        public async Task GenerateRanking_RejectsBeforeAnswerDeadlineForOpenEdition()
        {
            await using var db = CoreTestDatabase.Create();
            var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_ACTIVE);
            var subedition = NewSubedition(edition);
            subedition.AnswerClose = DateTime.UtcNow.AddDays(1);
            db.SubEditions.Add(subedition);
            await db.SaveChangesAsync();

            var error = await Assert.ThrowsAsync<KoalaException>(() => new RankingService(db, null!).GenereteRankingFromSubEdtionAsync(
                CoreTestDatabase.Admin(), subedition.Id));

            Assert.Equal(KoalaErrorCodes.Conflict, error.ErrorCode);
        }
}
