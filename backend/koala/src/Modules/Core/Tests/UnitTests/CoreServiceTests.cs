using koala.src.Modules.Core.Dtos;
using koala.src.Modules.Core;
using koala.src.Modules.Core.Entities;
using koala.src.Modules.Core.Services;
using koala.src.Shared;
using koala.src.Shared.Core;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public class CoreServiceTests
{
    [Fact]
    public async Task InternalGetTheActiveEdition_ReturnsActiveEdition()
    {
        await using var db = CoreTestDatabase.Create();
        var active = CoreTestDatabase.Edition(state: LifecycleStates.STATE_ACTIVE);
        db.Editions.AddRange(active, CoreTestDatabase.Edition());
        await db.SaveChangesAsync();

        var result = await new CoreService(db).Internal_GetTheActiveEditionAsync();

        Assert.NotNull(result);
        Assert.Equal(active.Id, result.Id);
        Assert.Equal(active.Name, result.Name);
        Assert.Equal(active.State, result.State);
        Assert.Equal(active.TeamRegisterOpen, result.TeamRegisterOpen);
        Assert.Equal(active.TeamRegisterClose, result.TeamRegisterClose);
        Assert.Equal(active.CreatedAt, result.CreatedAt);
        Assert.Equal(active.UpdatedAt, result.UpdatedAt);
        Assert.Equal(active.Version, result.Version);
    }

    [Fact]
    public async Task InternalGetTheActiveEdition_ReturnsNullWhenThereIsNoActiveEdition()
    {
        await using var db = CoreTestDatabase.Create();
        db.Editions.Add(CoreTestDatabase.Edition());
        await db.SaveChangesAsync();

        Assert.Null(await new CoreService(db).Internal_GetTheActiveEditionAsync());
    }

    [Theory]
    [InlineData(LifecycleStates.STATE_INACTIVE)]
    [InlineData(LifecycleStates.STATE_CLOSED)]
    public async Task InternalGetTheActiveEdition_IgnoresNonActiveEditions(string state)
    {
        await using var db = CoreTestDatabase.Create();
        db.Editions.Add(CoreTestDatabase.Edition(state: state));
        await db.SaveChangesAsync();

        Assert.Null(await new CoreService(db).Internal_GetTheActiveEditionAsync());
    }

    [Fact]
    public async Task InternalGetTheActiveEdition_SelectsActiveEditionAmongOtherStates()
    {
        await using var db = CoreTestDatabase.Create();
        var inactive = CoreTestDatabase.Edition(state: LifecycleStates.STATE_INACTIVE);
        var closed = CoreTestDatabase.Edition(state: LifecycleStates.STATE_CLOSED);
        var active = CoreTestDatabase.Edition(state: LifecycleStates.STATE_ACTIVE);
        db.Editions.AddRange(inactive, closed, active);
        await db.SaveChangesAsync();

        var result = await new CoreService(db).Internal_GetTheActiveEditionAsync();

        Assert.NotNull(result);
        Assert.Equal(active.Id, result.Id);
        Assert.Equal(LifecycleStates.STATE_ACTIVE, result.State);
    }

    [Fact]
    public async Task InternalGetEdition_ReturnsNullForUnknownId()
    {
        await using var db = CoreTestDatabase.Create();

        Assert.Null(await new CoreService(db).Internal_GetEditionAsync(Guid.NewGuid()));
    }

    [Fact]
    public async Task InternalGetEdition_ReturnsEditionDetails()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_CLOSED, version: 4);
        db.Editions.Add(edition);
        await db.SaveChangesAsync();

        var result = await new CoreService(db).Internal_GetEditionAsync(edition.Id);

        Assert.NotNull(result);
        Assert.Equal(edition.Id, result.Id);
        Assert.Equal(edition.Name, result.Name);
        Assert.Equal(edition.State, result.State);
        Assert.Equal(edition.TeamRegisterOpen, result.TeamRegisterOpen);
        Assert.Equal(edition.TeamRegisterClose, result.TeamRegisterClose);
        Assert.Equal(edition.CreatedAt, result.CreatedAt);
        Assert.Equal(edition.UpdatedAt, result.UpdatedAt);
        Assert.Equal(edition.Version, result.Version);
    }

    [Theory]
    [InlineData(LifecycleStates.STATE_ACTIVE)]
    [InlineData(LifecycleStates.STATE_INACTIVE)]
    [InlineData(LifecycleStates.STATE_CLOSED)]
    public async Task InternalGetEdition_ReturnsEditionRegardlessOfLifecycleState(string state)
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition(state: state);
        db.Editions.Add(edition);
        await db.SaveChangesAsync();

        var result = await new CoreService(db).Internal_GetEditionAsync(edition.Id);

        Assert.NotNull(result);
        Assert.Equal(state, result.State);
    }

    [Fact]
    public async Task InternalGetEdition_ReturnsNullWhenOnlyDifferentIdExists()
    {
        await using var db = CoreTestDatabase.Create();
        db.Editions.Add(CoreTestDatabase.Edition());
        await db.SaveChangesAsync();

        Assert.Null(await new CoreService(db).Internal_GetEditionAsync(Guid.NewGuid()));
    }

    [Fact]
    public async Task InternalGetSchool_ReturnsSchoolAndNullForUnknownId()
    {
        await using var db = CoreTestDatabase.Create();
        var school = new School
        {
            Id = Guid.NewGuid(), NameFull = "Example School", NameShort = "ES", State = "State",
            City = "City", Road = "Main Street", Building = "1", Rspo = "12345", Type = "type",
            Tier = CompetitionTiers.TIER_1, Email = "school@example.test", CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow, Version = 3
        };
        db.Schools.Add(school);
        await db.SaveChangesAsync();

        var result = await new CoreService(db).Internal_GetSchoolAsync(school.Id);

        Assert.NotNull(result);
        Assert.Equal(school.Id, result.Id);
        Assert.Equal(school.NameFull, result.NameFull);
        Assert.Equal(school.NameShort, result.NameShort);
        Assert.Equal(school.State, result.State);
        Assert.Equal(school.City, result.City);
        Assert.Equal(school.Road, result.Road);
        Assert.Equal(school.Building, result.Building);
        Assert.Equal(school.Rspo, result.Rspo);
        Assert.Equal(school.Type, result.Type);
        Assert.Equal(school.Tier, result.Tier);
        Assert.Equal(school.Email, result.Email);
        Assert.Equal(school.CreatedAt, result.CreatedAt);
        Assert.Equal(school.UpdatedAt, result.UpdatedAt);
        Assert.Equal(school.Version, result.Version);
        Assert.Null(await new CoreService(db).Internal_GetSchoolAsync(Guid.NewGuid()));
    }

    [Fact]
    public async Task InternalGetSchool_ReturnsTheSchoolMatchingTheRequestedId()
    {
        await using var db = CoreTestDatabase.Create();
        var first = CreateSchool(1);
        var second = CreateSchool(2);
        db.Schools.AddRange(first, second);
        await db.SaveChangesAsync();

        var result = await new CoreService(db).Internal_GetSchoolAsync(second.Id);

        Assert.NotNull(result);
        Assert.Equal(second.Id, result.Id);
        Assert.Equal(second.Email, result.Email);
        Assert.NotEqual(first.Id, result.Id);
    }

    [Fact]
    public async Task InternalGetSchool_UsesIdEvenWhenRspoIsShared()
    {
        await using var db = CoreTestDatabase.Create();
        var first = CreateSchool(1);
        var second = CreateSchool(2);
        second.Rspo = first.Rspo;
        db.Schools.AddRange(first, second);
        await db.SaveChangesAsync();

        var result = await new CoreService(db).Internal_GetSchoolAsync(second.Id);

        Assert.NotNull(result);
        Assert.Equal(second.Id, result.Id);
        Assert.Equal(second.NameFull, result.NameFull);
        Assert.Equal(first.Rspo, result.Rspo);
    }

    [Fact]
    public async Task InternalGetSchool_ReturnsNullWhenOtherSchoolsExist()
    {
        await using var db = CoreTestDatabase.Create();
        db.Schools.AddRange(CreateSchool(1), CreateSchool(2));
        await db.SaveChangesAsync();

        Assert.Null(await new CoreService(db).Internal_GetSchoolAsync(Guid.NewGuid()));
    }

    [Fact]
    public async Task InternalGetSchoolsEmails_ReturnsRequestedPageAndTotalCount()
    {
        await using var db = CoreTestDatabase.Create();
        for (var i = 0; i < 5; i++)
        {
            db.Schools.Add(new School
            {
                Id = Guid.NewGuid(), NameFull = $"School {i}", NameShort = "S", State = "State", City = "City",
                Road = "Road", Building = "1", Rspo = i.ToString(), Type = "type", Tier = CompetitionTiers.TIER_1,
                Email = $"school{i}@example.test", CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
            });
        }
        await db.SaveChangesAsync();

        var (emails, pagination) = await new CoreService(db).Internal_GetSchoolsEmailsAsync(new PageQueryDto(1, 2));

        Assert.Equal(2, emails.Count);
        Assert.Equal(5, pagination.TotalNumber);
        Assert.Equal(1, pagination.PageNumber);
        Assert.Equal(2, pagination.PageSize);
    }

    [Theory]
    [InlineData(0, 2, 2)]
    [InlineData(1, 2, 2)]
    [InlineData(2, 2, 1)]
    [InlineData(3, 2, 0)]
    [InlineData(0, 10, 5)]
    [InlineData(0, 0, 0)]
    [InlineData(0, 1, 1)]
    [InlineData(4, 1, 1)]
    [InlineData(5, 1, 0)]
    [InlineData(1, 3, 2)]
    public async Task InternalGetSchoolsEmails_RespectsPageNumberAndSize(int pageNumber, int pageSize, int expectedCount)
    {
        await using var db = CoreTestDatabase.Create();
        db.Schools.AddRange(Enumerable.Range(0, 5).Select(CreateSchool));
        await db.SaveChangesAsync();

        var (emails, pagination) = await new CoreService(db).Internal_GetSchoolsEmailsAsync(new PageQueryDto(pageNumber, pageSize));

        Assert.Equal(expectedCount, emails.Count);
        Assert.Equal(5, pagination.TotalNumber);
        Assert.Equal(pageNumber, pagination.PageNumber);
        Assert.Equal(pageSize, pagination.PageSize);
    }

    [Theory]
    [InlineData(0, 0, 2, 0)]
    [InlineData(1, 0, 2, 0)]
    [InlineData(1, 1, 2, 1)]
    [InlineData(15, 0, 16, 15)]
    [InlineData(16, 0, 16, 16)]
    [InlineData(17, 1, 16, 1)]
    [InlineData(32, 1, 16, 16)]
    public async Task InternalGetSchoolsEmails_HandlesCollectionAndPageBoundaries(
        int rowCount, int pageNumber, int pageSize, int expectedCount)
    {
        await using var db = CoreTestDatabase.Create();
        db.Schools.AddRange(Enumerable.Range(0, rowCount).Select(CreateSchool));
        await db.SaveChangesAsync();

        var (emails, pagination) = await new CoreService(db).Internal_GetSchoolsEmailsAsync(new PageQueryDto(pageNumber, pageSize));

        Assert.Equal(expectedCount, emails.Count);
        Assert.Equal(rowCount, pagination.TotalNumber);
        Assert.Equal(pageNumber, pagination.PageNumber);
        Assert.Equal(pageSize, pagination.PageSize);
    }

    [Fact]
    public async Task InternalGetSchoolsEmails_ReturnsEmptyPageAndZeroTotalForEmptyDatabase()
    {
        await using var db = CoreTestDatabase.Create();

        var (emails, pagination) = await new CoreService(db).Internal_GetSchoolsEmailsAsync(new PageQueryDto());

        Assert.Empty(emails);
        Assert.Equal(0, pagination.TotalNumber);
        Assert.Equal(0, pagination.PageNumber);
        Assert.Equal(16, pagination.PageSize);
    }

    [Fact]
    public async Task InternalGetSchoolsEmails_UsesDefaultPageSize()
    {
        await using var db = CoreTestDatabase.Create();
        db.Schools.AddRange(Enumerable.Range(0, 20).Select(CreateSchool));
        await db.SaveChangesAsync();

        var (emails, pagination) = await new CoreService(db).Internal_GetSchoolsEmailsAsync(new PageQueryDto());

        Assert.Equal(16, emails.Count);
        Assert.Equal(20, pagination.TotalNumber);
        Assert.Equal(16, pagination.PageSize);
    }

    [Fact]
    public async Task InternalGetSchoolsEmails_PreservesBlankEmailValues()
    {
        await using var db = CoreTestDatabase.Create();
        var school = CreateSchool(1);
        school.Email = string.Empty;
        db.Schools.Add(school);
        await db.SaveChangesAsync();

        var (emails, _) = await new CoreService(db).Internal_GetSchoolsEmailsAsync(new PageQueryDto());

        Assert.Equal(string.Empty, Assert.Single(emails));
    }

    [Fact]
    public async Task InternalGetSchoolsEmails_PreservesDuplicateEmailAddresses()
    {
        await using var db = CoreTestDatabase.Create();
        var first = CreateSchool(1);
        var second = CreateSchool(2);
        second.Email = first.Email;
        db.Schools.AddRange(first, second);
        await db.SaveChangesAsync();

        var (emails, pagination) = await new CoreService(db).Internal_GetSchoolsEmailsAsync(new PageQueryDto(0, 10));

        Assert.Equal(2, emails.Count);
        Assert.All(emails, email => Assert.Equal(first.Email, email));
        Assert.Equal(2, pagination.TotalNumber);
    }

    [Fact]
    public async Task InternalGetSchoolsEmails_ProjectsEmailsOnlyFromSchools()
    {
        await using var db = CoreTestDatabase.Create();
        var schools = Enumerable.Range(0, 4).Select(CreateSchool).ToArray();
        db.Schools.AddRange(schools);
        await db.SaveChangesAsync();

        var (emails, _) = await new CoreService(db).Internal_GetSchoolsEmailsAsync(new PageQueryDto(0, 16));

        Assert.Equal(schools.Select(school => school.Email).OrderBy(email => email), emails.OrderBy(email => email));
    }

    private static School CreateSchool(int index)
    {
        var now = DateTime.UtcNow;
        return new School
        {
            Id = Guid.NewGuid(), NameFull = $"School {index}", NameShort = $"S{index}", State = $"State {index}",
            City = $"City {index}", Road = $"Road {index}", Building = index.ToString(), Rspo = $"rspo-{index}",
            Type = SchoolTypes.TYPE_3_TIER_1, Tier = CompetitionTiers.TIER_1,
            Email = $"school{index}@example.test", CreatedAt = now, UpdatedAt = now, Version = 1
        };
    }
}

