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
    public async Task CreateTaskItem_CreatesTaskWithInitialVersion()
    {
        await using var db = CoreTestDatabase.Create();
        var (edition, subedition) = await AddSubeditionAsync(db);

        var result = await Service(db).CreateTaskItemAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id,
            new TaskItemCreateDto("Question one", CompetitionTiers.TIER_1, "{\"body\":\"question\"}"));

        Assert.Equal(subedition.Id, result.SubEditionId);
        Assert.Equal("Question one", result.Name);
        Assert.Equal(CompetitionTiers.TIER_1, result.Tier);
        Assert.False(result.HasImage);
        Assert.Equal(1, result.Version);
        Assert.Single(db.TaskItems);
    }



    [Fact]
    public async Task CreateTaskItem_RejectsClosedSubedition()
    {
        await using var db = CoreTestDatabase.Create();
        var (edition, subedition) = await AddSubeditionAsync(db);
        subedition.State = LifecycleStates.STATE_CLOSED;
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db).CreateTaskItemAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id,
            new TaskItemCreateDto("Question one", CompetitionTiers.TIER_1, "{}")));

        Assert.Equal(KoalaErrorCodes.Conflict, error.ErrorCode);
    }

    [Fact]
    public async Task CreateTaskItem_RejectsClosedParentEdition()
    {
        await using var db = CoreTestDatabase.Create();
        var (edition, subedition) = await AddSubeditionAsync(db);
        edition.State = LifecycleStates.STATE_CLOSED;
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db).CreateTaskItemAsync(CoreTestDatabase.Admin(), edition.Id,
            subedition.Id, new TaskItemCreateDto("Question", CompetitionTiers.TIER_1, "{}")));

        Assert.Equal(KoalaErrorCodes.Conflict, error.ErrorCode);
        Assert.Empty(db.TaskItems);
    }

    [Fact]
    public async Task CreateTaskItem_RequiresOrganizationAdmin()
    {
        await using var db = CoreTestDatabase.Create();
        var (edition, subedition) = await AddSubeditionAsync(db);
        var reviewer = CoreTestDatabase.Principal(RoleNames.NAME_ORGANIZATION_REVIEWER);

        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db).CreateTaskItemAsync(reviewer, edition.Id, subedition.Id,
            new TaskItemCreateDto("Question one", CompetitionTiers.TIER_1, "{}")));

        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
    }

    [Fact]
    public async Task CreateTaskItem_RejectsUnauthenticatedCaller()
    {
        await using var db = CoreTestDatabase.Create();
        var (edition, subedition) = await AddSubeditionAsync(db);

        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db).CreateTaskItemAsync(null,
            edition.Id, subedition.Id, new TaskItemCreateDto("Question", CompetitionTiers.TIER_1, "{}")));

        Assert.Equal(KoalaErrorCodes.Unauthenticated, error.ErrorCode);
        Assert.Empty(db.TaskItems);
    }

    [Fact]
    public async Task CreateTaskItem_RejectsSubeditionBelongingToAnotherEdition()
    {
        await using var db = CoreTestDatabase.Create();
        var (_, subedition) = await AddSubeditionAsync(db);

        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db).CreateTaskItemAsync(CoreTestDatabase.Admin(),
            Guid.NewGuid(), subedition.Id, new TaskItemCreateDto("Question", CompetitionTiers.TIER_1, "{}")));

        Assert.Equal(KoalaErrorCodes.SubEditionNotFound, error.ErrorCode);
        Assert.Empty(db.TaskItems);
    }

    [Fact]
    public async Task CreateTaskItem_AllowsSameNameInDifferentSubedition()
    {
        await using var db = CoreTestDatabase.Create();
        var (edition, firstSubedition) = await AddSubeditionAsync(db);
        var secondSubedition = new SubEdition
        {
            Id = Guid.NewGuid(), EditionId = edition.Id, Edition = edition, Name = "Round two",
            State = LifecycleStates.STATE_INACTIVE, AnswerOpen = DateTime.UtcNow.AddDays(1),
            AnswerClose = DateTime.UtcNow.AddDays(2), CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
        };
        db.SubEditions.Add(secondSubedition);
        await db.SaveChangesAsync();
        var service = Service(db);
        var request = new TaskItemCreateDto("Repeated question", CompetitionTiers.TIER_1, "{}");

        var first = await service.CreateTaskItemAsync(CoreTestDatabase.Admin(), edition.Id, firstSubedition.Id, request);
        var second = await service.CreateTaskItemAsync(CoreTestDatabase.Admin(), edition.Id, secondSubedition.Id, request);

        Assert.NotEqual(first.Id, second.Id);
        Assert.Equal(firstSubedition.Id, first.SubEditionId);
        Assert.Equal(secondSubedition.Id, second.SubEditionId);
        Assert.Equal(2, db.TaskItems.Count());
    }

    [Fact]
    public async Task GetTaskItem_AllowsReviewerToReadTask()
    {
        await using var db = CoreTestDatabase.Create();
        var (edition, subedition) = await AddSubeditionAsync(db);
        var task = await Service(db).CreateTaskItemAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id,
            new TaskItemCreateDto("Question one", CompetitionTiers.TIER_1, "{}"));

        var result = await Service(db).GetTaskItemAsync(CoreTestDatabase.Principal(RoleNames.NAME_ORGANIZATION_REVIEWER),
            edition.Id, subedition.Id, task.Id);

        Assert.Equal(task.Id, result.Id);
        Assert.Equal("Question one", result.Name);
        Assert.False(result.HasImage);
    }

    [Fact]
    public async Task GetTaskItem_RejectsUnknownTask()
    {
        await using var db = CoreTestDatabase.Create();
        var (edition, subedition) = await AddSubeditionAsync(db);

        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db).GetTaskItemAsync(
            CoreTestDatabase.Admin(), edition.Id, subedition.Id, Guid.NewGuid()));

        Assert.Equal(KoalaErrorCodes.TaskNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task GetTaskItem_RejectsTaskRequestedThroughWrongEdition()
    {
        await using var db = CoreTestDatabase.Create();
        var (edition, subedition) = await AddSubeditionAsync(db);
        var task = await Service(db).CreateTaskItemAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id,
            new TaskItemCreateDto("Question", CompetitionTiers.TIER_1, "{}"));

        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db).GetTaskItemAsync(
            CoreTestDatabase.Admin(), Guid.NewGuid(), subedition.Id, task.Id));

        Assert.Equal(KoalaErrorCodes.TaskNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task GetTaskItem_RejectsCallerWithoutAdminOrReviewerRole()
    {
        await using var db = CoreTestDatabase.Create();
        var (edition, subedition) = await AddSubeditionAsync(db);
        var task = await Service(db).CreateTaskItemAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id,
            new TaskItemCreateDto("Question", CompetitionTiers.TIER_1, "{}"));

        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db).GetTaskItemAsync(
            CoreTestDatabase.Principal(RoleNames.NAME_ORGANIZATION_EDITOR), edition.Id, subedition.Id, task.Id));

        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
    }

    [Fact]
    public async Task GetTaskItem_ReportsImageOnlyWhenBothMetadataFieldsArePresent()
    {
        await using var db = CoreTestDatabase.Create();
        var (edition, subedition) = await AddSubeditionAsync(db);
        var service = Service(db);
        var task = await service.CreateTaskItemAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id,
            new TaskItemCreateDto("Image question", CompetitionTiers.TIER_1, "{}"));
        var entity = db.TaskItems.Single();
        entity.ImageId = Guid.NewGuid();
        entity.ImageType = null;
        await db.SaveChangesAsync();

        var result = await service.GetTaskItemAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id, task.Id);

        Assert.False(result.HasImage);
    }

    [Fact]
    public async Task GetTaskItem_ReportsImageWhenBothMetadataFieldsArePresent()
    {
        await using var db = CoreTestDatabase.Create();
        var (edition, subedition) = await AddSubeditionAsync(db);
        var task = await Service(db).CreateTaskItemAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id,
            new TaskItemCreateDto("Image question", CompetitionTiers.TIER_1, "{}"));
        var entity = db.TaskItems.Single();
        entity.ImageId = Guid.NewGuid();
        entity.ImageType = ".png";
        await db.SaveChangesAsync();

        var result = await Service(db).GetTaskItemAsync(CoreTestDatabase.Principal(RoleNames.NAME_ORGANIZATION_REVIEWER),
            edition.Id, subedition.Id, task.Id);

        Assert.True(result.HasImage);
    }

    [Fact]
    public async Task GetTaskItems_ReturnsPageAndTotalCount()
    {
        await using var db = CoreTestDatabase.Create();
        var (edition, subedition) = await AddSubeditionAsync(db);
        var service = Service(db);
        for (var i = 0; i < 4; i++)
        {
            await service.CreateTaskItemAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id,
                new TaskItemCreateDto($"Question {i}", CompetitionTiers.TIER_1, "{}"));
        }

        var (tasks, pagination) = await service.GetTaskItemsAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id, new PageQueryDto(1, 2));

        Assert.Equal(2, tasks.Count);
        Assert.Equal(4, pagination.TotalNumber);
        Assert.Equal(1, pagination.PageNumber);
    }

    [Fact]
    public async Task GetTaskItems_ReturnsEmptyForDifferentEdition()
    {
        await using var db = CoreTestDatabase.Create();
        var (edition, subedition) = await AddSubeditionAsync(db);
        await Service(db).CreateTaskItemAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id,
            new TaskItemCreateDto("Question", CompetitionTiers.TIER_1, "{}"));

        var (tasks, pagination) = await Service(db).GetTaskItemsAsync(CoreTestDatabase.Admin(), Guid.NewGuid(), subedition.Id, new PageQueryDto());

        Assert.Empty(tasks);
        Assert.Equal(0, pagination.TotalNumber);
    }

    [Fact]
    public async Task GetTaskItems_ReturnsEmptyPageWhenOffsetIsPastEnd()
    {
        await using var db = CoreTestDatabase.Create();
        var (edition, subedition) = await AddSubeditionAsync(db);
        await Service(db).CreateTaskItemAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id,
            new TaskItemCreateDto("Only question", CompetitionTiers.TIER_1, "{}"));

        var (tasks, pagination) = await Service(db).GetTaskItemsAsync(CoreTestDatabase.Admin(), edition.Id,
            subedition.Id, new PageQueryDto(5, 2));

        Assert.Empty(tasks);
        Assert.Equal(1, pagination.TotalNumber);
        Assert.Equal(5, pagination.PageNumber);
        Assert.Equal(2, pagination.PageSize);
    }

    [Fact]
    public async Task GetTaskItems_ReturnsNoRowsForUnknownSubedition()
    {
        await using var db = CoreTestDatabase.Create();
        var (edition, subedition) = await AddSubeditionAsync(db);
        await Service(db).CreateTaskItemAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id,
            new TaskItemCreateDto("Question", CompetitionTiers.TIER_1, "{}"));

        var (tasks, pagination) = await Service(db).GetTaskItemsAsync(CoreTestDatabase.Admin(), edition.Id,
            Guid.NewGuid(), new PageQueryDto());

        Assert.Empty(tasks);
        Assert.Equal(0, pagination.TotalNumber);
    }

    [Fact]
    public async Task GetTaskItems_RejectsCallerWithoutAdminOrReviewerRole()
    {
        await using var db = CoreTestDatabase.Create();
        var (edition, subedition) = await AddSubeditionAsync(db);

        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db).GetTaskItemsAsync(
            CoreTestDatabase.Principal(RoleNames.NAME_ORGANIZATION_EDITOR), edition.Id, subedition.Id, new PageQueryDto()));

        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
    }

    [Fact]
    public async Task GetTaskItems_AllowsReviewerAndReturnsTaskContentAndTier()
    {
        await using var db = CoreTestDatabase.Create();
        var (edition, subedition) = await AddSubeditionAsync(db);
        await Service(db).CreateTaskItemAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id,
            new TaskItemCreateDto("Visible question", CompetitionTiers.TIER_2, "{\"prompt\":\"visible\"}"));

        var (tasks, pagination) = await Service(db).GetTaskItemsAsync(
            CoreTestDatabase.Principal(RoleNames.NAME_ORGANIZATION_REVIEWER), edition.Id, subedition.Id, new PageQueryDto());

        var result = Assert.Single(tasks);
        Assert.Equal("Visible question", result.Name);
        Assert.Equal(CompetitionTiers.TIER_2, result.Tier);
        Assert.Equal("{\"prompt\":\"visible\"}", result.ContentJson);
        Assert.Equal(1, pagination.TotalNumber);
    }









    [Fact]
    public async Task UpdateTaskItem_RejectsUnauthenticatedCaller()
    {
        await using var db = CoreTestDatabase.Create();

        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db).UpdateTaskItemAsync(null,
            Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), new TaskItemUpdateDto("Changed", CompetitionTiers.TIER_1, "{}", 1)));

        Assert.Equal(KoalaErrorCodes.Unauthenticated, error.ErrorCode);
    }

    [Fact]
    public async Task UpdateTaskItem_RejectsNonAdminCaller()
    {
        await using var db = CoreTestDatabase.Create();

        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db).UpdateTaskItemAsync(
            CoreTestDatabase.Principal(RoleNames.NAME_ORGANIZATION_REVIEWER), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(),
            new TaskItemUpdateDto("Changed", CompetitionTiers.TIER_1, "{}", 1)));

        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
    }

    [Fact]
    public async Task UpdateTaskItem_RejectsUnknownTaskBeforeExecutingUpdate()
    {
        await using var db = CoreTestDatabase.Create();
        var (edition, subedition) = await AddSubeditionAsync(db);

        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db).UpdateTaskItemAsync(CoreTestDatabase.Admin(),
            edition.Id, subedition.Id, Guid.NewGuid(), new TaskItemUpdateDto("Changed", CompetitionTiers.TIER_1, "{}", 1)));

        Assert.Equal(KoalaErrorCodes.TaskNotFound, error.ErrorCode);
        Assert.Empty(db.TaskItems);
    }

    [Fact]
    public async Task DeleteTaskItem_RejectsUnauthenticatedCaller()
    {
        await using var db = CoreTestDatabase.Create();

        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db).DeleteTaskItemAsync(null,
            Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid()));

        Assert.Equal(KoalaErrorCodes.Unauthenticated, error.ErrorCode);
    }

    [Fact]
    public async Task DeleteTaskItem_RejectsNonAdminCaller()
    {
        await using var db = CoreTestDatabase.Create();

        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db).DeleteTaskItemAsync(
            CoreTestDatabase.Principal(RoleNames.NAME_ORGANIZATION_REVIEWER), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid()));

        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
    }

    [Fact]
    public async Task DeleteTaskItem_RejectsUnknownTaskBeforeExecutingDelete()
    {
        await using var db = CoreTestDatabase.Create();
        var (edition, subedition) = await AddSubeditionAsync(db);

        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db).DeleteTaskItemAsync(CoreTestDatabase.Admin(),
            edition.Id, subedition.Id, Guid.NewGuid()));

        Assert.Equal(KoalaErrorCodes.TaskNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task GetTasksActive_RestrictsTierOneTeamsToTierOneTasks()
    {
        await using var db = CoreTestDatabase.Create();
        var captainId = Guid.NewGuid();
        var teamId = Guid.NewGuid();
        var (edition, subedition) = await AddSubeditionAsync(db);
        subedition.State = LifecycleStates.STATE_ACTIVE;
        subedition.AnswerOpen = DateTime.UtcNow.AddDays(-1);
        subedition.AnswerClose = DateTime.UtcNow.AddDays(1);
        edition.State = LifecycleStates.STATE_ACTIVE;
        var tier1Task = await Service(db).CreateTaskItemAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id,
            new TaskItemCreateDto("Tier one question", CompetitionTiers.TIER_1, "{}"));
        await Service(db).CreateTaskItemAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id,
            new TaskItemCreateDto("Tier two question", CompetitionTiers.TIER_2, "{}"));
        var account = new Mock<IAccountModule>();
        account.Setup(module => module.Internal_GetTeamInfo(teamId)).ReturnsAsync(
            new _TeamResponseDto(teamId, edition.Id, captainId, null, CompetitionTiers.TIER_1, "Tier one team"));
        await db.SaveChangesAsync();

        var (tasks, pagination) = await new EditionService(db, account.Object, string.Empty).GetTasksActiveAsync(
            Captain(captainId), edition.Id, subedition.Id, teamId, new PageQueryDto());

        Assert.Single(tasks);
        Assert.Equal(tier1Task.Id, tasks[0].Id);
        Assert.Equal(1, pagination.TotalNumber);
    }

    [Fact]
    public async Task GetTasksActive_RejectsTeamWithDifferentCaptainIdentity()
    {
        await using var db = CoreTestDatabase.Create();
        var teamId = Guid.NewGuid();
        var account = new Mock<IAccountModule>();
        account.Setup(module => module.Internal_GetTeamInfo(teamId)).ReturnsAsync(
            new _TeamResponseDto(teamId, Guid.NewGuid(), Guid.NewGuid(), null, CompetitionTiers.TIER_1, "Team"));

        var error = await Assert.ThrowsAsync<KoalaException>(() => new EditionService(db, account.Object, string.Empty).GetTasksActiveAsync(
            Captain(Guid.NewGuid()), Guid.NewGuid(), Guid.NewGuid(), teamId, new PageQueryDto()));

        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
    }

    [Fact]
    public async Task GetTasksActive_AllowsTierTwoTeamToSeeBothTaskTiers()
    {
        await using var db = CoreTestDatabase.Create();
        var captainId = Guid.NewGuid();
        var teamId = Guid.NewGuid();
        var (edition, subedition) = await AddSubeditionAsync(db);
        edition.State = LifecycleStates.STATE_ACTIVE;
        subedition.State = LifecycleStates.STATE_ACTIVE;
        subedition.AnswerOpen = DateTime.UtcNow.AddHours(-1);
        subedition.AnswerClose = DateTime.UtcNow.AddHours(1);
        await Service(db).CreateTaskItemAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id,
            new TaskItemCreateDto("Tier one", CompetitionTiers.TIER_1, "{}"));
        await Service(db).CreateTaskItemAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id,
            new TaskItemCreateDto("Tier two", CompetitionTiers.TIER_2, "{}"));
        await db.SaveChangesAsync();
        var account = new Mock<IAccountModule>();
        account.Setup(module => module.Internal_GetTeamInfo(teamId)).ReturnsAsync(
            new _TeamResponseDto(teamId, edition.Id, captainId, null, CompetitionTiers.TIER_2, "Tier two team"));

        var (tasks, pagination) = await new EditionService(db, account.Object, string.Empty).GetTasksActiveAsync(
            Captain(captainId), edition.Id, subedition.Id, teamId, new PageQueryDto(0, 10));

        Assert.Equal(2, tasks.Count);
        Assert.Equal(2, pagination.TotalNumber);
        Assert.Contains(tasks, task => task.Tier == CompetitionTiers.TIER_1);
        Assert.Contains(tasks, task => task.Tier == CompetitionTiers.TIER_2);
    }

    [Fact]
    public async Task GetTasksActive_RejectsTeamFromAnotherEdition()
    {
        await using var db = CoreTestDatabase.Create();
        var captainId = Guid.NewGuid();
        var teamId = Guid.NewGuid();
        var (edition, _) = await AddSubeditionAsync(db);
        var account = new Mock<IAccountModule>();
        account.Setup(module => module.Internal_GetTeamInfo(teamId)).ReturnsAsync(
            new _TeamResponseDto(teamId, Guid.NewGuid(), captainId, null, CompetitionTiers.TIER_1, "Other edition team"));

        var error = await Assert.ThrowsAsync<KoalaException>(() => new EditionService(db, account.Object, string.Empty).GetTasksActiveAsync(
            Captain(captainId), edition.Id, Guid.NewGuid(), teamId, new PageQueryDto()));

        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
    }

    [Fact]
    public async Task GetTasksActive_RejectsOutsideAnswerWindow()
    {
        await using var db = CoreTestDatabase.Create();
        var captainId = Guid.NewGuid();
        var teamId = Guid.NewGuid();
        var (edition, subedition) = await AddSubeditionAsync(db);
        edition.State = LifecycleStates.STATE_ACTIVE;
        subedition.State = LifecycleStates.STATE_ACTIVE;
        subedition.AnswerOpen = DateTime.UtcNow.AddHours(2);
        subedition.AnswerClose = DateTime.UtcNow.AddHours(3);
        await db.SaveChangesAsync();
        var account = new Mock<IAccountModule>();
        account.Setup(module => module.Internal_GetTeamInfo(teamId)).ReturnsAsync(
            new _TeamResponseDto(teamId, edition.Id, captainId, null, CompetitionTiers.TIER_1, "Team"));

        var error = await Assert.ThrowsAsync<KoalaException>(() => new EditionService(db, account.Object, string.Empty).GetTasksActiveAsync(
            Captain(captainId), edition.Id, subedition.Id, teamId, new PageQueryDto()));

        Assert.Equal(KoalaErrorCodes.SubEditionNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task GetTasksActive_RejectsNonCaptainWithoutCallingAccountModule()
    {
        await using var db = CoreTestDatabase.Create();
        var account = new Mock<IAccountModule>(MockBehavior.Strict);

        var error = await Assert.ThrowsAsync<KoalaException>(() => new EditionService(db, account.Object, string.Empty).GetTasksActiveAsync(
            CoreTestDatabase.Principal(RoleNames.NAME_ORGANIZATION_REVIEWER), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), new PageQueryDto()));

        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
        account.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task GetTasksActive_RejectsUnauthenticatedCallerWithoutCallingAccountModule()
    {
        await using var db = CoreTestDatabase.Create();
        var account = new Mock<IAccountModule>(MockBehavior.Strict);

        var error = await Assert.ThrowsAsync<KoalaException>(() => new EditionService(db, account.Object, string.Empty).GetTasksActiveAsync(
            null, Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), new PageQueryDto()));

        Assert.Equal(KoalaErrorCodes.Unauthenticated, error.ErrorCode);
        account.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task GetTasksActive_RejectsMissingTeamInformation()
    {
        await using var db = CoreTestDatabase.Create();
        var captainId = Guid.NewGuid();
        var teamId = Guid.NewGuid();
        var account = new Mock<IAccountModule>();
        account.Setup(module => module.Internal_GetTeamInfo(teamId)).ReturnsAsync((_TeamResponseDto?)null);

        var error = await Assert.ThrowsAsync<KoalaException>(() => new EditionService(db, account.Object, string.Empty).GetTasksActiveAsync(
            Captain(captainId), Guid.NewGuid(), Guid.NewGuid(), teamId, new PageQueryDto()));

        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
        account.Verify(module => module.Internal_GetTeamInfo(teamId), Times.Once);
    }

    [Fact]
    public async Task GetTasksActive_ReturnsNoTasksWhenEditionIsNotActive()
    {
        await using var db = CoreTestDatabase.Create();
        var captainId = Guid.NewGuid();
        var teamId = Guid.NewGuid();
        var (edition, subedition) = await AddSubeditionAsync(db);
        subedition.State = LifecycleStates.STATE_ACTIVE;
        subedition.AnswerOpen = DateTime.UtcNow.AddHours(-1);
        subedition.AnswerClose = DateTime.UtcNow.AddHours(1);
        var task = await Service(db).CreateTaskItemAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id,
            new TaskItemCreateDto("Not publicly active", CompetitionTiers.TIER_1, "{}"));
        var account = new Mock<IAccountModule>();
        account.Setup(module => module.Internal_GetTeamInfo(teamId)).ReturnsAsync(
            new _TeamResponseDto(teamId, edition.Id, captainId, null, CompetitionTiers.TIER_1, "Team"));

        var (tasks, pagination) = await new EditionService(db, account.Object, string.Empty).GetTasksActiveAsync(
            Captain(captainId), edition.Id, subedition.Id, teamId, new PageQueryDto());

        Assert.Empty(tasks);
        Assert.Equal(0, pagination.TotalNumber);
        Assert.NotEqual(Guid.Empty, task.Id);
    }

    [Fact]
    public async Task GetTasksActive_ReturnsRequestedPageAndTotalCount()
    {
        await using var db = CoreTestDatabase.Create();
        var captainId = Guid.NewGuid();
        var teamId = Guid.NewGuid();
        var (edition, subedition) = await AddSubeditionAsync(db);
        edition.State = LifecycleStates.STATE_ACTIVE;
        subedition.State = LifecycleStates.STATE_ACTIVE;
        subedition.AnswerOpen = DateTime.UtcNow.AddHours(-1);
        subedition.AnswerClose = DateTime.UtcNow.AddHours(1);
        var service = Service(db);
        for (var index = 0; index < 3; index++)
        {
            await service.CreateTaskItemAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id,
                new TaskItemCreateDto($"Question {index}", CompetitionTiers.TIER_1, "{}"));
        }
        await db.SaveChangesAsync();
        var account = new Mock<IAccountModule>();
        account.Setup(module => module.Internal_GetTeamInfo(teamId)).ReturnsAsync(
            new _TeamResponseDto(teamId, edition.Id, captainId, null, CompetitionTiers.TIER_1, "Team"));

        var (tasks, pagination) = await new EditionService(db, account.Object, string.Empty).GetTasksActiveAsync(
            Captain(captainId), edition.Id, subedition.Id, teamId, new PageQueryDto(1, 2));

        Assert.Single(tasks);
        Assert.Equal(3, pagination.TotalNumber);
        Assert.Equal(1, pagination.PageNumber);
        Assert.Equal(2, pagination.PageSize);
    }

    private static ClaimsPrincipal Captain(Guid userId) => new(new ClaimsIdentity(
    [
        new Claim(ClaimTypes.Role, RoleNames.NAME_TEAM_CAPTAIN),
        new Claim(ClaimTypes.NameIdentifier, userId.ToString())
    ], "CoreTest"));

    private static EditionService Service(koala.src.Modules.Core.Data.CoreDbContext db) => new(db, null!, string.Empty);

    private static async Task<(Edition Edition, SubEdition Subedition)> AddSubeditionAsync(koala.src.Modules.Core.Data.CoreDbContext db)
    {
        var edition = CoreTestDatabase.Edition();
        var opensAt = DateTime.UtcNow.AddDays(1);
        var subedition = new SubEdition
        {
            Id = Guid.NewGuid(), EditionId = edition.Id, Edition = edition, Name = "Round one",
            State = LifecycleStates.STATE_INACTIVE, AnswerOpen = opensAt, AnswerClose = opensAt.AddDays(2),
            CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
        };
        db.SubEditions.Add(subedition);
        await db.SaveChangesAsync();
        return (edition, subedition);
    }
}
