using System.Security.Claims;
using koala.src.Modules.Core.Dtos;
using koala.src.Modules.Core.Services;
using koala.src.Modules.Core.Tests.UnitTests;
using koala.src.Shared;
using Xunit;

namespace koala.src.Modules.Core.Tests.ValidationTests;

public class TaskItemServiceValidationTests
{
    [Theory]
    [InlineData("create")]
    [InlineData("update")]
    [InlineData("delete")]
    [InlineData("part")]
    [InlineData("answer")]
    public async Task Mutations_RequireAdminBeforeLookingUpResources(string operation)
    {
        await using var db = CoreTestDatabase.Create();
        var service = new TaskService(db, null!);
        foreach (var caller in new ClaimsPrincipal?[] { null, CoreTestDatabase.Principal(RoleNames.NAME_ORGANIZATION_EDITOR), CoreTestDatabase.Principal(RoleNames.NAME_ORGANIZATION_REVIEWER) })
        {
            var id = Guid.NewGuid();
            var error = await Assert.ThrowsAsync<KoalaException>(() => operation switch
            {
                "create" => service.CreateTaskItemAsync(caller, id, new("Task", true, false, [])),
                "update" => service.UpdateTaskItemAsync(caller, id, id, new("Task", true, false)),
                "delete" => service.DeleteTaskItemAsync(caller, id, id),
                "part" => service.CreateTaskPartAsync(caller, id, new("Part", "Description", 10, [])),
                _ => service.CreateTaskAnswerAsync(caller, id, new("key"))
            });
            Assert.Equal(caller == null ? KoalaErrorCodes.Unauthenticated : KoalaErrorCodes.Forbidden, error.ErrorCode);
        }
        Assert.Empty(db.TaskItems);
        Assert.Empty(db.TaskParts);
        Assert.Empty(db.TaskAnswers);
    }

    [Theory]
    [InlineData("item")]
    [InlineData("list")]
    public async Task AdministrativeReads_DoNotExposeKeysToCaptainsOrEditors(string operation)
    {
        await using var db = CoreTestDatabase.Create();
        var service = new TaskService(db, null!);
        foreach (var role in new[] { RoleNames.NAME_TEAM_CAPTAIN, RoleNames.NAME_ORGANIZATION_EDITOR })
        {
            var caller = CoreTestDatabase.Principal(role);
            var error = await Assert.ThrowsAsync<KoalaException>(() => operation == "item"
                ? (Task)service.GetTaskItemAsync(caller, Guid.NewGuid(), Guid.NewGuid())
                : service.GetTaskItemsAsync(caller, Guid.NewGuid(), new PageQueryDto()));
            Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
        }
    }

    [Fact]
    public async Task AnswerKeys_AreScopedToOnePartEvenWhenTextMatches()
    {
        await using var db = CoreTestDatabase.Create();
        var task = CoreTestDatabase.Task(CoreTestDatabase.Series(CoreTestDatabase.Edition()));
        var first = CoreTestDatabase.Part(task, "a");
        var second = CoreTestDatabase.Part(task, "b");
        db.TaskParts.AddRange(first, second);
        await db.SaveChangesAsync();
        var service = new TaskService(db, null!);
        var answer = await service.CreateTaskAnswerAsync(CoreTestDatabase.Admin(), first.Id, new("42"));
        await service.CreateTaskAnswerAsync(CoreTestDatabase.Admin(), second.Id, new("42"));
        var error = await Assert.ThrowsAsync<KoalaException>(() => service.DeleteTaskAnswerAsync(CoreTestDatabase.Admin(), second.Id, answer.Id));
        Assert.Equal(KoalaErrorCodes.TaskAnswerNotFound, error.ErrorCode);
        Assert.Equal(2, db.TaskAnswers.Count());
    }
}
