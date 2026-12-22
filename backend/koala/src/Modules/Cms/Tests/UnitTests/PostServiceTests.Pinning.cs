using System.Security.Claims;
using koala.src.Modules.Cms.Controllers;
using koala.src.Modules.Cms.Data;
using koala.src.Modules.Cms.Data.Migrations;
using koala.src.Modules.Cms.Dtos;
using koala.src.Shared;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Xunit;
using static koala.src.Modules.Cms.Tests.UnitTests.TestDataSeeder;
using static koala.src.Shared.RoleNames;

namespace koala.src.Modules.Cms.Tests.UnitTests;

public partial class PostServiceTests
{
    private static readonly string[] PinningRoles = [NAME_ORGANIZATION_ADMIN, NAME_ORGANIZATION_EDITOR];

    public static IEnumerable<object[]> UnauthorizedPinningCases()
    {
        var principals = new (string? Role, bool Authenticated)[]
        {
            (null, false),
            (NAME_ORGANIZATION_ADMIN, false),
            (NAME_ORGANIZATION_EDITOR, false),
            (null, true),
            (NAME_ORGANIZATION_REVIEWER, true),
            (NAME_ORGANIZATION_RODO_MODERATOR, true),
            (NAME_TEAM_CAPTAIN, true),
            (NAME_TEAM_GUARDIAN, true),
            ("UNKNOWN_ROLE", true),
            ("organization_editor", true)
        };
        foreach (var (role, authenticated) in principals)
        foreach (var pin in new[] { true, false })
            yield return [role!, authenticated, pin];
    }

    [Theory]
    [MemberData(nameof(UnauthorizedPinningCases))]
    public async Task ChangePin_RejectsUnauthorizedPrincipalsWithoutChangingThePost(string? role, bool authenticated, bool pin)
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        if (!pin)
            await SetPinned(db, ID_POST_1, true);
        var principal = authenticated
            ? CmsTestPrincipal.Authenticated(roles: role is null ? [] : [role])
            : role is null ? null : new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.Role, role)]));
        var service = CreateService(db);

        var error = await Assert.ThrowsAsync<KoalaException>(() => pin
            ? service.PinPostAsync(principal, ID_POST_1)
            : service.UnPinPostAsync(principal, ID_POST_1));

        Assert.Equal(authenticated ? KoalaErrorCodes.Forbidden : KoalaErrorCodes.Unauthenticated, error.ErrorCode);
        await AssertPostPin(db, ID_POST_1, !pin, VERSION);
    }

    public static IEnumerable<object[]> InvalidPinningCases()
    {
        var scenarios = new (bool Pin, Guid Id, string Error)[]
        {
            (true, Guid.Empty, KoalaErrorCodes.PostNotFound),
            (false, Guid.Empty, KoalaErrorCodes.PostNotFound),
            (true, ID_POST_1, KoalaErrorCodes.PostAlreadyPinned),
            (false, ID_POST_1, KoalaErrorCodes.PostAlreadyNotPinned),
            (true, ID_POST_2, KoalaErrorCodes.PostAlreadyPinned),
            (false, ID_POST_2, KoalaErrorCodes.PostAlreadyNotPinned)
        };
        foreach (var role in PinningRoles)
        foreach (var (pin, id, error) in scenarios)
            yield return [role, pin, id, error];
    }

    [Theory]
    [MemberData(nameof(InvalidPinningCases))]
    public async Task ChangePin_RejectsMissingPostsAndRedundantTransitions(string role, bool pin, Guid postId, string expectedError)
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        if (pin && postId != Guid.Empty)
            await SetPinned(db, postId, true);
        var principal = CmsTestPrincipal.Authenticated(roles: [role]);
        var service = CreateService(db);

        var error = await Assert.ThrowsAsync<KoalaException>(() => pin
            ? service.PinPostAsync(principal, postId)
            : service.UnPinPostAsync(principal, postId));

        Assert.Equal(expectedError, error.ErrorCode);
        if (postId != Guid.Empty)
            await AssertPostPin(db, postId, pin, VERSION);
        else
            Assert.Empty(await db.Posts.Where(p => p.IsPinned).ToListAsync());
    }

    public static IEnumerable<object[]> ControllerPinningCases() =>
        from role in PinningRoles
        from id in new[] { ID_POST_1, ID_POST_2, ID_POST_3 }
        from pin in new[] { true, false }
        select new object[] { role, id, pin };

    [Theory]
    [MemberData(nameof(ControllerPinningCases))]
    public async Task ChangePin_ControllerReturnsSuccessAndPersistsTheNewFlag(string role, Guid postId, bool pin)
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        if (!pin)
            await SetPinned(db, postId, true);
        var original = await db.Posts.AsNoTracking().SingleAsync(p => p.Id == postId);
        var controller = new PostController(CreateService(db))
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext { User = CmsTestPrincipal.Authenticated(roles: [role]) }
            }
        };

        var response = Assert.IsType<ObjectResult>(pin
            ? await controller.PinPost(postId)
            : await controller.UnPinPost(postId));

        Assert.Equal(StatusCodes.Status200OK, response.StatusCode);
        if (pin)
        {
            var body = Assert.IsType<ApiResponseWrapper<PostDto>>(response.Value);
            Assert.True(body.Success);
            Assert.NotNull(body.Data);
            Assert.Equal(postId, body.Data.Id);
            Assert.Equal(original.EditionId, body.Data.EditionId);
            Assert.True(body.Data.IsPinned);
            Assert.Equal(VERSION + 1, body.Data.Version);
        }
        else
        {
            var body = Assert.IsType<ApiResponseWrapper<object>>(response.Value);
            Assert.True(body.Success);
            Assert.Null(body.Data);
        }

        await AssertPostPin(db, postId, pin, VERSION + 1);
        var saved = await db.Posts.AsNoTracking().SingleAsync(p => p.Id == postId);
        Assert.Equal(original.Name, saved.Name);
        Assert.Equal(original.IsVisible, saved.IsVisible);
        Assert.Equal(original.ContentJson, saved.ContentJson);
    }

    public static IEnumerable<object[]> EditionPinningCases()
    {
        var scenarios = new (Guid Existing, Guid Target, bool SameEdition)[]
        {
            (ID_POST_1, ID_POST_2, true),
            (ID_POST_2, ID_POST_1, true),
            (ID_POST_1, ID_POST_3, false),
            (ID_POST_3, ID_POST_1, false)
        };
        foreach (var role in PinningRoles)
        foreach (var (existing, target, sameEdition) in scenarios)
            yield return [role, existing, target, sameEdition];
    }

    [Theory]
    [MemberData(nameof(EditionPinningCases))]
    public async Task PinPost_EnforcesOnePinPerEditionAndReleasesItOnUnpin(string role, Guid existing, Guid target, bool sameEdition)
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        var principal = CmsTestPrincipal.Authenticated(roles: [role]);
        var service = CreateService(db);
        await service.PinPostAsync(principal, existing);

        if (sameEdition)
        {
            var error = await Assert.ThrowsAsync<KoalaException>(() => service.PinPostAsync(principal, target));
            Assert.Equal(KoalaErrorCodes.EditionHasAPinnedPost, error.ErrorCode);
            await AssertPostPin(db, target, false, VERSION);
            await service.UnPinPostAsync(principal, existing);
        }

        var pinned = await service.PinPostAsync(principal, target);

        Assert.True(pinned.IsPinned);
        await AssertPostPin(db, target, true, VERSION + 1);
        await AssertPostPin(db, existing, !sameEdition, sameEdition ? VERSION + 2 : VERSION + 1);
    }

    [Theory]
    [InlineData(NAME_ORGANIZATION_ADMIN, false)]
    [InlineData(NAME_ORGANIZATION_ADMIN, true)]
    [InlineData(NAME_ORGANIZATION_EDITOR, false)]
    [InlineData(NAME_ORGANIZATION_EDITOR, true)]
    public async Task UpdatePost_PreservesPinWhenChangingContent(string role, bool pinned)
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        await SetPinned(db, ID_POST_1, pinned);
        var core = CmsTestMocks.Edition(EDITION_ID_1, LifecycleStates.STATE_ACTIVE);

        var result = await CreateService(db, core).UpdatePostAsync(
            CmsTestPrincipal.Authenticated(roles: [role]), ID_POST_1, UpdateRequest());

        Assert.Equal(pinned, result.IsPinned);
        Assert.Equal("Updated post", result.Name);
        await AssertPostPin(db, ID_POST_1, pinned, VERSION + 1);
    }

    [Theory]
    [InlineData(NAME_ORGANIZATION_ADMIN)]
    [InlineData(NAME_ORGANIZATION_EDITOR)]
    public async Task UpdatePost_RequiresUnpinningBeforeMovingToAnotherEdition(string role)
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        var core = CmsTestMocks.Edition(EDITION_ID_2, LifecycleStates.STATE_ACTIVE);
        var principal = CmsTestPrincipal.Authenticated(roles: [role]);
        var service = CreateService(db, core);
        var pinned = await service.PinPostAsync(principal, ID_POST_1);

        var error = await Assert.ThrowsAsync<KoalaException>(() =>
            service.UpdatePostAsync(principal, ID_POST_1, UpdateRequest(pinned.Version, EDITION_ID_2)));

        Assert.Equal(KoalaErrorCodes.Conflict, error.ErrorCode);
        await AssertPostPin(db, ID_POST_1, true, pinned.Version);
        Assert.Equal(EDITION_ID_1, (await db.Posts.AsNoTracking().SingleAsync(p => p.Id == ID_POST_1)).EditionId);

        await service.UnPinPostAsync(principal, ID_POST_1);
        var moved = await service.UpdatePostAsync(principal, ID_POST_1, UpdateRequest(pinned.Version + 1, EDITION_ID_2));

        Assert.Equal(EDITION_ID_2, moved.EditionId);
        Assert.False(moved.IsPinned);
        Assert.Equal(pinned.Version + 2, moved.Version);
    }

    [Theory]
    [InlineData(false, false)]
    [InlineData(false, true)]
    [InlineData(true, false)]
    [InlineData(true, true)]
    public async Task GetPost_ExposesPinStateWithoutChangingVisibilityRules(bool hidden, bool pinned)
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        var postId = hidden ? ID_POST_2 : ID_POST_1;
        await SetPinned(db, postId, pinned);
        var principal = hidden ? CmsTestPrincipal.Authenticated(roles: [NAME_ORGANIZATION_EDITOR]) : null;

        var result = await CreateService(db).GetPostAsync(principal, postId);

        Assert.Equal(pinned, result.IsPinned);
        Assert.Equal(!hidden, result.IsVisible);
        if (hidden)
        {
            var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).GetPostAsync(null, postId));
            Assert.Equal(KoalaErrorCodes.PostNotFound, error.ErrorCode);
        }
    }

    [Theory]
    [InlineData(false, false)]
    [InlineData(false, true)]
    [InlineData(true, false)]
    [InlineData(true, true)]
    public async Task GetPosts_ExposesPinStateInThePaginatedProjection(bool includeHidden, bool pinned)
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        var chosenPost = includeHidden ? ID_POST_2 : ID_POST_1;
        await SetPinned(db, chosenPost, pinned);
        var principal = includeHidden ? CmsTestPrincipal.Authenticated(roles: [NAME_ORGANIZATION_EDITOR]) : null;
        var name = includeHidden ? NAME_POST_2 : NAME_POST_1;

        var (posts, page) = await CreateService(db).GetPostsAsync(principal,
            new PageQueryDto(0, 1), new PostQueryDto(EDITION_ID_1, name, includeHidden));

        var post = Assert.Single(posts);
        Assert.Equal(chosenPost, post.Id);
        Assert.Equal(pinned, post.IsPinned);
        Assert.Equal(1, page.TotalNumber);
    }

    [Theory]
    [InlineData(NAME_ORGANIZATION_ADMIN, true)]
    [InlineData(NAME_ORGANIZATION_ADMIN, false)]
    [InlineData(NAME_ORGANIZATION_EDITOR, true)]
    [InlineData(NAME_ORGANIZATION_EDITOR, false)]
    public async Task ChangePin_LeavesConcurrentChangesIntact(string role, bool pin)
    {
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        await SetPinned(db, ID_POST_1, !pin);
        await using var writer = new CmsDbContext((DbContextOptions<CmsDbContext>)db.GetService<IDbContextOptions>());
        var post = await writer.Posts.SingleAsync(p => p.Id == ID_POST_1);
        post.Name = "Edited concurrently";
        post.Version++;
        await writer.SaveChangesAsync();
        var principal = CmsTestPrincipal.Authenticated(roles: [role]);
        var service = CreateService(db);

        var error = await Assert.ThrowsAsync<KoalaException>(() => pin
            ? service.PinPostAsync(principal, ID_POST_1)
            : service.UnPinPostAsync(principal, ID_POST_1));

        Assert.Equal(KoalaErrorCodes.Conflict, error.ErrorCode);
        await AssertPostPin(writer, ID_POST_1, !pin, VERSION + 1);
        Assert.Equal("Edited concurrently", (await writer.Posts.AsNoTracking().SingleAsync(p => p.Id == ID_POST_1)).Name);
    }

    [Fact]
    public void AddPinnedPostMigration_DefaultsExistingRowsToUnpinned()
    {
        var column = Assert.IsType<AddColumnOperation>(Assert.Single(new AddPinnedPost().UpOperations));
        Assert.Equal("cms", column.Schema);
        Assert.Equal("posts", column.Table);
        Assert.Equal("is_pinned", column.Name);
        Assert.Equal(typeof(bool), column.ClrType);
        Assert.False(column.IsNullable);
        Assert.Equal(false, column.DefaultValue);
    }

    [Fact]
    public void AddPinnedPostMigration_RollbackDropsThePinColumn()
    {
        var column = Assert.IsType<DropColumnOperation>(Assert.Single(new AddPinnedPost().DownOperations));
        Assert.Equal("cms", column.Schema);
        Assert.Equal("posts", column.Table);
        Assert.Equal("is_pinned", column.Name);
    }

    private static async Task SetPinned(CmsDbContext db, Guid id, bool pinned)
    {
        var post = await db.Posts.SingleAsync(p => p.Id == id);
        post.IsPinned = pinned;
        await db.SaveChangesAsync();
    }

    private static async Task AssertPostPin(CmsDbContext db, Guid id, bool pinned, int version)
    {
        var saved = await db.Posts.AsNoTracking().SingleAsync(p => p.Id == id);
        Assert.Equal(pinned, saved.IsPinned);
        Assert.Equal(version, saved.Version);
    }
}
