using koala.src.Modules.Core.Dtos;
using koala.src.Modules.Core.Services;
using koala.src.Modules.Core.Tests.UnitTests;
using koala.src.Shared;
using Xunit;

namespace koala.src.Modules.Core.Tests.ValidationTests;

public class TaskItemInputValidationTests
{
    [Theory]
    [InlineData("")]
    [InlineData(" ")]
    [InlineData("not-json")]
    [InlineData("{")]
    public async Task UpdateTaskItem_RejectsEmptyOrMalformedJson(string contentJson)
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        var opensAt = DateTime.UtcNow.AddDays(1);
        var subedition = new koala.src.Modules.Core.Entities.SubEdition
        {
            Id = Guid.NewGuid(), EditionId = edition.Id, Edition = edition, Name = "Validation round",
            State = LifecycleStates.STATE_INACTIVE, AnswerOpen = opensAt, AnswerClose = opensAt.AddDays(2),
            CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
        };
        var task = new koala.src.Modules.Core.Entities.TaskItem
        {
            Id = Guid.NewGuid(), SubEditionId = subedition.Id, SubEdition = subedition, Name = "Question",
            Tier = CompetitionTiers.TIER_1, ContentJson = "{}", CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow, Version = 1
        };
        db.SubEditions.Add(subedition);
        db.TaskItems.Add(task);
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => new EditionService(db, null!, string.Empty)
            .UpdateTaskItemAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id, task.Id,
                new TaskItemUpdateDto("Changed", CompetitionTiers.TIER_1, contentJson, task.Version)));

        Assert.Equal(KoalaErrorCodes.BadRequest, error.ErrorCode);
        Assert.Equal("{}", task.ContentJson);
        Assert.Equal(1, task.Version);
    }
}
