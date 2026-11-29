using koala.src.Modules.Core.Dtos;
using koala.src.Modules.Core.Entities;
using koala.src.Modules.Core.Services;
using koala.src.Shared;
using Xunit;
using System.Security.Claims;
using koala.src.Shared.Account;
using Moq;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class TaskItemServiceTests
{

        [Fact]
        public async Task CreateTaskItem_RejectsDuplicateNameInSubedition()
        {
            await using var db = CoreTestDatabase.Create();
            var (edition, subedition) = await AddSubeditionAsync(db);
            var service = Service(db);
            var request = new TaskItemCreateDto("Question one", CompetitionTiers.TIER_1, "{}");
            await service.CreateTaskItemAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id, request);

            var error = await Assert.ThrowsAsync<KoalaException>(() => service.CreateTaskItemAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id, request));

            Assert.Equal(KoalaErrorCodes.TaskAlreadyExists, error.ErrorCode);
            Assert.Single(db.TaskItems);
        }

        [Theory]
        [InlineData("UNKNOWN_TIER")]
        [InlineData("")]
        [InlineData(" ")]
        [InlineData("tier_1")]
        public async Task UpdateTaskItem_RejectsInvalidTierBeforeDatabaseUpdate(string tier)
        {
            await using var db = CoreTestDatabase.Create();
            var (edition, subedition) = await AddSubeditionAsync(db);
            var task = await Service(db).CreateTaskItemAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id,
                new TaskItemCreateDto("Original", CompetitionTiers.TIER_1, "{}"));

            var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db).UpdateTaskItemAsync(CoreTestDatabase.Admin(),
                edition.Id, subedition.Id, task.Id, new TaskItemUpdateDto("Changed", tier, "{}", task.Version)));

            Assert.Equal(KoalaErrorCodes.BadRequest, error.ErrorCode);
            Assert.Equal("Original", db.TaskItems.Single().Name);
        }

        [Fact]
        public async Task UpdateTaskItem_RejectsMalformedJsonBeforeDatabaseUpdate()
        {
            await using var db = CoreTestDatabase.Create();
            var (edition, subedition) = await AddSubeditionAsync(db);
            var task = await Service(db).CreateTaskItemAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id,
                new TaskItemCreateDto("Original", CompetitionTiers.TIER_1, "{}"));

            var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db).UpdateTaskItemAsync(CoreTestDatabase.Admin(),
                edition.Id, subedition.Id, task.Id, new TaskItemUpdateDto("Changed", CompetitionTiers.TIER_2, "{invalid", task.Version)));

            Assert.Equal(KoalaErrorCodes.BadRequest, error.ErrorCode);
            Assert.Equal("Original", db.TaskItems.Single().Name);
            Assert.Equal("{}", db.TaskItems.Single().ContentJson);
        }

        [Fact]
        public async Task UpdateTaskItem_RejectsBlankNameBeforeDatabaseUpdate()
        {
            await using var db = CoreTestDatabase.Create();
            var (edition, subedition) = await AddSubeditionAsync(db);
            var task = await Service(db).CreateTaskItemAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id,
                new TaskItemCreateDto("Original", CompetitionTiers.TIER_1, "{}"));

            var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db).UpdateTaskItemAsync(CoreTestDatabase.Admin(),
                edition.Id, subedition.Id, task.Id, new TaskItemUpdateDto("  ", CompetitionTiers.TIER_2, "{}", task.Version)));

            Assert.Equal(KoalaErrorCodes.BadRequest, error.ErrorCode);
            Assert.Equal("Original", db.TaskItems.Single().Name);
        }

        [Fact]
        public async Task UpdateTaskItem_RejectsDuplicateTaskNameBeforeDatabaseUpdate()
        {
            await using var db = CoreTestDatabase.Create();
            var (edition, subedition) = await AddSubeditionAsync(db);
            var service = Service(db);
            var first = await service.CreateTaskItemAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id,
                new TaskItemCreateDto("First", CompetitionTiers.TIER_1, "{}"));
            await service.CreateTaskItemAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id,
                new TaskItemCreateDto("Second", CompetitionTiers.TIER_2, "{}"));

            var error = await Assert.ThrowsAsync<KoalaException>(() => service.UpdateTaskItemAsync(CoreTestDatabase.Admin(),
                edition.Id, subedition.Id, first.Id, new TaskItemUpdateDto("Second", CompetitionTiers.TIER_2, "{}", first.Version)));

            Assert.Equal(KoalaErrorCodes.TaskAlreadyExists, error.ErrorCode);
            Assert.Equal(new[] { "First", "Second" }, db.TaskItems.OrderBy(item => item.Name).Select(item => item.Name));
        }
}
