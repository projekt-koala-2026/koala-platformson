using koala.src.Modules.Core.Dtos;
using koala.src.Modules.Core.Services;
using koala.src.Modules.Core.Entities;
using koala.src.Shared;
using koala.src.Shared.Account;
using Moq;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class EditionServiceTests
{
    private static EditionService CreateService(koala.src.Modules.Core.Data.CoreDbContext db) =>
        new(db, null!, string.Empty);

    [Fact]
    public async Task CreateEdition_RejectsAnonymousCaller()
    {
        await using var db = CoreTestDatabase.Create();
        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).CreateEditionAsync(null,
            new EditionCreateDto("New", DateTime.UtcNow, DateTime.UtcNow.AddDays(1))));
        Assert.Equal(KoalaErrorCodes.Unauthenticated, error.ErrorCode);
    }

    [Fact]
    public async Task CreateEdition_RejectsAuthenticatedNonAdmin()
    {
        await using var db = CoreTestDatabase.Create();
        var user = CoreTestDatabase.Principal(RoleNames.NAME_ORGANIZATION_REVIEWER);
        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).CreateEditionAsync(user,
            new EditionCreateDto("New", DateTime.UtcNow, DateTime.UtcNow.AddDays(1))));
        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
    }





    [Fact]
    public async Task CreateEdition_CreatesInactiveEditionWithInitialVersion()
    {
        await using var db = CoreTestDatabase.Create();
        var now = DateTime.UtcNow;

        var result = await CreateService(db).CreateEditionAsync(CoreTestDatabase.Admin(),
            new EditionCreateDto("New edition", now.AddDays(1), now.AddDays(2)));

        Assert.Equal("New edition", result.Name);
        Assert.Equal(LifecycleStates.STATE_INACTIVE, result.State);
        Assert.Equal(1, result.Version);
        Assert.Single(db.Editions);
    }





    [Fact]
    public async Task UpdateEdition_RejectsUnknownId()
    {
        await using var db = CoreTestDatabase.Create();
        var open = DateTime.UtcNow.AddDays(1);

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).UpdateEditionAsync(CoreTestDatabase.Admin(), Guid.NewGuid(),
            new EditionUpdateDto("Renamed", open, open.AddDays(1), 1)));

        Assert.Equal(KoalaErrorCodes.EditionNotFound, error.ErrorCode);
    }



    [Fact]
    public async Task UpdateEdition_RequiresOrganizationAdmin()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        db.Editions.Add(edition);
        await db.SaveChangesAsync();
        var open = DateTime.UtcNow.AddDays(1);

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).UpdateEditionAsync(
            CoreTestDatabase.Principal(RoleNames.NAME_ORGANIZATION_REVIEWER), edition.Id,
            new EditionUpdateDto("Renamed", open, open.AddDays(1), edition.Version)));

        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
    }



    [Fact]
    public async Task UpdateEdition_UpdatesEditionAndIncrementsVersion()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        db.Editions.Add(edition);
        await db.SaveChangesAsync();

        var result = await CreateService(db).UpdateEditionAsync(CoreTestDatabase.Admin(), edition.Id,
            new EditionUpdateDto("Renamed", DateTime.UtcNow.AddDays(3), DateTime.UtcNow.AddDays(4), edition.Version));

        Assert.Equal("Renamed", result.Name);
        Assert.Equal(2, result.Version);
        Assert.Equal("Renamed", edition.Name);
    }

    [Fact]
    public async Task UpdateEdition_AllowsKeepingItsExistingName()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition(name: "Keep this name");
        db.Editions.Add(edition);
        await db.SaveChangesAsync();
        var open = DateTime.UtcNow.AddDays(3);

        var result = await CreateService(db).UpdateEditionAsync(CoreTestDatabase.Admin(), edition.Id,
            new EditionUpdateDto(edition.Name, open, open.AddDays(1), edition.Version));

        Assert.Equal("Keep this name", result.Name);
        Assert.Equal(2, result.Version);
        Assert.Equal(open, result.TeamRegisterOpen);
    }

    [Fact]
    public async Task ActivateEdition_RejectsWhenAnotherEditionIsActive()
    {
        await using var db = CoreTestDatabase.Create();
        var active = CoreTestDatabase.Edition(state: LifecycleStates.STATE_ACTIVE);
        var inactive = CoreTestDatabase.Edition();
        db.Editions.AddRange(active, inactive);
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).EditionActivateAsync(CoreTestDatabase.Admin(), inactive.Id));

        Assert.Equal(KoalaErrorCodes.ActiveEditionAlreadyExists, error.ErrorCode);
        Assert.Equal(LifecycleStates.STATE_INACTIVE, inactive.State);
    }

    [Fact]
    public async Task ActivateEdition_ChangesInactiveEditionToActive()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        db.Editions.Add(edition);
        await db.SaveChangesAsync();

        var result = await CreateService(db).EditionActivateAsync(CoreTestDatabase.Admin(), edition.Id);

        Assert.Equal(LifecycleStates.STATE_ACTIVE, result.State);
        Assert.Equal(LifecycleStates.STATE_ACTIVE, edition.State);
    }

    [Fact]
    public async Task ActivateEdition_RejectsClosedEdition()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_CLOSED);
        db.Editions.Add(edition);
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).EditionActivateAsync(CoreTestDatabase.Admin(), edition.Id));

        Assert.Equal(KoalaErrorCodes.EditionNotFound, error.ErrorCode);
        Assert.Equal(LifecycleStates.STATE_CLOSED, edition.State);
    }

    [Fact]
    public async Task CloseEdition_RejectsEditionThatIsNotActive()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_INACTIVE);
        db.Editions.Add(edition);
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).EditionCloseAsync(CoreTestDatabase.Admin(), edition.Id));

        Assert.Equal(KoalaErrorCodes.EditionNotFound, error.ErrorCode);
        Assert.Equal(LifecycleStates.STATE_INACTIVE, edition.State);
    }

    [Fact]
    public async Task CloseEdition_RemovesTaskDataDeletesImageAndNotifiesAccountModule()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_ACTIVE);
        var subedition = NewSubedition(edition, "Round one");
        var imageId = Guid.NewGuid();
        var task = new TaskItem
        {
            Id = Guid.NewGuid(), SubEditionId = subedition.Id, SubEdition = subedition, Name = "Image task",
            Tier = CompetitionTiers.TIER_1, ContentJson = "{}", ImageId = imageId, ImageType = ".png",
            CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
        };
        subedition.TaskItems.Add(task);
        db.TaskAnswers.Add(new TaskAnswer
        {
            Id = Guid.NewGuid(), TaskItemId = task.Id, TaskItem = task, Answer = "expected",
            CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
        });
        db.TaskSubmissions.Add(new TaskSubmission
        {
            TaskId = task.Id, TaskItem = task, TeamId = Guid.NewGuid(), Submission = "answer", State = "SUBMITTED",
            CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
        });
        await db.SaveChangesAsync();

        var account = new Mock<IAccountModule>();
        account.Setup(module => module.Internal_DeleteUserAndTeamDataAfterEditionCloses(edition.Id)).Returns(Task.CompletedTask);
        var files = new Mock<ITaskItemFileOperations>();
        var imagePath = Path.Combine("private-files", $"{imageId}.png");
        files.Setup(operations => operations.Exists(imagePath)).Returns(true);

        var result = await new EditionService(db, account.Object, "private-files", files.Object)
            .EditionCloseAsync(CoreTestDatabase.Admin(), edition.Id);

        Assert.Equal(LifecycleStates.STATE_CLOSED, result.State);
        Assert.Empty(db.TaskItems);
        Assert.Empty(db.TaskAnswers);
        Assert.Empty(db.TaskSubmissions);
        files.Verify(operations => operations.Delete(imagePath), Times.Once);
        account.Verify(module => module.Internal_DeleteUserAndTeamDataAfterEditionCloses(edition.Id), Times.Once);
    }

    [Fact]
    public async Task GetEditions_FiltersStatesAndReturnsTotalCount()
    {
        await using var db = CoreTestDatabase.Create();
        db.Editions.AddRange(
            CoreTestDatabase.Edition(state: LifecycleStates.STATE_ACTIVE),
            CoreTestDatabase.Edition(state: LifecycleStates.STATE_INACTIVE),
            CoreTestDatabase.Edition(state: LifecycleStates.STATE_CLOSED));
        await db.SaveChangesAsync();

        var (editions, pagination) = await CreateService(db).GetEditionsAsync(null, new PageQueryDto(0, 10),
            new EditionQueryDto { States = [LifecycleStates.STATE_CLOSED] });

        Assert.Single(editions);
        Assert.Equal(LifecycleStates.STATE_CLOSED, editions[0].State);
        Assert.Equal(1, pagination.TotalNumber);
    }

    [Fact]
    public async Task GetEditions_EmptyStateFilterIncludesAllEditions()
    {
        await using var db = CoreTestDatabase.Create();
        db.Editions.AddRange(CoreTestDatabase.Edition(state: LifecycleStates.STATE_ACTIVE), CoreTestDatabase.Edition(state: LifecycleStates.STATE_CLOSED));
        await db.SaveChangesAsync();

        var (editions, pagination) = await CreateService(db).GetEditionsAsync(null, new PageQueryDto(0, 10), new EditionQueryDto { States = [] });

        Assert.Equal(2, editions.Count);
        Assert.Equal(2, pagination.TotalNumber);
    }



    [Fact]
    public async Task GetActiveEdition_ReturnsTheActiveEdition()
    {
        await using var db = CoreTestDatabase.Create();
        var active = CoreTestDatabase.Edition(state: LifecycleStates.STATE_ACTIVE);
        db.Editions.AddRange(active, CoreTestDatabase.Edition());
        await db.SaveChangesAsync();

        var result = await CreateService(db).GetActiveEditionAsync(null);

        Assert.Equal(active.Id, result.Id);
        Assert.Equal(LifecycleStates.STATE_ACTIVE, result.State);
    }

    [Fact]
    public async Task GetActiveEdition_ThrowsWhenThereIsNoActiveEdition()
    {
        await using var db = CoreTestDatabase.Create();
        db.Editions.Add(CoreTestDatabase.Edition());
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).GetActiveEditionAsync(null));

        Assert.Equal(KoalaErrorCodes.EditionNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task CreateSubEdition_CreatesInactiveSubeditionForEdition()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        db.Editions.Add(edition);
        await db.SaveChangesAsync();
        var open = DateTime.UtcNow.AddDays(1);

        var result = await CreateService(db).CreateSubEditionAsync(CoreTestDatabase.Admin(), edition.Id,
            new SubEditionCreateDto("Round one", open, open.AddDays(2)));

        Assert.Equal(edition.Id, result.EditionId);
        Assert.Equal("Round one", result.Name);
        Assert.Equal(LifecycleStates.STATE_INACTIVE, result.State);
        Assert.Equal(1, result.Version);
    }



    [Fact]
    public async Task CreateSubEdition_RejectsUnknownEdition()
    {
        await using var db = CoreTestDatabase.Create();
        var open = DateTime.UtcNow.AddDays(1);

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).CreateSubEditionAsync(CoreTestDatabase.Admin(), Guid.NewGuid(),
            new SubEditionCreateDto("Round one", open, open.AddDays(1))));

        Assert.Equal(KoalaErrorCodes.EditionNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task CreateSubEdition_RejectsClosedEdition()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_CLOSED);
        db.Editions.Add(edition);
        await db.SaveChangesAsync();
        var open = DateTime.UtcNow.AddDays(1);

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).CreateSubEditionAsync(CoreTestDatabase.Admin(), edition.Id,
            new SubEditionCreateDto("Round one", open, open.AddDays(1))));

        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
    }



    [Fact]
    public async Task CreateSubEdition_AllowsSameNameInDifferentEdition()
    {
        await using var db = CoreTestDatabase.Create();
        var targetEdition = CoreTestDatabase.Edition(name: "Target");
        var otherEdition = CoreTestDatabase.Edition(name: "Other");
        db.SubEditions.Add(NewSubedition(otherEdition, "Round one"));
        await db.SaveChangesAsync();
        var open = DateTime.UtcNow.AddDays(1);

        var result = await CreateService(db).CreateSubEditionAsync(CoreTestDatabase.Admin(), targetEdition.Id,
            new SubEditionCreateDto("Round one", open, open.AddDays(1)));

        Assert.Equal(targetEdition.Id, result.EditionId);
        Assert.Equal("Round one", result.Name);
        Assert.Equal(2, db.SubEditions.Count());
    }



    [Fact]
    public async Task UpdateSubEdition_UpdatesNameAndIncrementsVersion()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(edition, "Round one");
        db.SubEditions.Add(subedition);
        await db.SaveChangesAsync();
        var open = DateTime.UtcNow.AddDays(1);

        var result = await CreateService(db).UpdateSubEditionAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id,
            new SubEditionUpdateDto("Renamed", open, open.AddDays(2), subedition.Version));

        Assert.Equal("Renamed", result.Name);
        Assert.Equal(2, result.Version);
    }





    [Fact]
    public async Task UpdateSubEdition_RejectsClosedParentEdition()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_CLOSED);
        var subedition = NewSubedition(edition, "Round one");
        db.SubEditions.Add(subedition);
        await db.SaveChangesAsync();
        var open = DateTime.UtcNow.AddDays(1);

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).UpdateSubEditionAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id,
            new SubEditionUpdateDto("Renamed", open, open.AddDays(1), subedition.Version)));

        Assert.Equal(KoalaErrorCodes.EditionNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task DeleteSubEdition_RejectsWrongEditionId()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(edition, "Round one");
        db.SubEditions.Add(subedition);
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).DeleteSubEditionAsync(
            CoreTestDatabase.Admin(), Guid.NewGuid(), subedition.Id));

        Assert.Equal(KoalaErrorCodes.SubEditionNotFound, error.ErrorCode);
        Assert.Single(db.SubEditions);
    }

    [Fact]
    public async Task ActivateSubEdition_ChangesInactiveSubeditionToActive()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(edition, "Round one");
        db.SubEditions.Add(subedition);
        await db.SaveChangesAsync();

        var result = await CreateService(db).ActivateSubEditionAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id);

        Assert.Equal(LifecycleStates.STATE_ACTIVE, result.State);
        Assert.Equal(LifecycleStates.STATE_ACTIVE, subedition.State);
    }

    [Fact]
    public async Task ActivateSubEdition_RejectsClosedSubedition()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(edition, "Closed round");
        subedition.State = LifecycleStates.STATE_CLOSED;
        db.SubEditions.Add(subedition);
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).ActivateSubEditionAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id));

        Assert.Equal(KoalaErrorCodes.SubEditionNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task CloseSubEdition_RejectsBeforeAnswerDeadline()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(edition, "Round one");
        subedition.State = LifecycleStates.STATE_ACTIVE;
        db.SubEditions.Add(subedition);
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).CloseSubEditionAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id));

        Assert.Equal(KoalaErrorCodes.Conflict, error.ErrorCode);
        Assert.Equal(LifecycleStates.STATE_ACTIVE, subedition.State);
    }

    [Fact]
    public async Task CloseSubEdition_RejectsInactiveSubedition()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(edition, "Inactive round");
        subedition.AnswerClose = DateTime.UtcNow.AddDays(-1);
        db.SubEditions.Add(subedition);
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).CloseSubEditionAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id));

        Assert.Equal(KoalaErrorCodes.SubEditionNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task CloseSubEdition_ClosesAfterDeadlineAndIncrementsVersion()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(edition, "Round one");
        subedition.State = LifecycleStates.STATE_ACTIVE;
        subedition.AnswerClose = DateTime.UtcNow.AddDays(-1);
        db.SubEditions.Add(subedition);
        await db.SaveChangesAsync();

        var result = await CreateService(db).CloseSubEditionAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id);

        Assert.Equal(LifecycleStates.STATE_CLOSED, result.State);
        Assert.Equal(2, result.Version);
    }

    [Fact]
    public async Task CloseSubEdition_RejectsSubmissionWithoutFinalReviews()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(edition, "Round one");
        subedition.State = LifecycleStates.STATE_ACTIVE;
        subedition.AnswerClose = DateTime.UtcNow.AddDays(-1);
        var task = new TaskItem
        {
            Id = Guid.NewGuid(), SubEditionId = subedition.Id, SubEdition = subedition, Name = "Task",
            Tier = CompetitionTiers.TIER_1, ContentJson = "{}", CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
        };
        subedition.TaskItems.Add(task);
        db.TaskSubmissions.Add(new TaskSubmission
        {
            TaskId = task.Id, TaskItem = task, TeamId = Guid.NewGuid(), Submission = "answer", State = "SUBMITTED",
            CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
        });
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).CloseSubEditionAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id));

        Assert.Equal(KoalaErrorCodes.Conflict, error.ErrorCode);
        Assert.Equal(LifecycleStates.STATE_ACTIVE, subedition.State);
    }

    [Fact]
    public async Task GetSubEdition_ThrowsWhenEditionDoesNotMatch()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(edition, "Round one");
        db.SubEditions.Add(subedition);
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).GetSubEditionAsync(null, Guid.NewGuid(), subedition.Id));

        Assert.Equal(KoalaErrorCodes.SubEditionNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task GetSubEdition_ReturnsSubeditionDetails()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(edition, "Round details", version: 3);
        db.SubEditions.Add(subedition);
        await db.SaveChangesAsync();

        var result = await CreateService(db).GetSubEditionAsync(null, edition.Id, subedition.Id);

        Assert.Equal(subedition.Id, result.Id);
        Assert.Equal(edition.Id, result.EditionId);
        Assert.Equal(subedition.Name, result.Name);
        Assert.Equal(subedition.AnswerOpen, result.AnswerOpen);
        Assert.Equal(subedition.AnswerClose, result.AnswerClose);
        Assert.Equal(subedition.State, result.State);
        Assert.Equal(subedition.Version, result.Version);
    }

    [Fact]
    public async Task GetSubEditions_FiltersByEditionAndReturnsCount()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        var otherEdition = CoreTestDatabase.Edition();
        db.SubEditions.AddRange(NewSubedition(edition, "Round one"), NewSubedition(edition, "Round two"), NewSubedition(otherEdition, "Other round"));
        await db.SaveChangesAsync();

        var (results, pagination) = await CreateService(db).GetSubEditionsAsync(null, edition.Id, new PageQueryDto(0, 1));

        Assert.Single(results);
        Assert.Equal(2, pagination.TotalNumber);
        Assert.All(results, result => Assert.Equal(edition.Id, result.EditionId));
    }

    [Fact]
    public async Task GetSubEditions_ReturnsEmptyPageWhenOffsetIsPastEnd()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        db.SubEditions.Add(NewSubedition(edition, "Only round"));
        await db.SaveChangesAsync();

        var (results, pagination) = await CreateService(db).GetSubEditionsAsync(null, edition.Id, new PageQueryDto(3, 2));

        Assert.Empty(results);
        Assert.Equal(1, pagination.TotalNumber);
        Assert.Equal(3, pagination.PageNumber);
        Assert.Equal(2, pagination.PageSize);
    }

    [Fact]
    public async Task GetSubEditions_ReturnsNoResultsForUnknownEdition()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        db.SubEditions.Add(NewSubedition(edition, "Orphaned context"));
        await db.SaveChangesAsync();

        var (results, pagination) = await CreateService(db).GetSubEditionsAsync(null, Guid.NewGuid(), new PageQueryDto(0, 10));

        Assert.Empty(results);
        Assert.Equal(0, pagination.TotalNumber);
    }

    [Fact]
    public async Task ActivateSubEdition_RejectsSubeditionFromAnotherEdition()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        var otherEdition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(otherEdition, "Other round");
        db.SubEditions.Add(subedition);
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).ActivateSubEditionAsync(
            CoreTestDatabase.Admin(), edition.Id, subedition.Id));

        Assert.Equal(KoalaErrorCodes.SubEditionNotFound, error.ErrorCode);
        Assert.Equal(LifecycleStates.STATE_INACTIVE, subedition.State);
    }

    [Fact]
    public async Task UpdateSubEdition_AllowsKeepingItsCurrentName()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(edition, "Keep this round name");
        db.SubEditions.Add(subedition);
        await db.SaveChangesAsync();
        var open = DateTime.UtcNow.AddDays(4);

        var result = await CreateService(db).UpdateSubEditionAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id,
            new SubEditionUpdateDto(subedition.Name, open, open.AddDays(1), subedition.Version));

        Assert.Equal("Keep this round name", result.Name);
        Assert.Equal(2, result.Version);
        Assert.Equal(open, subedition.AnswerOpen);
    }

    [Fact]
    public async Task UpdateSubEdition_RejectsSubeditionFromAnotherEdition()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        var otherEdition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(otherEdition, "Other round");
        db.SubEditions.Add(subedition);
        await db.SaveChangesAsync();
        var open = DateTime.UtcNow.AddDays(1);

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).UpdateSubEditionAsync(
            CoreTestDatabase.Admin(), edition.Id, subedition.Id,
            new SubEditionUpdateDto("Changed", open, open.AddDays(1), subedition.Version)));

        Assert.Equal(KoalaErrorCodes.SubEditionNotFound, error.ErrorCode);
        Assert.Equal("Other round", subedition.Name);
    }

    [Fact]
    public async Task DeleteSubEdition_DeletesInactiveSubedition()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(edition, "Round one");
        db.SubEditions.Add(subedition);
        await db.SaveChangesAsync();

        await CreateService(db).DeleteSubEditionAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id);

        Assert.Empty(db.SubEditions);
    }

    [Fact]
    public async Task DeleteSubEdition_CascadesToChildTasksAndAnswers()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(edition, "Round with task");
        var task = new TaskItem
        {
            Id = Guid.NewGuid(), SubEditionId = subedition.Id, SubEdition = subedition, Name = "Child task",
            Tier = CompetitionTiers.TIER_1, ContentJson = "{}", CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
        };
        subedition.TaskItems.Add(task);
        db.TaskAnswers.Add(new TaskAnswer
        {
            Id = Guid.NewGuid(), TaskItemId = task.Id, TaskItem = task, Answer = "answer",
            CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
        });
        await db.SaveChangesAsync();

        await CreateService(db).DeleteSubEditionAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id);

        Assert.Empty(db.SubEditions);
        Assert.Empty(db.TaskItems);
        Assert.Empty(db.TaskAnswers);
    }

    [Fact]
    public async Task DeleteSubEdition_RejectsActiveSubedition()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(edition, "Round one");
        subedition.State = LifecycleStates.STATE_ACTIVE;
        db.SubEditions.Add(subedition);
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).DeleteSubEditionAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id));

        Assert.Equal(KoalaErrorCodes.SubEditionNotFound, error.ErrorCode);
        Assert.Single(db.SubEditions);
    }

    private static SubEdition NewSubedition(Edition edition, string name, int version = 1)
    {
        var open = DateTime.UtcNow.AddDays(1);
        return new SubEdition
        {
            Id = Guid.NewGuid(), EditionId = edition.Id, Edition = edition, Name = name,
            State = LifecycleStates.STATE_INACTIVE, AnswerOpen = open, AnswerClose = open.AddDays(2),
            CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = version
        };
    }
}

