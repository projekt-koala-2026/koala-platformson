using koala.src.Modules.Core.Dtos;
using koala.src.Modules.Core.Services;
using koala.src.Modules.Core.Entities;
using koala.src.Shared;
using koala.src.Shared.Account;
using Microsoft.EntityFrameworkCore;
using Moq;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class EditionServiceTests
{

    [Fact]
    public async Task CreateEdition_RejectsAnonymousCaller()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).CreateEditionAsync(null,
            new EditionCreateDto("New", DateTime.UtcNow, DateTime.UtcNow.AddDays(1))));
        Assert.Equal(KoalaErrorCodes.Unauthenticated, error.ErrorCode);
    }

    [Fact]
    public async Task CreateEdition_RejectsAuthenticatedNonAdmin()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var user = CoreTestDatabase.Principal(RoleNames.NAME_ORGANIZATION_REVIEWER);
        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).CreateEditionAsync(user,
            new EditionCreateDto("New", DateTime.UtcNow, DateTime.UtcNow.AddDays(1))));
        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
    }





    [Fact]
    public async Task CreateEdition_CreatesInactiveEditionWithInitialVersion()
    {
        await using var db = CoreTestDatabase.CreateRelational();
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
        await using var db = CoreTestDatabase.CreateRelational();
        var open = DateTime.UtcNow.AddDays(1);

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).UpdateEditionAsync(CoreTestDatabase.Admin(), Guid.NewGuid(),
            new EditionUpdateDto("Renamed", open, open.AddDays(1), 1)));

        Assert.Equal(KoalaErrorCodes.EditionNotFound, error.ErrorCode);
    }



    [Fact]
    public async Task UpdateEdition_RequiresOrganizationAdmin()
    {
        await using var db = CoreTestDatabase.CreateRelational();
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
        await using var db = CoreTestDatabase.CreateRelational();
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
        await using var db = CoreTestDatabase.CreateRelational();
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
        await using var db = CoreTestDatabase.CreateRelational();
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
        await using var db = CoreTestDatabase.CreateRelational();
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
        await using var db = CoreTestDatabase.CreateRelational();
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
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_INACTIVE);
        db.Editions.Add(edition);
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).EditionCloseAsync(CoreTestDatabase.Admin(), edition.Id));

        Assert.Equal(KoalaErrorCodes.EditionNotFound, error.ErrorCode);
        Assert.Equal(LifecycleStates.STATE_INACTIVE, edition.State);
    }

    [Fact]
    public async Task CloseEdition_ClearsRankingTeamIdsBeforeRemovingAccountsAndPreservesSchoolData()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_ACTIVE);
        var subedition = NewSubedition(edition, "Round one");
        var task = CoreTestDatabase.Task(subedition);
        var part = CoreTestDatabase.Part(task);
        task.TaskParts.Add(part);
        subedition.TaskItems.Add(task);
        db.TaskAnswers.Add(new TaskPartAnswer
        {
            Id = Guid.NewGuid(), TaskPartId = part.Id, TaskPart = part, Answer = "expected",
            CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
        });
        db.TaskSubmissions.Add(new TaskPartSubmission
        {
            TaskPartId = part.Id, TaskPart = part, TeamId = Guid.NewGuid(), Submission = "answer", State = "SUBMITTED",
            CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
        });
        var secondSeries = NewSubedition(edition, "Round two");
        var otherEdition = CoreTestDatabase.Edition();
        db.Etap1Series.Add(secondSeries);
        db.Editions.Add(otherEdition);
        var editionRankings = new[]
        {
            edition.Tier1RankingTotal, edition.Tier2RankingTotal, subedition.Tier1Ranking,
            subedition.Tier2Ranking, secondSeries.Tier1Ranking, secondSeries.Tier2Ranking
        };
        var sourceTeamId = Guid.NewGuid();
        foreach (var ranking in editionRankings.Append(otherEdition.Tier1RankingTotal))
        {
            db.RankingDatas.Add(new RankingData
            {
                Id = Guid.NewGuid(), Ranking = ranking, SourceTeamId = sourceTeamId, TeamName = "Team",
                SchoolName = "Example School", SchoolCity = "City", PointsAchived = 1, PointsMax = 2,
                CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
            });
        }
        await db.SaveChangesAsync();

        var account = new Mock<IAccountModule>();
        account.Setup(module => module.Internal_DeleteUserAndTeamDataAfterEditionCloses(edition.Id)).Returns(async () =>
        {
            var rankingIds = editionRankings.Select(ranking => ranking.RankingId).ToArray();
            var rows = await db.RankingDatas.AsNoTracking().Where(row => rankingIds.Contains(row.RankingId)).ToListAsync();
            Assert.Equal(editionRankings.Length, rows.Count);
            Assert.All(rows, row =>
            {
                Assert.Null(row.SourceTeamId);
                Assert.Equal("Example School", row.SchoolName);
                Assert.Equal("City", row.SchoolCity);
                Assert.Equal(1, row.PointsAchived);
            });
        });
        var files = new Mock<ITaskItemFileOperations>();

        var result = await new EditionService(db, account.Object, "private-files", files.Object)
            .EditionCloseAsync(CoreTestDatabase.Admin(), edition.Id);

        Assert.Equal(LifecycleStates.STATE_CLOSED, result.State);
        Assert.Empty(db.TaskItems);
        Assert.Empty(db.TaskAnswers);
        Assert.Empty(db.TaskSubmissions);
        Assert.Empty(db.TaskParts);
        var otherRow = await db.RankingDatas.SingleAsync(row => row.RankingId == otherEdition.Tier1RankingTotalId);
        Assert.Equal(sourceTeamId, otherRow.SourceTeamId);
        account.Verify(module => module.Internal_DeleteUserAndTeamDataAfterEditionCloses(edition.Id), Times.Once);
    }

    [Fact]
    public async Task GetEditions_FiltersStatesAndReturnsTotalCount()
    {
        await using var db = CoreTestDatabase.CreateRelational();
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
        await using var db = CoreTestDatabase.CreateRelational();
        db.Editions.AddRange(CoreTestDatabase.Edition(state: LifecycleStates.STATE_ACTIVE), CoreTestDatabase.Edition(state: LifecycleStates.STATE_CLOSED));
        await db.SaveChangesAsync();

        var (editions, pagination) = await CreateService(db).GetEditionsAsync(null, new PageQueryDto(0, 10), new EditionQueryDto { States = [] });

        Assert.Equal(2, editions.Count);
        Assert.Equal(2, pagination.TotalNumber);
    }



    [Fact]
    public async Task GetActiveEdition_ReturnsTheActiveEdition()
    {
        await using var db = CoreTestDatabase.CreateRelational();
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
        await using var db = CoreTestDatabase.CreateRelational();
        db.Editions.Add(CoreTestDatabase.Edition());
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).GetActiveEditionAsync(null));

        Assert.Equal(KoalaErrorCodes.EditionNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task CreateEtap1Series_CreatesInactiveSubeditionForEdition()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        db.Editions.Add(edition);
        await db.SaveChangesAsync();
        var open = DateTime.UtcNow.AddDays(1);

        var result = await CreateService(db).CreateEtap1SeriesAsync(CoreTestDatabase.Admin(), edition.Id,
            new Etap1SeriesCreateDto("Round one", open, open.AddDays(2)));

        Assert.Equal(edition.Id, result.EditionId);
        Assert.Equal("Round one", result.Name);
        Assert.Equal(LifecycleStates.STATE_INACTIVE, result.State);
        Assert.Equal(1, result.Version);
    }



    [Fact]
    public async Task CreateEtap1Series_RejectsUnknownEdition()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var open = DateTime.UtcNow.AddDays(1);

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).CreateEtap1SeriesAsync(CoreTestDatabase.Admin(), Guid.NewGuid(),
            new Etap1SeriesCreateDto("Round one", open, open.AddDays(1))));

        Assert.Equal(KoalaErrorCodes.EditionNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task CreateEtap1Series_RejectsClosedEdition()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_CLOSED);
        db.Editions.Add(edition);
        await db.SaveChangesAsync();
        var open = DateTime.UtcNow.AddDays(1);

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).CreateEtap1SeriesAsync(CoreTestDatabase.Admin(), edition.Id,
            new Etap1SeriesCreateDto("Round one", open, open.AddDays(1))));

        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
    }



    [Fact]
    public async Task CreateEtap1Series_AllowsSameNameInDifferentEdition()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var targetEdition = CoreTestDatabase.Edition(name: "Target");
        var otherEdition = CoreTestDatabase.Edition(name: "Other");
        db.Editions.Add(targetEdition);
        db.Etap1Series.Add(NewSubedition(otherEdition, "Round one"));
        await db.SaveChangesAsync();
        var open = DateTime.UtcNow.AddDays(1);

        var result = await CreateService(db).CreateEtap1SeriesAsync(CoreTestDatabase.Admin(), targetEdition.Id,
            new Etap1SeriesCreateDto("Round one", open, open.AddDays(1)));

        Assert.Equal(targetEdition.Id, result.EditionId);
        Assert.Equal("Round one", result.Name);
        Assert.Equal(2, db.Etap1Series.Count());
    }



    [Fact]
    public async Task UpdateEtap1Series_UpdatesNameAndIncrementsVersion()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(edition, "Round one");
        db.Etap1Series.Add(subedition);
        await db.SaveChangesAsync();
        var open = DateTime.UtcNow.AddDays(1);

        var result = await CreateService(db).UpdateEtap1SeriesAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id,
            new Etap1SeriesUpdateDto("Renamed", open, open.AddDays(2), subedition.Version));

        Assert.Equal("Renamed", result.Name);
        Assert.Equal(2, result.Version);
    }





    [Fact]
    public async Task UpdateEtap1Series_RejectsClosedParentEdition()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_CLOSED);
        var subedition = NewSubedition(edition, "Round one");
        db.Etap1Series.Add(subedition);
        await db.SaveChangesAsync();
        var open = DateTime.UtcNow.AddDays(1);

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).UpdateEtap1SeriesAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id,
            new Etap1SeriesUpdateDto("Renamed", open, open.AddDays(1), subedition.Version)));

        Assert.Equal(KoalaErrorCodes.EditionNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task DeleteEtap1Series_RejectsWrongEditionId()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(edition, "Round one");
        db.Etap1Series.Add(subedition);
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).DeleteEtap1SeriesAsync(
            CoreTestDatabase.Admin(), Guid.NewGuid(), subedition.Id));

        Assert.Equal(KoalaErrorCodes.Etap1SeriesNotFound, error.ErrorCode);
        Assert.Single(db.Etap1Series);
    }

    [Fact]
    public async Task ActivateEtap1Series_ChangesInactiveSubeditionToActive()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(edition, "Round one");
        db.Etap1Series.Add(subedition);
        await db.SaveChangesAsync();

        var result = await CreateService(db).ActivateEtap1SeriesAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id);

        Assert.Equal(LifecycleStates.STATE_ACTIVE, result.State);
        Assert.Equal(LifecycleStates.STATE_ACTIVE, subedition.State);
    }

    [Fact]
    public async Task ActivateEtap1Series_RejectsClosedSubedition()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(edition, "Closed round");
        subedition.State = LifecycleStates.STATE_CLOSED;
        db.Etap1Series.Add(subedition);
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).ActivateEtap1SeriesAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id));

        Assert.Equal(KoalaErrorCodes.Etap1SeriesNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task CloseEtap1Series_RejectsBeforeAnswerDeadline()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(edition, "Round one");
        subedition.State = LifecycleStates.STATE_ACTIVE;
        db.Etap1Series.Add(subedition);
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).CloseEtap1SeriesAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id));

        Assert.Equal(KoalaErrorCodes.Conflict, error.ErrorCode);
        Assert.Equal(LifecycleStates.STATE_ACTIVE, subedition.State);
    }

    [Fact]
    public async Task CloseEtap1Series_RejectsInactiveSubedition()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(edition, "Inactive round");
        subedition.AnswerClose = DateTime.UtcNow.AddDays(-1);
        db.Etap1Series.Add(subedition);
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).CloseEtap1SeriesAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id));

        Assert.Equal(KoalaErrorCodes.Etap1SeriesNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task CloseEtap1Series_ClosesAfterDeadlineAndIncrementsVersion()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(edition, "Round one");
        subedition.State = LifecycleStates.STATE_ACTIVE;
        subedition.AnswerClose = DateTime.UtcNow.AddDays(-1);
        db.Etap1Series.Add(subedition);
        await db.SaveChangesAsync();

        var result = await CreateService(db).CloseEtap1SeriesAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id);

        Assert.Equal(LifecycleStates.STATE_CLOSED, result.State);
        Assert.Equal(2, result.Version);
    }

    [Fact]
    public async Task CloseEtap1Series_RejectsSubmissionWithoutFinalReviews()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(edition, "Round one");
        subedition.State = LifecycleStates.STATE_ACTIVE;
        subedition.AnswerClose = DateTime.UtcNow.AddDays(-1);
        var task = CoreTestDatabase.Task(subedition);
        var part = CoreTestDatabase.Part(task);
        task.TaskParts.Add(part);
        subedition.TaskItems.Add(task);
        db.TaskSubmissions.Add(new TaskPartSubmission
        {
            TaskPartId = part.Id, TaskPart = part, TeamId = Guid.NewGuid(), Submission = "answer", State = "SUBMITTED",
            CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
        });
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).CloseEtap1SeriesAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id));

        Assert.Equal(KoalaErrorCodes.Conflict, error.ErrorCode);
        Assert.Equal(LifecycleStates.STATE_ACTIVE, subedition.State);
    }

    [Fact]
    public async Task GetEtap1Series_ThrowsWhenEditionDoesNotMatch()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(edition, "Round one");
        db.Etap1Series.Add(subedition);
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).GetEtap1SeriesAsync(null, Guid.NewGuid(), subedition.Id));

        Assert.Equal(KoalaErrorCodes.Etap1SeriesNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task GetEtap1Series_ReturnsSubeditionDetails()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(edition, "Round details", version: 3);
        db.Etap1Series.Add(subedition);
        await db.SaveChangesAsync();

        var result = await CreateService(db).GetEtap1SeriesAsync(null, edition.Id, subedition.Id);

        Assert.Equal(subedition.Id, result.Id);
        Assert.Equal(edition.Id, result.EditionId);
        Assert.Equal(subedition.Name, result.Name);
        Assert.Equal(subedition.AnswerOpen, result.AnswerOpen);
        Assert.Equal(subedition.AnswerClose, result.AnswerClose);
        Assert.Equal(subedition.State, result.State);
        Assert.Equal(subedition.Version, result.Version);
    }

    [Fact]
    public async Task GetEtap1Series_FiltersByEditionAndReturnsCount()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var otherEdition = CoreTestDatabase.Edition();
        db.Etap1Series.AddRange(NewSubedition(edition, "Round one"), NewSubedition(edition, "Round two"), NewSubedition(otherEdition, "Other round"));
        await db.SaveChangesAsync();

        var (results, pagination) = await CreateService(db).GetEtap1SeriesAsync(null, edition.Id, new PageQueryDto(0, 1));

        Assert.Single(results);
        Assert.Equal(2, pagination.TotalNumber);
        Assert.All(results, result => Assert.Equal(edition.Id, result.EditionId));
    }

    [Fact]
    public async Task GetEtap1Series_ReturnsEmptyPageWhenOffsetIsPastEnd()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        db.Etap1Series.Add(NewSubedition(edition, "Only round"));
        await db.SaveChangesAsync();

        var (results, pagination) = await CreateService(db).GetEtap1SeriesAsync(null, edition.Id, new PageQueryDto(3, 2));

        Assert.Empty(results);
        Assert.Equal(1, pagination.TotalNumber);
        Assert.Equal(3, pagination.PageNumber);
        Assert.Equal(2, pagination.PageSize);
    }

    [Fact]
    public async Task GetEtap1Series_ReturnsNoResultsForUnknownEdition()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        db.Etap1Series.Add(NewSubedition(edition, "Orphaned context"));
        await db.SaveChangesAsync();

        var (results, pagination) = await CreateService(db).GetEtap1SeriesAsync(null, Guid.NewGuid(), new PageQueryDto(0, 10));

        Assert.Empty(results);
        Assert.Equal(0, pagination.TotalNumber);
    }

    [Fact]
    public async Task ActivateEtap1Series_RejectsSubeditionFromAnotherEdition()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var otherEdition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(otherEdition, "Other round");
        db.Etap1Series.Add(subedition);
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).ActivateEtap1SeriesAsync(
            CoreTestDatabase.Admin(), edition.Id, subedition.Id));

        Assert.Equal(KoalaErrorCodes.Etap1SeriesNotFound, error.ErrorCode);
        Assert.Equal(LifecycleStates.STATE_INACTIVE, subedition.State);
    }

    [Fact]
    public async Task UpdateEtap1Series_AllowsKeepingItsCurrentName()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(edition, "Keep this round name");
        db.Etap1Series.Add(subedition);
        await db.SaveChangesAsync();
        var open = DateTime.UtcNow.AddDays(4);

        var result = await CreateService(db).UpdateEtap1SeriesAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id,
            new Etap1SeriesUpdateDto(subedition.Name, open, open.AddDays(1), subedition.Version));

        Assert.Equal("Keep this round name", result.Name);
        Assert.Equal(2, result.Version);
        Assert.Equal(open, subedition.AnswerOpen);
    }

    [Fact]
    public async Task UpdateEtap1Series_RejectsSubeditionFromAnotherEdition()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var otherEdition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(otherEdition, "Other round");
        db.Etap1Series.Add(subedition);
        db.Editions.Add(edition);
        await db.SaveChangesAsync();
        var open = DateTime.UtcNow.AddDays(1);

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).UpdateEtap1SeriesAsync(
            CoreTestDatabase.Admin(), edition.Id, subedition.Id,
            new Etap1SeriesUpdateDto("Changed", open, open.AddDays(1), subedition.Version)));

        Assert.Equal(KoalaErrorCodes.Etap1SeriesNotFound, error.ErrorCode);
        Assert.Equal("Other round", subedition.Name);
    }

    [Fact]
    public async Task DeleteEtap1Series_DeletesInactiveSubedition()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(edition, "Round one");
        db.Etap1Series.Add(subedition);
        await db.SaveChangesAsync();

        await CreateService(db).DeleteEtap1SeriesAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id);

        Assert.Empty(db.Etap1Series);
    }

    [Fact]
    public async Task DeleteEtap1Series_CascadesToChildTasksAndAnswers()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(edition, "Round with task");
        var task = CoreTestDatabase.Task(subedition);
        var part = CoreTestDatabase.Part(task);
        task.TaskParts.Add(part);
        subedition.TaskItems.Add(task);
        db.TaskAnswers.Add(new TaskPartAnswer
        {
            Id = Guid.NewGuid(), TaskPartId = part.Id, TaskPart = part, Answer = "answer",
            CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
        });
        await db.SaveChangesAsync();

        await CreateService(db).DeleteEtap1SeriesAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id);

        Assert.Empty(db.Etap1Series);
        Assert.Empty(db.TaskItems);
        Assert.Empty(db.TaskAnswers);
    }

    [Fact]
    public async Task DeleteEtap1Series_RejectsActiveSubedition()
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(edition, "Round one");
        subedition.State = LifecycleStates.STATE_ACTIVE;
        db.Etap1Series.Add(subedition);
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).DeleteEtap1SeriesAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id));

        Assert.Equal(KoalaErrorCodes.Etap1SeriesNotFound, error.ErrorCode);
        Assert.Single(db.Etap1Series);
    }

}
