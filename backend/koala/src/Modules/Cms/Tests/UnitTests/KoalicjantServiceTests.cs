using koala.src.Modules.Cms.Dtos;
using koala.src.Modules.Cms.Data;
using koala.src.Modules.Cms.Services;
using koala.src.Shared;
using koala.src.Shared.Account;
using Microsoft.EntityFrameworkCore;
using Moq;
using Xunit;

namespace koala.src.Modules.Cms.Tests.UnitTests;

public class KoalicjantServiceTests
{
    public static IEnumerable<object[]> OrganizationEditorRoles => new[] { RoleNames.NAME_ORGANIZATION_ADMIN, RoleNames.NAME_ORGANIZATION_EDITOR }.Select(role => new object[] { role });
    public static IEnumerable<object[]> NonEditorRoles => CmsTestRoles.NonEditorRoles.Select(role => new object[] { role });
    public static IEnumerable<object[]> AddForbiddenRoles => new[]
    {
        RoleNames.NAME_ORGANIZATION_REVIEWER,
        RoleNames.NAME_TEAM_CAPTAIN,
        RoleNames.NAME_TEAM_GUARDIAN
    }.Select(role => new object[] { role });
    private const string ValidContent = "{\"koalicjant_profile_image_url\":\"/profile.png\",\"body_pl\":\"Updated profile\",\"version\":\"1\"}";
    private static UpsertKoalicjantRequestDto UpdateRequest() => new("Updated", "Name", ValidContent, true);
    private static UpsertKoalicjantRequestDto Request(string first = "Updated", string last = "Name", string? content = null, bool visible = true) =>
        new(first, last, content ?? ValidContent, visible);

    private static Mock<IAccountModule> AccountModule(bool organizationUser = true)
    {
        var account = new Mock<IAccountModule>(MockBehavior.Strict);
        account.Setup(module => module.Internal_IsOrganizationUser(It.IsAny<Guid>())).ReturnsAsync(organizationUser);
        return account;
    }

    private static KoalicjantService Service(CmsDbContext db) => new(db, AccountModule().Object);

    [Fact]
    public async Task AddKoalicjant_AdminCreatesNewProfileWithoutAccountLookup()
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        var account = new Mock<IAccountModule>(MockBehavior.Strict);
        var result = await new KoalicjantService(db, account.Object).AddKoalicjantAsync(
            CmsTestPrincipal.Authenticated(Guid.NewGuid(), RoleNames.NAME_ORGANIZATION_ADMIN), UpdateRequest());

        Assert.NotEqual(Guid.Empty, result.Id);
        Assert.Equal("Updated", result.NameFirst);
        db.ChangeTracker.Clear();
        var persisted = await db.Koalicjants.FindAsync(result.Id);
        Assert.NotNull(persisted);
        Assert.Equal("Updated", persisted.NameFirst);
        Assert.Equal("Name", persisted.NameLast);
        Assert.Equal(ValidContent, persisted.ContentJson);
        Assert.True(persisted.IsVisible);
        Assert.Equal(1, persisted.Version);
        Assert.Equal(persisted.CreatedAt, persisted.UpdatedAt);
        account.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task AddKoalicjant_AnonymousIsRejectedBeforeAccountModuleCall()
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        var account = new Mock<IAccountModule>(MockBehavior.Strict);
        var error = await Assert.ThrowsAsync<KoalaException>(() => new KoalicjantService(db, account.Object)
            .AddKoalicjantAsync(null, UpdateRequest()));
        Assert.Equal(KoalaErrorCodes.Unauthenticated, error.ErrorCode);
        account.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task AddKoalicjant_AuthenticatedUserWithoutEditorRoleIsForbidden()
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        var account = new Mock<IAccountModule>(MockBehavior.Strict);
        var error = await Assert.ThrowsAsync<KoalaException>(() => new KoalicjantService(db, account.Object)
            .AddKoalicjantAsync(CmsTestPrincipal.Authenticated(Guid.NewGuid()), Request()));

        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
        Assert.Equal(2, await db.Koalicjants.CountAsync());
        account.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task AddKoalicjant_ReviewerWithoutEditorRoleIsForbidden()
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        var account = new Mock<IAccountModule>(MockBehavior.Strict);
        var error = await Assert.ThrowsAsync<KoalaException>(() => new KoalicjantService(db, account.Object)
            .AddKoalicjantAsync(CmsTestPrincipal.Authenticated(roles: [RoleNames.NAME_ORGANIZATION_REVIEWER]), UpdateRequest()));
        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
        account.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task AddKoalicjant_CreatesNewProfileWhenOtherProfilesExist()
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        var account = new Mock<IAccountModule>(MockBehavior.Strict);

        var result = await new KoalicjantService(db, account.Object).AddKoalicjantAsync(
            CmsTestPrincipal.Authenticated(roles: [RoleNames.NAME_ORGANIZATION_ADMIN]), UpdateRequest());

        Assert.NotEqual(TestDataSeeder.USER_ID_1, result.Id);
        Assert.Equal(3, await db.Koalicjants.CountAsync());
        account.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task AddKoalicjant_PersistsUnicodeNamesVisibilityAndContent()
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        var account = new Mock<IAccountModule>(MockBehavior.Strict);
        const string content = "{\"koalicjant_profile_image_url\":\"/a.png\",\"body_pl\":\"Treść\",\"version\":\"2\"}";
        var request = Request("Zoë-Marie", "D’Arcy", content, visible: false);

        var result = await new KoalicjantService(db, account.Object).AddKoalicjantAsync(
            CmsTestPrincipal.Authenticated(roles: [RoleNames.NAME_ORGANIZATION_EDITOR]), request);

        Assert.Equal(request.NameFirst, result.NameFirst);
        Assert.Equal(request.NameLast, result.NameLast);
        Assert.Equal(content, result.ContentJson);
        Assert.False(result.IsVisible);
        var persisted = await db.Koalicjants.FindAsync(result.Id);
        Assert.NotNull(persisted);
        Assert.Equal(1, persisted.Version);
        Assert.Equal(persisted.CreatedAt, persisted.UpdatedAt);
    }

    [Fact]
    public async Task AddKoalicjant_ReviewerCannotCreateAnyProfile()
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        var account = new Mock<IAccountModule>(MockBehavior.Strict);
        var error = await Assert.ThrowsAsync<KoalaException>(() => new KoalicjantService(db, account.Object)
            .AddKoalicjantAsync(CmsTestPrincipal.Authenticated(TestDataSeeder.USER_ID_2, RoleNames.NAME_ORGANIZATION_REVIEWER), UpdateRequest()));
        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
        Assert.Equal(2, await db.Koalicjants.CountAsync());
        account.VerifyNoOtherCalls();
    }

    [Theory]
    [MemberData(nameof(OrganizationEditorRoles))]
    public async Task AddKoalicjant_AdminAndEditorCanCreateProfiles(string role)
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        var account = new Mock<IAccountModule>(MockBehavior.Strict);

        var result = await new KoalicjantService(db, account.Object).AddKoalicjantAsync(
            CmsTestPrincipal.Authenticated(TestDataSeeder.USER_ID_2, role), UpdateRequest());

        Assert.NotEqual(Guid.Empty, result.Id);
        Assert.Equal("Updated", result.NameFirst);
        Assert.NotNull(await db.Koalicjants.FindAsync(result.Id));
        account.VerifyNoOtherCalls();
    }

    [Theory]
    [MemberData(nameof(AddForbiddenRoles))]
    public async Task AddKoalicjant_NonAdminEditorCannotCreateProfiles(string role)
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        var account = new Mock<IAccountModule>(MockBehavior.Strict);
        var error = await Assert.ThrowsAsync<KoalaException>(() => new KoalicjantService(db, account.Object)
            .AddKoalicjantAsync(CmsTestPrincipal.Authenticated(TestDataSeeder.USER_ID_2, role), UpdateRequest()));

        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
        Assert.Equal(2, await db.Koalicjants.CountAsync());
        account.VerifyNoOtherCalls();
    }

    [Theory]
    [InlineData(null, 1)]
    [InlineData(RoleNames.NAME_ORGANIZATION_REVIEWER, 1)]
    [InlineData(RoleNames.NAME_TEAM_CAPTAIN, 1)]
    [InlineData(RoleNames.NAME_TEAM_GUARDIAN, 1)]
    [InlineData(RoleNames.NAME_ORGANIZATION_EDITOR, 2)]
    [InlineData(RoleNames.NAME_ORGANIZATION_ADMIN, 2)]
    public async Task GetKoalicjants_HidesUnpublishedRecordsFromNonEditors(string? role, int expected)
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        var principal = role is null ? null : CmsTestPrincipal.Authenticated(roles: [role]);
        var (items, pagination) = await Service(db).GetKoalicjantsAsync(principal, new PageQueryDto(0, 10));
        Assert.Equal(expected, items.Count);
        Assert.Equal(expected, pagination.TotalNumber);
    }

    [Fact]
    public async Task GetKoalicjants_PaginatesVisibleProfilesAndReportsFilteredTotal()
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        var service = Service(db);

        var editor = CmsTestPrincipal.Authenticated(roles: [RoleNames.NAME_ORGANIZATION_EDITOR]);
        var (firstPage, firstPagination) = await service.GetKoalicjantsAsync(editor, new PageQueryDto(0, 1));
        var (secondPage, secondPagination) = await service.GetKoalicjantsAsync(editor, new PageQueryDto(1, 1));

        Assert.Single(firstPage);
        Assert.Single(secondPage);
        Assert.NotEqual(firstPage[0].Id, secondPage[0].Id);
        Assert.Equal(0, firstPagination.PageNumber);
        Assert.Equal(1, secondPagination.PageNumber);
        Assert.Equal(2, firstPagination.TotalNumber);
        Assert.Equal(2, secondPagination.TotalNumber);
    }

    [Fact]
    public async Task GetKoalicjants_OrganizationEditorReceivesHiddenProfileData()
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        var (profiles, page) = await Service(db).GetKoalicjantsAsync(
            CmsTestPrincipal.Authenticated(roles: [RoleNames.NAME_ORGANIZATION_EDITOR]), new PageQueryDto(0, 10));

        Assert.Equal(2, profiles.Count);
        Assert.Equal(2, page.TotalNumber);
        Assert.Contains(profiles, profile => profile.Id == TestDataSeeder.USER_ID_2 && !profile.IsVisible);
    }

    [Theory]
    [InlineData(RoleNames.NAME_ORGANIZATION_ADMIN, true)]
    [InlineData(RoleNames.NAME_ORGANIZATION_EDITOR, true)]
    [InlineData(RoleNames.NAME_ORGANIZATION_REVIEWER, false)]
    [InlineData(RoleNames.NAME_TEAM_CAPTAIN, false)]
    [InlineData(RoleNames.NAME_TEAM_GUARDIAN, false)]
    public async Task GetKoalicjant_HiddenRecordIsRestricted(string role, bool canSee)
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        var service = Service(db);
        var action = () => service.GetKoalicjantAsync(CmsTestPrincipal.Authenticated(roles: [role]), TestDataSeeder.USER_ID_2);
        if (canSee)
            Assert.Equal(TestDataSeeder.USER_ID_2, (await action()).Id);
        else
        {
            var error = await Assert.ThrowsAsync<KoalaException>(action);
            Assert.Equal(KoalaErrorCodes.KoalicjantNotFound, error.ErrorCode);
        }
    }

    [Fact]
    public async Task GetKoalicjant_MissingIdReturnsNotFound()
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db).GetKoalicjantAsync(null, Guid.NewGuid()));
        Assert.Equal(KoalaErrorCodes.KoalicjantNotFound, error.ErrorCode);
    }

    [Theory]
    [InlineData(RoleNames.NAME_ORGANIZATION_ADMIN)]
    [InlineData(RoleNames.NAME_ORGANIZATION_EDITOR)]
    public async Task GetKoalicjant_MissingIdReturnsNotFoundForEditors(string role)
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db).GetKoalicjantAsync(CmsTestPrincipal.Authenticated(roles: [role]), Guid.NewGuid()));
        Assert.Equal(KoalaErrorCodes.KoalicjantNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task UpdateKoalicjant_RejectsAnonymous()
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db).UpdateKoalicjantAsync(null, TestDataSeeder.USER_ID_1, UpdateRequest()));
        Assert.Equal(KoalaErrorCodes.Unauthenticated, error.ErrorCode);
    }

    [Theory]
    [MemberData(nameof(NonEditorRoles))]
    public async Task UpdateKoalicjant_RejectsOtherUsersWithoutEditorRole(string role)
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        var principal = CmsTestPrincipal.Authenticated(TestDataSeeder.USER_ID_2, role);
        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db).UpdateKoalicjantAsync(principal, TestDataSeeder.USER_ID_1, UpdateRequest()));
        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
    }

    [Fact]
    public async Task UpdateKoalicjant_RejectsAuthenticatedUserWithoutRoleWhenNotOwner()
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db).UpdateKoalicjantAsync(CmsTestPrincipal.Authenticated(TestDataSeeder.USER_ID_2), TestDataSeeder.USER_ID_1, UpdateRequest()));
        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
    }

    [Theory]
    [MemberData(nameof(OrganizationEditorRoles))]
    public async Task UpdateKoalicjant_AllowsIndependentProfileWithoutAccountLookup(string role)
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        var account = new Mock<IAccountModule>(MockBehavior.Strict);
        var service = new KoalicjantService(db, account.Object);
        var principal = CmsTestPrincipal.Authenticated(roles: [role]);
        var created = await service.AddKoalicjantAsync(principal, Request());
        var updated = await service.UpdateKoalicjantAsync(principal, created.Id, Request("Changed"));
        Assert.Equal("Changed", updated.NameFirst);
        account.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task UpdateKoalicjant_RejectsMatchingUserIdWithoutAdministrativeRole()
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db).UpdateKoalicjantAsync(
            CmsTestPrincipal.Authenticated(TestDataSeeder.USER_ID_1), TestDataSeeder.USER_ID_1, UpdateRequest()));
        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
    }

    [Fact]
    public async Task UpdateKoalicjant_PersistsEveryMutableFieldAndIncrementsVersionOnce()
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        var original = await db.Koalicjants.FindAsync(TestDataSeeder.USER_ID_1);
        var createdAt = original!.CreatedAt;
        const string content = "{\"koalicjant_profile_image_url\":\"/new.png\",\"body_pl\":\"Nowy opis\",\"version\":\"2\"}";
        var request = Request("Łucja", "O’Connor", content, visible: false);

        var result = await Service(db).UpdateKoalicjantAsync(
            CmsTestPrincipal.Authenticated(TestDataSeeder.USER_ID_1, RoleNames.NAME_ORGANIZATION_ADMIN), TestDataSeeder.USER_ID_1, request);

        Assert.Equal(request.NameFirst, result.NameFirst);
        Assert.Equal(request.NameLast, result.NameLast);
        Assert.Equal(content, result.ContentJson);
        Assert.False(result.IsVisible);
        var persisted = await db.Koalicjants.FindAsync(TestDataSeeder.USER_ID_1);
        Assert.Equal(createdAt, persisted!.CreatedAt);
        Assert.Equal(2, persisted.Version);
        Assert.True(persisted.UpdatedAt >= createdAt);
    }

    [Theory]
    [MemberData(nameof(OrganizationEditorRoles))]
    public async Task UpdateKoalicjant_MissingIdReturnsNotFound(string role)
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db).UpdateKoalicjantAsync(CmsTestPrincipal.Authenticated(roles: [role]), Guid.NewGuid(), UpdateRequest()));
        Assert.Equal(KoalaErrorCodes.KoalicjantNotFound, error.ErrorCode);
    }

    [Theory]
    [MemberData(nameof(OrganizationEditorRoles))]
    public async Task UpdateKoalicjant_UsesPersistedVersionWithoutClientVersion(string role)
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        var result = await Service(db).UpdateKoalicjantAsync(
            CmsTestPrincipal.Authenticated(roles: [role]), TestDataSeeder.USER_ID_1, UpdateRequest());

        Assert.Equal("Updated", result.NameFirst);
        Assert.Equal(2, (await db.Koalicjants.FindAsync(TestDataSeeder.USER_ID_1))!.Version);
    }

    [Theory]
    [MemberData(nameof(OrganizationEditorRoles))]
    public async Task UpdateKoalicjant_AllowsAdminAndEditor(string role)
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        var result = await Service(db).UpdateKoalicjantAsync(CmsTestPrincipal.Authenticated(roles: [role]), TestDataSeeder.USER_ID_1, UpdateRequest());
        Assert.Equal("Updated", result.NameFirst);
        Assert.Equal(2, (await db.Koalicjants.FindAsync(TestDataSeeder.USER_ID_1))!.Version);
    }

    [Fact]
    public async Task UpdateKoalicjant_ChecksPermissionsWithoutAccountLookup()
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        var account = AccountModule(organizationUser: false);

        var error = await Assert.ThrowsAsync<KoalaException>(() => new KoalicjantService(db, account.Object)
            .UpdateKoalicjantAsync(CmsTestPrincipal.Authenticated(roles: [RoleNames.NAME_ORGANIZATION_REVIEWER]),
                TestDataSeeder.USER_ID_1, UpdateRequest()));

        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
        account.VerifyNoOtherCalls();
    }

    [Theory]
    [MemberData(nameof(OrganizationEditorRoles))]
    public async Task DeleteKoalicjant_RemovesIndependentProfile(string role)
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        var account = new Mock<IAccountModule>(MockBehavior.Strict);
        var service = new KoalicjantService(db, account.Object);
        var principal = CmsTestPrincipal.Authenticated(roles: [role]);
        var created = await service.AddKoalicjantAsync(principal, Request());
        await service.DeleteKoalicjantAsync(principal, created.Id);
        Assert.Null(await db.Koalicjants.FindAsync(created.Id));
        account.VerifyNoOtherCalls();
        var error = await Assert.ThrowsAsync<KoalaException>(() => service.DeleteKoalicjantAsync(principal, created.Id));
        Assert.Equal(KoalaErrorCodes.KoalicjantNotFound, error.ErrorCode);
    }

    [Theory]
    [MemberData(nameof(NonEditorRoles))]
    public async Task DeleteKoalicjant_RejectsOtherRoles(string role)
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db).DeleteKoalicjantAsync(
            CmsTestPrincipal.Authenticated(roles: [role]), TestDataSeeder.USER_ID_1));
        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
        Assert.NotNull(await db.Koalicjants.FindAsync(TestDataSeeder.USER_ID_1));
    }

    [Fact]
    public async Task DeleteKoalicjant_RejectsAnonymous()
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db).DeleteKoalicjantAsync(null, TestDataSeeder.USER_ID_1));
        Assert.Equal(KoalaErrorCodes.Unauthenticated, error.ErrorCode);
    }
}
