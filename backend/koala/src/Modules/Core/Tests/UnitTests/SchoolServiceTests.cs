using koala.src.Modules.Core.Dtos;
using koala.src.Modules.Core.Services;
using koala.src.Shared;
using Microsoft.AspNetCore.Http;
using System.Text;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class SchoolServiceTests
{
    [Fact]
    public async Task CreateSchool_RejectsUnauthenticatedCaller()
    {
        await using var db = CoreTestDatabase.Create();
        var error = await Assert.ThrowsAsync<KoalaException>(() => new SchoolService(db).CreateSchoolAsync(null, Request("1")));
        Assert.Equal(KoalaErrorCodes.Unauthenticated, error.ErrorCode);
    }

    [Fact]
    public async Task CreateSchool_RejectsNonAdminCaller()
    {
        await using var db = CoreTestDatabase.Create();
        var user = CoreTestDatabase.Principal(RoleNames.NAME_ORGANIZATION_REVIEWER);
        var error = await Assert.ThrowsAsync<KoalaException>(() => new SchoolService(db).CreateSchoolAsync(user, Request("1")));
        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
    }













    [Fact]
    public async Task UpdateSchool_RejectsUnknownId()
    {
        await using var db = CoreTestDatabase.Create();

        var error = await Assert.ThrowsAsync<KoalaException>(() => new SchoolService(db).UpdateSchoolAsync(
            CoreTestDatabase.Admin(), Guid.NewGuid(), UpdateRequest("1", 1)));

        Assert.Equal(KoalaErrorCodes.SchoolNotFound, error.ErrorCode);
    }



    [Fact]
    public async Task UpdateSchool_ChangesDetailsAndIncrementsVersion()
    {
        await using var db = CoreTestDatabase.Create();
        var service = new SchoolService(db);
        var school = await service.CreateSchoolAsync(CoreTestDatabase.Admin(), Request("1"));

        var result = await service.UpdateSchoolAsync(CoreTestDatabase.Admin(), school.Id, UpdateRequest("1", school.Version));

        Assert.Equal("Updated school", result.NameFull);
        Assert.Equal(2, result.Version);
    }

    [Fact]
    public async Task UpdateSchool_AllowsKeepingItsOwnRspoAndUpdatesTierFromType()
    {
        await using var db = CoreTestDatabase.Create();
        var service = new SchoolService(db);
        var school = await service.CreateSchoolAsync(CoreTestDatabase.Admin(), Request("keep-rspo"));
        var request = new SchoolUpdateRequestDto("Renamed", "R", "State", "City", "Road", "4", "keep-rspo",
            $"  {SchoolTypes.TYPE_4_TIER_2}  ", "new@example.test", school.Version);

        var updated = await service.UpdateSchoolAsync(CoreTestDatabase.Admin(), school.Id, request);

        Assert.Equal("keep-rspo", updated.Rspo);
        Assert.Equal(CompetitionTiers.TIER_2, updated.Tier);
        Assert.Equal($"  {SchoolTypes.TYPE_4_TIER_2}  ", updated.Type);
        Assert.Equal(2, updated.Version);
        Assert.Single(db.Schools);
    }

    [Fact]
    public async Task UpdateSchool_PreservesCreationTimestampAndChangesUpdateTimestamp()
    {
        await using var db = CoreTestDatabase.Create();
        var service = new SchoolService(db);
        var school = await service.CreateSchoolAsync(CoreTestDatabase.Admin(), Request("timestamps"));
        var stored = db.Schools.Single();
        var createdAt = stored.CreatedAt;
        var updatedAt = stored.UpdatedAt;

        var result = await service.UpdateSchoolAsync(CoreTestDatabase.Admin(), school.Id, UpdateRequest("timestamps", school.Version));

        Assert.Equal(createdAt, result.CreatedAt);
        Assert.Equal(createdAt, stored.CreatedAt);
        Assert.True(result.UpdatedAt >= updatedAt);
        Assert.Equal(result.UpdatedAt, stored.UpdatedAt);
    }



    [Fact]
    public async Task DeleteSchool_RejectsUnknownId()
    {
        await using var db = CoreTestDatabase.Create();

        var error = await Assert.ThrowsAsync<KoalaException>(() => new SchoolService(db).DeleteSchoolAsync(
            CoreTestDatabase.Admin(), Guid.NewGuid()));

        Assert.Equal(KoalaErrorCodes.SchoolNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task DeleteSchool_RejectsUnauthenticatedCaller()
    {
        await using var db = CoreTestDatabase.Create();

        var error = await Assert.ThrowsAsync<KoalaException>(() => new SchoolService(db).DeleteSchoolAsync(null, Guid.NewGuid()));

        Assert.Equal(KoalaErrorCodes.Unauthenticated, error.ErrorCode);
    }

    [Fact]
    public async Task DeleteSchool_DeletesOnlyRequestedSchool()
    {
        await using var db = CoreTestDatabase.Create();
        var service = new SchoolService(db);
        var first = await service.CreateSchoolAsync(CoreTestDatabase.Admin(), Request("remove-me"));
        var second = await service.CreateSchoolAsync(CoreTestDatabase.Admin(), Request("keep-me"));

        await service.DeleteSchoolAsync(CoreTestDatabase.Admin(), first.Id);

        var remaining = Assert.Single(db.Schools);
        Assert.Equal(second.Id, remaining.Id);
        Assert.Equal("keep-me", remaining.Rspo);
    }

    [Fact]
    public async Task DeleteSchools_RejectsUnauthenticatedCaller()
    {
        await using var db = CoreTestDatabase.Create();

        var error = await Assert.ThrowsAsync<KoalaException>(() => new SchoolService(db).DeleteSchoolsAsync(null, [Guid.NewGuid()]));

        Assert.Equal(KoalaErrorCodes.Unauthenticated, error.ErrorCode);
    }

    [Fact]
    public async Task DeleteSchools_DeletesExistingSubsetWhenSomeIdsAreUnknown()
    {
        await using var db = CoreTestDatabase.Create();
        var service = new SchoolService(db);
        var first = await service.CreateSchoolAsync(CoreTestDatabase.Admin(), Request("delete-subset"));
        var second = await service.CreateSchoolAsync(CoreTestDatabase.Admin(), Request("leave-subset"));

        await service.DeleteSchoolsAsync(CoreTestDatabase.Admin(), [Guid.NewGuid(), first.Id]);

        Assert.Equal(second.Id, Assert.Single(db.Schools).Id);
    }

    [Fact]
    public async Task DeleteSchools_RejectsEmptyIdListWithoutDeletingRows()
    {
        await using var db = CoreTestDatabase.Create();
        await new SchoolService(db).CreateSchoolAsync(CoreTestDatabase.Admin(), Request("preserve-empty-delete"));

        var error = await Assert.ThrowsAsync<KoalaException>(() => new SchoolService(db).DeleteSchoolsAsync(
            CoreTestDatabase.Admin(), []));

        Assert.Equal(KoalaErrorCodes.SchoolNotFound, error.ErrorCode);
        Assert.Single(db.Schools);
    }

    [Fact]
    public async Task DeleteSchools_RejectsNonAdminCaller()
    {
        await using var db = CoreTestDatabase.Create();

        var error = await Assert.ThrowsAsync<KoalaException>(() => new SchoolService(db).DeleteSchoolsAsync(
            CoreTestDatabase.Principal(RoleNames.NAME_ORGANIZATION_EDITOR), [Guid.NewGuid()]));

        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
    }

    [Fact]
    public async Task GetSchool_ThrowsForUnknownId()
    {
        await using var db = CoreTestDatabase.Create();
        var error = await Assert.ThrowsAsync<KoalaException>(() => new SchoolService(db).GetSchoolAsync(null, Guid.NewGuid()));
        Assert.Equal(KoalaErrorCodes.SchoolNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task GetSchool_ReturnsAllStoredSchoolDetails()
    {
        await using var db = CoreTestDatabase.Create();
        var created = await new SchoolService(db).CreateSchoolAsync(CoreTestDatabase.Admin(), Request("details-rspo"));

        var result = await new SchoolService(db).GetSchoolAsync(null, created.Id);

        Assert.Equal(created.Id, result.Id);
        Assert.Equal(created.NameFull, result.NameFull);
        Assert.Equal(created.NameShort, result.NameShort);
        Assert.Equal(created.State, result.State);
        Assert.Equal(created.City, result.City);
        Assert.Equal(created.Road, result.Road);
        Assert.Equal(created.Building, result.Building);
        Assert.Equal(created.Rspo, result.Rspo);
        Assert.Equal(created.Type, result.Type);
        Assert.Equal(created.Tier, result.Tier);
        Assert.Equal(created.Email, result.Email);
        Assert.Equal(created.Version, result.Version);
    }

    [Fact]
    public async Task GetSchools_ReturnsRequestedPageAndOverallCount()
    {
        await using var db = CoreTestDatabase.Create();
        var service = new SchoolService(db);
        for (var i = 0; i < 5; i++)
        {
            await service.CreateSchoolAsync(CoreTestDatabase.Admin(), Request(i.ToString()));
        }

        var (schools, pagination) = await service.GetSchoolsAsync(null, new PageQueryDto(1, 2));

        Assert.Equal(2, schools.Count);
        Assert.Equal(5, pagination.TotalNumber);
        Assert.Equal(1, pagination.PageNumber);
        Assert.Equal(2, pagination.PageSize);
    }

    [Fact]
    public async Task GetSchools_ReturnsEmptyPageWhenDatabaseIsEmpty()
    {
        await using var db = CoreTestDatabase.Create();

        var (schools, pagination) = await new SchoolService(db).GetSchoolsAsync(null, new PageQueryDto());

        Assert.Empty(schools);
        Assert.Equal(0, pagination.TotalNumber);
    }

    [Fact]
    public async Task GetSchools_ReturnsEmptyPageWhenOffsetIsBeyondAvailableSchools()
    {
        await using var db = CoreTestDatabase.Create();
        var service = new SchoolService(db);
        await service.CreateSchoolAsync(CoreTestDatabase.Admin(), Request("only-school"));

        var (schools, pagination) = await service.GetSchoolsAsync(null, new PageQueryDto(4, 3));

        Assert.Empty(schools);
        Assert.Equal(1, pagination.TotalNumber);
        Assert.Equal(4, pagination.PageNumber);
        Assert.Equal(3, pagination.PageSize);
    }





    [Fact]
    public async Task ImportSchools_RejectsUnauthenticatedCaller()
    {
        await using var db = CoreTestDatabase.Create();
        using var stream = new MemoryStream(Encoding.UTF8.GetBytes(""));
        var file = new FormFile(stream, 0, 0, "File", "schools.csv");

        var error = await Assert.ThrowsAsync<KoalaException>(() => new SchoolService(db).ImportSchoolsAsync(
            null, new SchoolImportRequestDto(file)));

        Assert.Equal(KoalaErrorCodes.Unauthenticated, error.ErrorCode);
    }





    [Fact]
    public async Task DeleteSchools_DeletesMatchingRowsAndRejectsWhenNoneMatch()
    {
        await using var db = CoreTestDatabase.Create();
        var service = new SchoolService(db);
        var first = await service.CreateSchoolAsync(CoreTestDatabase.Admin(), Request("1"));
        var second = await service.CreateSchoolAsync(CoreTestDatabase.Admin(), Request("2"));

        await service.DeleteSchoolsAsync(CoreTestDatabase.Admin(), [first.Id]);

        Assert.Single(db.Schools);
        Assert.Equal(second.Id, Assert.Single(db.Schools).Id);
        var error = await Assert.ThrowsAsync<KoalaException>(() => service.DeleteSchoolsAsync(CoreTestDatabase.Admin(), [Guid.NewGuid()]));
        Assert.Equal(KoalaErrorCodes.SchoolNotFound, error.ErrorCode);
    }

    private static SchoolCreateRequestDto Request(string rspo, string? type = null) => new(
        "Example school", "ES", "State", "City", "Main Street", "1", rspo,
        type ?? SchoolTypes.TYPE_3_TIER_1, "school@example.test");

    private static SchoolUpdateRequestDto UpdateRequest(string rspo, int version) => new(
        "Updated school", "US", "State", "City", "New Street", "2", rspo,
        SchoolTypes.TYPE_3_TIER_2, "updated@example.test", version);
}
