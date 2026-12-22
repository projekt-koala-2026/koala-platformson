using koala.src.Modules.Core.Data;
using koala.src.Modules.Core.Dtos;
using koala.src.Modules.Core.Entities;
using koala.src.Modules.Core.Services;
using koala.src.Shared;
using koala.src.Shared.Account;
using Moq;
using System.Security.Claims;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public class TaskItemServiceTests
{
    [Theory]
    [InlineData(true, false)]
    [InlineData(false, true)]
    [InlineData(true, true)]
    public async Task CreateTaskItem_PersistsSchoolFlagsPartsAndAcceptedAnswers(bool primary, bool secondary)
    {
        await using var db = CoreTestDatabase.Create();
        var series = CoreTestDatabase.Series(CoreTestDatabase.Edition());
        db.Etap1Series.Add(series); await db.SaveChangesAsync();
        var result = await Service(db).CreateTaskItemAsync(CoreTestDatabase.Admin(), series.Id,
            new("Question", primary, secondary, [new("a", "First field", 40, [new("1/2"), new("0,5")]), new("b", "Second field", 20, [])]));
        Assert.Equal(series.Id, result.Etap1SeriesId);
        Assert.Equal(primary, result.IsPrimarySchoolTask); Assert.Equal(secondary, result.IsSecondarySchoolTask);
        Assert.Equal(1, result.Version); Assert.Equal(2, result.TaskPartDtos.Count);
        Assert.Equal(2, db.TaskParts.Count()); Assert.Equal(2, db.TaskAnswers.Count());
        Assert.All(result.TaskPartDtos, p => Assert.Equal(result.Id, p.TaskItemId));
        Assert.Equal(new[] { "0,5", "1/2" }, result.TaskPartDtos[0].TaskAnswerDtos!.Select(a => a.Answer).Order());
    }

    [Fact]
    public async Task CreateTaskItem_RejectsClosedSeriesWithoutWritingTask()
    {
        await using var db = CoreTestDatabase.Create();
        var series = CoreTestDatabase.Series(CoreTestDatabase.Edition(), LifecycleStates.STATE_CLOSED);
        db.Etap1Series.Add(series); await db.SaveChangesAsync();
        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db).CreateTaskItemAsync(CoreTestDatabase.Admin(), series.Id, new("Question", true, false, [])));
        Assert.Equal(KoalaErrorCodes.Etap1SeriesNotFound, error.ErrorCode); Assert.Empty(db.TaskItems);
    }

    [Fact]
    public async Task CreateTaskItem_AllowsSameNameInDifferentSeries()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        var first = CoreTestDatabase.Series(edition, name: "First"); var second = CoreTestDatabase.Series(edition, name: "Second");
        db.Etap1Series.AddRange(first, second); await db.SaveChangesAsync();
        await Service(db).CreateTaskItemAsync(CoreTestDatabase.Admin(), first.Id, new("Same", true, true, []));
        await Service(db).CreateTaskItemAsync(CoreTestDatabase.Admin(), second.Id, new("Same", true, true, []));
        Assert.Equal(2, db.TaskItems.Count());
    }

    [Fact]
    public async Task GetTaskItem_ReviewerReadsPartsAndAnswerKeys()
    {
        await using var db = CoreTestDatabase.Create();
        var (series, task, part) = await SeedAsync(db);
        db.TaskAnswers.Add(new() { Id = Guid.NewGuid(), TaskPartId = part.Id, Answer = "key" }); await db.SaveChangesAsync();
        var result = await Service(db).GetTaskItemAsync(CoreTestDatabase.Principal(RoleNames.NAME_ORGANIZATION_REVIEWER), series.Id, task.Id);
        Assert.Equal(task.Id, result.Id); Assert.Equal("key", Assert.Single(Assert.Single(result.TaskPartDtos!).TaskAnswerDtos!).Answer);
    }

    [Fact]
    public async Task GetTaskItem_RejectsTaskFromDifferentSeries()
    {
        await using var db = CoreTestDatabase.Create();
        var (series, task, _) = await SeedAsync(db);
        var other = CoreTestDatabase.Series(series.Edition, name: "Other"); db.Etap1Series.Add(other); await db.SaveChangesAsync();
        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db).GetTaskItemAsync(CoreTestDatabase.Admin(), other.Id, task.Id));
        Assert.Equal(KoalaErrorCodes.TaskNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task GetTaskItems_ReturnsRequestedPageAndSeriesTotal()
    {
        await using var db = CoreTestDatabase.Create(); var (series, _, _) = await SeedAsync(db);
        db.TaskItems.AddRange(CoreTestDatabase.Task(series, name: "Second"), CoreTestDatabase.Task(series, name: "Third")); await db.SaveChangesAsync();
        var (rows, pagination) = await Service(db).GetTaskItemsAsync(CoreTestDatabase.Admin(), series.Id, new PageQueryDto { PageNumber = 1, PageSize = 2 });
        Assert.Single(rows); Assert.Equal(3, pagination.TotalNumber); Assert.All(rows, t => Assert.Equal(series.Id, t.Etap1SeriesId));
        var (empty, _) = await Service(db).GetTaskItemsAsync(CoreTestDatabase.Admin(), series.Id, new PageQueryDto { PageNumber = 8, PageSize = 2 }); Assert.Empty(empty);
    }

    [Theory]
    [InlineData(CompetitionTiers.TIER_1)]
    [InlineData(CompetitionTiers.TIER_2)]
    public async Task ActiveTaskItems_FilterCaptainsByEditionAndSchoolFlagBeforePagination(string tier)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var (series, shared, part) = await SeedAsync(db);
        series.Edition.State = LifecycleStates.STATE_ACTIVE;
        var primary = CoreTestDatabase.Task(series, true, false, "Primary only");
        var secondary = CoreTestDatabase.Task(series, false, true, "Secondary only");
        var unassigned = CoreTestDatabase.Task(series, false, false, "No school flag");
        var foreignEdition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_ACTIVE, name: "Foreign edition");
        db.TaskItems.AddRange(primary, secondary, unassigned, CoreTestDatabase.Task(CoreTestDatabase.Series(foreignEdition)));
        db.TaskAnswers.Add(new() { Id = Guid.NewGuid(), TaskPartId = part.Id, Answer = "secret" });
        foreach (var state in new[] { LifecycleStates.STATE_INACTIVE, LifecycleStates.STATE_CLOSED })
            db.TaskItems.Add(CoreTestDatabase.Task(CoreTestDatabase.Series(series.Edition, state, name: state)));
        db.TaskItems.Add(CoreTestDatabase.Task(CoreTestDatabase.Series(series.Edition, expired: true, name: "Expired")));
        await db.SaveChangesAsync();

        var captainId = Guid.NewGuid();
        var captain = CoreTestDatabase.Principal(RoleNames.NAME_TEAM_CAPTAIN);
        ((ClaimsIdentity)captain.Identity!).AddClaim(new(ClaimTypes.NameIdentifier, captainId.ToString()));
        var account = new Mock<IAccountModule>(MockBehavior.Strict);
        account.Setup(a => a.Internal_GetTeamForCaptainAsync(captainId))
            .ReturnsAsync(new _TeamResponseDto(Guid.NewGuid(), series.EditionId, captainId, null, tier, "Team"));
        var service = new TaskService(db, account.Object);

        var (first, page1) = await service.GetActiveTaskItemsAsync(captain, new(0, 1));
        var (second, page2) = await service.GetActiveTaskItemsAsync(captain, new(1, 1));
        var rows = first.Concat(second).ToArray();
        var eligible = tier == CompetitionTiers.TIER_1 ? primary : secondary;

        Assert.Equal(new[] { shared.Id, eligible.Id }.Order(), rows.Select(row => row.Id).Order());
        Assert.Equal(new ApiPagination(0, 1, 2), page1);
        Assert.Equal(new ApiPagination(1, 1, 2), page2);
        Assert.Null(Assert.Single(Assert.Single(rows, row => row.Id == shared.Id).TaskPartDtos!).TaskAnswerDtos);
    }

    [Fact]
    public async Task ActiveTaskItems_RejectsWhenNoSeriesHasOpenWindow()
    {
        await using var db = CoreTestDatabase.Create();
        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db).GetActiveTaskItemsAsync(CoreTestDatabase.Admin(), new()));
        Assert.Equal(KoalaErrorCodes.Etap1SeriesNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task UpdateTaskItem_UpdatesFlagsNameAndVersionWithoutReplacingParts()
    {
        await using var db = CoreTestDatabase.Create(); var (series, task, part) = await SeedAsync(db);
        var result = await Service(db).UpdateTaskItemAsync(CoreTestDatabase.Admin(), series.Id, task.Id, new("Changed", false, true));
        Assert.Equal("Changed", result.Name); Assert.False(result.IsPrimarySchoolTask); Assert.True(result.IsSecondarySchoolTask);
        Assert.Equal(2, result.Version); Assert.Equal(part.Id, Assert.Single(result.TaskPartDtos!).Id);
    }

    [Fact]
    public async Task DeleteTaskItem_CascadesThroughPartsAnswersAndSubmissions()
    {
        await using var db = CoreTestDatabase.CreateRelational(); var (series, task, part) = await SeedAsync(db);
        db.TaskAnswers.Add(new() { Id = Guid.NewGuid(), TaskPartId = part.Id, Answer = "answer" });
        db.TaskSubmissions.Add(new() { TeamId = Guid.NewGuid(), TaskPartId = part.Id, Submission = "answer", State = TaskSubmissionStates.STATE_UNCHECKED }); await db.SaveChangesAsync();
        await Service(db).DeleteTaskItemAsync(CoreTestDatabase.Admin(), series.Id, task.Id);
        Assert.Empty(db.TaskItems); Assert.Empty(db.TaskParts); Assert.Empty(db.TaskAnswers); Assert.Empty(db.TaskSubmissions);
    }

    [Fact]
    public async Task Parts_CreateEditDeleteAndRejectDuplicateName()
    {
        await using var db = CoreTestDatabase.CreateRelational(); var (_, task, first) = await SeedAsync(db); var service = Service(db);
        var part = await service.CreateTaskPartAsync(CoreTestDatabase.Admin(), task.Id, new("b", "Description", 60, [new("5")]));
        Assert.Equal("5", Assert.Single(part.TaskAnswerDtos!).Answer);
        var duplicate = await Assert.ThrowsAsync<KoalaException>(() => service.CreateTaskPartAsync(CoreTestDatabase.Admin(), task.Id, new("b", "", 60, [])));
        Assert.Equal(KoalaErrorCodes.TaskNotFound, duplicate.ErrorCode);
        var updated = await service.UpdateTaskPartAsync(CoreTestDatabase.Admin(), task.Id, part.Id, new("c", "Changed", 80));
        Assert.Equal("c", updated.Name); Assert.Equal(80, updated.MaxSubmissionLength); Assert.Equal(2, updated.Version);
        await service.DeleteTaskPartAsync(CoreTestDatabase.Admin(), task.Id, part.Id);
        Assert.Equal(first.Id, Assert.Single(db.TaskParts).Id); Assert.Empty(db.TaskAnswers);
    }

    [Fact]
    public async Task Answers_AreScopedToPartAndHonorOptimisticVersion()
    {
        await using var db = CoreTestDatabase.Create(); var (_, task, part) = await SeedAsync(db);
        var second = CoreTestDatabase.Part(task, "b"); db.TaskParts.Add(second); await db.SaveChangesAsync(); var service = Service(db);
        var answer = await service.CreateTaskAnswerAsync(CoreTestDatabase.Admin(), part.Id, new("5"));
        await service.CreateTaskAnswerAsync(CoreTestDatabase.Admin(), second.Id, new("5"));
        var duplicate = await Assert.ThrowsAsync<KoalaException>(() => service.CreateTaskAnswerAsync(CoreTestDatabase.Admin(), part.Id, new("5")));
        Assert.Equal(KoalaErrorCodes.TaskAnswerAlreadyExists, duplicate.ErrorCode);
        var changed = await service.UpdateTaskAnswerAsync(CoreTestDatabase.Admin(), part.Id, answer.Id, new("6", answer.Version));
        Assert.Equal(2, changed.Version); Assert.Equal("6", changed.Answer);
        var stale = await Assert.ThrowsAsync<KoalaException>(() => service.UpdateTaskAnswerAsync(CoreTestDatabase.Admin(), part.Id, answer.Id, new("7", answer.Version)));
        Assert.Equal(KoalaErrorCodes.ResourceVersionConflict, stale.ErrorCode);
        Assert.Equal("6", (await service.GetTaskPartAnswerAsync(CoreTestDatabase.Admin(), part.Id, answer.Id)).Answer);
        await service.DeleteTaskAnswerAsync(CoreTestDatabase.Admin(), part.Id, answer.Id); Assert.Equal(second.Id, Assert.Single(db.TaskAnswers).TaskPartId);
    }

    [Theory]
    [InlineData("item-update")]
    [InlineData("item-delete")]
    [InlineData("part-add")]
    [InlineData("part-update")]
    [InlineData("part-delete")]
    [InlineData("answer-add")]
    public async Task ClosedSeries_RejectsEveryTaskModification(string operation)
    {
        await using var db = CoreTestDatabase.Create(); var (series, task, part) = await SeedAsync(db);
        series.State = LifecycleStates.STATE_CLOSED; await db.SaveChangesAsync(); var service = Service(db);
        await Assert.ThrowsAsync<KoalaException>(async () =>
        {
            switch (operation)
            {
                case "item-update": await service.UpdateTaskItemAsync(CoreTestDatabase.Admin(), series.Id, task.Id, new("Changed", true, true)); break;
                case "item-delete": await service.DeleteTaskItemAsync(CoreTestDatabase.Admin(), series.Id, task.Id); break;
                case "part-add": await service.CreateTaskPartAsync(CoreTestDatabase.Admin(), task.Id, new("b", "", 10, [])); break;
                case "part-update": await service.UpdateTaskPartAsync(CoreTestDatabase.Admin(), task.Id, part.Id, new("b", "", 10)); break;
                case "part-delete": await service.DeleteTaskPartAsync(CoreTestDatabase.Admin(), task.Id, part.Id); break;
                default: await service.CreateTaskAnswerAsync(CoreTestDatabase.Admin(), part.Id, new("answer")); break;
            }
        });
        Assert.Equal("Test task", task.Name); Assert.Single(db.TaskParts); Assert.Empty(db.TaskAnswers);
    }

    private static TaskService Service(CoreDbContext db) => new(db, null!);
    private static async Task<(Etap1Series Series, TaskItem Task, TaskPart Part)> SeedAsync(CoreDbContext db)
    {
        var series = CoreTestDatabase.Series(CoreTestDatabase.Edition(state: LifecycleStates.STATE_ACTIVE));
        var task = CoreTestDatabase.Task(series); var part = CoreTestDatabase.Part(task);
        db.TaskParts.Add(part); await db.SaveChangesAsync(); return (series, task, part);
    }
}
