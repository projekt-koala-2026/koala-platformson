using System.Security.Claims;
using koala.src.Modules.Core;
using koala.src.Modules.Core.Entities;
using koala.src.Shared;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public class CoreTestDatabaseTests
{
    [Fact]
    public async Task Create_ReturnsUsableCoreContext()
    {
        await using var db = CoreTestDatabase.Create();

        Assert.NotNull(db.Database.ProviderName);
        await db.Database.EnsureCreatedAsync();
        db.Editions.Add(CoreTestDatabase.Edition());
        await db.SaveChangesAsync();

        Assert.Single(db.Editions);
    }

    [Fact]
    public async Task Create_UsesIsolatedDatabaseForEachContext()
    {
        await using var first = CoreTestDatabase.Create();
        await using var second = CoreTestDatabase.Create();
        first.Editions.Add(CoreTestDatabase.Edition(name: "Only in first context"));
        await first.SaveChangesAsync();

        Assert.Single(first.Editions);
        Assert.Empty(second.Editions);
    }

    [Fact]
    public async Task Create_IsolatesStoresEvenWhenEntitiesSharePrimaryKey()
    {
        await using var first = CoreTestDatabase.Create();
        await using var second = CoreTestDatabase.Create();
        var sharedId = Guid.NewGuid();
        first.Editions.Add(CoreTestDatabase.Edition(id: sharedId, name: "First store"));
        second.Editions.Add(CoreTestDatabase.Edition(id: sharedId, name: "Second store"));
        await first.SaveChangesAsync();
        await second.SaveChangesAsync();

        Assert.Equal("First store", (await first.Editions.SingleAsync()).Name);
        Assert.Equal("Second store", (await second.Editions.SingleAsync()).Name);
    }

    [Fact]
    public void Create_RegistersAllCoreEntitySets()
    {
        using var db = CoreTestDatabase.Create();

        Assert.NotNull(db.Model.FindEntityType(typeof(Edition)));
        Assert.NotNull(db.Model.FindEntityType(typeof(Etap1Series)));
        Assert.NotNull(db.Model.FindEntityType(typeof(TaskItem)));
        Assert.NotNull(db.Model.FindEntityType(typeof(TaskPartAnswer)));
        Assert.NotNull(db.Model.FindEntityType(typeof(TaskPartSubmission)));
        Assert.NotNull(db.Model.FindEntityType(typeof(School)));
        Assert.NotNull(db.Model.FindEntityType(typeof(Ranking)));
    }

    [Fact]
    public void Create_UsesCoreSchema()
    {
        using var db = CoreTestDatabase.Create();

        Assert.Equal("core", db.Model.GetDefaultSchema());
    }

    [Fact]
    public void Create_UsesExpectedTableNamesForCoreEntities()
    {
        using var db = CoreTestDatabase.Create();

        Assert.Equal("editions", db.Model.FindEntityType(typeof(Edition))?.GetTableName());
        Assert.Equal("etap1series", db.Model.FindEntityType(typeof(Etap1Series))?.GetTableName());
        Assert.Equal("tasks", db.Model.FindEntityType(typeof(TaskItem))?.GetTableName());
        Assert.Equal("task_answers", db.Model.FindEntityType(typeof(TaskPartAnswer))?.GetTableName());
        Assert.Equal("task_submissions", db.Model.FindEntityType(typeof(TaskPartSubmission))?.GetTableName());
        Assert.Equal("schools", db.Model.FindEntityType(typeof(School))?.GetTableName());
        Assert.Equal("rankings", db.Model.FindEntityType(typeof(Ranking))?.GetTableName());
    }

    [Fact]
    public async Task Create_UsesTrackedQueriesByDefault()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        db.Editions.Add(edition);
        await db.SaveChangesAsync();

        var loaded = await db.Editions.SingleAsync();
        loaded.Name = "Changed in tracking query";
        await db.SaveChangesAsync();

        Assert.Equal("Changed in tracking query", (await db.Editions.SingleAsync()).Name);
    }

    [Fact]
    public void Create_UsesInMemoryEfProvider()
    {
        using var db = CoreTestDatabase.Create();

        Assert.Equal("Microsoft.EntityFrameworkCore.InMemory", db.Database.ProviderName);
    }

    [Fact]
    public void Create_ConfiguresCompositeTaskSubmissionKey()
    {
        using var db = CoreTestDatabase.Create();
        var entity = db.Model.FindEntityType(typeof(TaskPartSubmission));

        Assert.NotNull(entity);
        var key = entity.FindPrimaryKey();
        Assert.NotNull(key);
        Assert.Equal(new[] { nameof(TaskPartSubmission.TeamId), nameof(TaskPartSubmission.TaskPartId) },
            key.Properties.Select(property => property.Name));
    }

    [Fact]
    public void Create_ConfiguresTaskSubmissionVersionAsConcurrencyToken()
    {
        using var db = CoreTestDatabase.Create();
        var entity = db.Model.FindEntityType(typeof(TaskPartSubmission));
        Assert.NotNull(entity);
        var version = entity.FindProperty(nameof(TaskPartSubmission.Version));
        Assert.NotNull(version);

        Assert.True(version.IsConcurrencyToken);
    }

    [Fact]
    public void Principal_IsAuthenticatedEvenWithoutRoles()
    {
        var principal = CoreTestDatabase.Principal();

        Assert.True(principal.Identity?.IsAuthenticated);
        Assert.DoesNotContain(principal.Claims, claim => claim.Type == ClaimTypes.Role);
    }

    [Fact]
    public void Principal_AddsEveryRequestedRole()
    {
        var principal = CoreTestDatabase.Principal(
            RoleNames.NAME_ORGANIZATION_ADMIN,
            RoleNames.NAME_ORGANIZATION_REVIEWER,
            RoleNames.NAME_TEAM_CAPTAIN);

        Assert.True(principal.Identity?.IsAuthenticated);
        Assert.True(principal.IsInRole(RoleNames.NAME_ORGANIZATION_ADMIN));
        Assert.True(principal.IsInRole(RoleNames.NAME_ORGANIZATION_REVIEWER));
        Assert.True(principal.IsInRole(RoleNames.NAME_TEAM_CAPTAIN));
        Assert.False(principal.IsInRole(RoleNames.NAME_TEAM_GUARDIAN));
        Assert.Equal(3, principal.Claims.Count(claim => claim.Type == ClaimTypes.Role));
    }

    [Fact]
    public void Principal_UsesTestAuthenticationType()
    {
        var principal = CoreTestDatabase.Principal(RoleNames.NAME_ORGANIZATION_EDITOR);

        Assert.Equal("CoreTest", principal.Identity?.AuthenticationType);
        Assert.True(principal.Identity?.IsAuthenticated);
    }

    [Fact]
    public void Principal_PreservesRequestedRoleValuesInOrder()
    {
        var roles = new[]
        {
            RoleNames.NAME_TEAM_GUARDIAN,
            RoleNames.NAME_ORGANIZATION_REVIEWER,
            RoleNames.NAME_TEAM_CAPTAIN
        };

        var principal = CoreTestDatabase.Principal(roles);

        Assert.Equal(roles, principal.Claims.Where(claim => claim.Type == ClaimTypes.Role).Select(claim => claim.Value));
    }

    [Fact]
    public void Principal_PreservesDuplicateRoleClaims()
    {
        var principal = CoreTestDatabase.Principal(RoleNames.NAME_TEAM_CAPTAIN, RoleNames.NAME_TEAM_CAPTAIN);

        Assert.True(principal.IsInRole(RoleNames.NAME_TEAM_CAPTAIN));
        Assert.Equal(2, principal.Claims.Count(claim => claim.Type == ClaimTypes.Role && claim.Value == RoleNames.NAME_TEAM_CAPTAIN));
    }

    [Fact]
    public void Admin_ReturnsSeparatePrincipalOnEachCall()
    {
        var first = CoreTestDatabase.Admin();
        var second = CoreTestDatabase.Admin();

        Assert.NotSame(first, second);
        Assert.NotSame(first.Identity, second.Identity);
        Assert.True(first.IsInRole(RoleNames.NAME_ORGANIZATION_ADMIN));
        Assert.True(second.IsInRole(RoleNames.NAME_ORGANIZATION_ADMIN));
    }

    [Fact]
    public void Admin_DoesNotInventUserIdentifier()
    {
        var principal = CoreTestDatabase.Admin();

        Assert.DoesNotContain(principal.Claims, claim => claim.Type == ClaimTypes.NameIdentifier);
    }

    [Fact]
    public void Admin_ReturnsAuthenticatedOrganizationAdmin()
    {
        var principal = CoreTestDatabase.Admin();

        Assert.True(principal.Identity?.IsAuthenticated);
        Assert.True(principal.IsInRole(RoleNames.NAME_ORGANIZATION_ADMIN));
        Assert.False(principal.IsInRole(RoleNames.NAME_ORGANIZATION_EDITOR));
        Assert.Single(principal.Claims, claim => claim.Type == ClaimTypes.Role);
    }

    [Fact]
    public void Edition_UsesDefaultNameStateAndVersion()
    {
        var edition = CoreTestDatabase.Edition();

        Assert.NotEqual(Guid.Empty, edition.Id);
        Assert.Equal("Test edition", edition.Name);
        Assert.Equal(LifecycleStates.STATE_INACTIVE, edition.State);
        Assert.Equal(1, edition.Version);
    }

    [Theory]
    [InlineData(LifecycleStates.STATE_ACTIVE)]
    [InlineData(LifecycleStates.STATE_INACTIVE)]
    [InlineData(LifecycleStates.STATE_CLOSED)]
    public void Edition_AcceptsRequestedLifecycleState(string state)
    {
        var edition = CoreTestDatabase.Edition(state: state);

        Assert.Equal(state, edition.State);
    }

    [Fact]
    public void Edition_UsesCallerProvidedIdNameAndVersion()
    {
        var id = Guid.NewGuid();

        var edition = CoreTestDatabase.Edition(id, LifecycleStates.STATE_CLOSED, "Custom edition", 9);

        Assert.Equal(id, edition.Id);
        Assert.Equal("Custom edition", edition.Name);
        Assert.Equal(LifecycleStates.STATE_CLOSED, edition.State);
        Assert.Equal(9, edition.Version);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    [InlineData(2)]
    [InlineData(10)]
    public void Edition_PreservesCallerProvidedVersion(int version)
    {
        var edition = CoreTestDatabase.Edition(version: version);

        Assert.Equal(version, edition.Version);
    }

    [Fact]
    public void Edition_PreservesExplicitEmptyGuid()
    {
        var edition = CoreTestDatabase.Edition(id: Guid.Empty);

        Assert.Equal(Guid.Empty, edition.Id);
    }

    [Fact]
    public void Edition_GeneratesDifferentIdsForSeparateEntities()
    {
        var first = CoreTestDatabase.Edition();
        var second = CoreTestDatabase.Edition();

        Assert.NotEqual(first.Id, second.Id);
    }

    [Fact]
    public void Edition_CreatesOrderedRegistrationWindowAndUtcTimestamps()
    {
        var edition = CoreTestDatabase.Edition();

        Assert.True(edition.TeamRegisterOpen < edition.TeamRegisterClose);
        Assert.Equal(TimeSpan.FromDays(1), edition.TeamRegisterClose - edition.TeamRegisterOpen);
        Assert.Equal(DateTimeKind.Utc, edition.TeamRegisterOpen.Kind);
        Assert.Equal(DateTimeKind.Utc, edition.TeamRegisterClose.Kind);
        Assert.Equal(edition.CreatedAt, edition.UpdatedAt);
        Assert.Equal(DateTimeKind.Utc, edition.CreatedAt.Kind);
    }

    [Fact]
    public void Edition_InitializesSubeditionCollection()
    {
        var edition = CoreTestDatabase.Edition();

        Assert.NotNull(edition.Etap1Series);
        Assert.Empty(edition.Etap1Series);
    }

    [Fact]
    public void Edition_CreatesIndependentSubeditionCollections()
    {
        var first = CoreTestDatabase.Edition();
        var second = CoreTestDatabase.Edition();
        first.Etap1Series.Add(new Etap1Series { Id = Guid.NewGuid(), Name = "Only on first" });

        Assert.Single(first.Etap1Series);
        Assert.Empty(second.Etap1Series);
    }

    [Fact]
    public void Edition_SetsRegistrationDatesOneAndTwoDaysAfterCreation()
    {
        var before = DateTime.UtcNow;

        var edition = CoreTestDatabase.Edition();

        var after = DateTime.UtcNow;
        Assert.InRange(edition.TeamRegisterOpen, before.AddDays(1), after.AddDays(1));
        Assert.InRange(edition.TeamRegisterClose, before.AddDays(2), after.AddDays(2));
    }

    [Fact]
    public void Edition_CreatesFreshTimestampsForSeparateEntities()
    {
        var first = CoreTestDatabase.Edition();
        var second = CoreTestDatabase.Edition();

        Assert.True(second.CreatedAt >= first.CreatedAt);
        Assert.Equal(second.CreatedAt, second.UpdatedAt);
    }

    [Fact]
    public void Edition_CreatesUniqueIdsAndSynchronizedTimestamps()
    {
        var before = DateTime.UtcNow;

        var edition = CoreTestDatabase.Edition();

        var after = DateTime.UtcNow;
        Assert.InRange(edition.CreatedAt, before, after);
        Assert.Equal(edition.CreatedAt, edition.UpdatedAt);
        Assert.NotEqual(Guid.Empty, edition.Id);
    }
}
