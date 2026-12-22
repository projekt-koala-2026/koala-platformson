using koala.src.Modules.Cms.Data;
using koala.src.Modules.Cms.Dtos;
using koala.src.Modules.Cms.Entities;
using koala.src.Modules.Cms.Services;
using koala.src.Shared;
using koala.src.Shared.Account;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Moq;
using Xunit;
using static koala.src.Modules.Cms.Tests.UnitTests.TestDataSeeder;
using static koala.src.Shared.RoleNames;

namespace koala.src.Modules.Cms.Tests.UnitTests;

public class EditorialConcurrencyTests
{
    public enum EditorialEdit { Post, DeletePost, Sponsor, Koalicjant, StaticPage }

    [Theory]
    [InlineData(EditorialEdit.Post, NAME_ORGANIZATION_ADMIN)]
    [InlineData(EditorialEdit.Post, NAME_ORGANIZATION_EDITOR)]
    [InlineData(EditorialEdit.DeletePost, NAME_ORGANIZATION_EDITOR)]
    [InlineData(EditorialEdit.Sponsor, NAME_ORGANIZATION_ADMIN)]
    [InlineData(EditorialEdit.Sponsor, NAME_ORGANIZATION_EDITOR)]
    [InlineData(EditorialEdit.Koalicjant, NAME_ORGANIZATION_ADMIN)]
    [InlineData(EditorialEdit.Koalicjant, NAME_ORGANIZATION_EDITOR)]
    [InlineData(EditorialEdit.StaticPage, NAME_ORGANIZATION_EDITOR)]
    public async Task EditsRejectAConcurrentWriteAndLeaveTheWinningContentIntact(EditorialEdit operation, string role)
    {
        const string winning = "{\"body\":\"concurrent update\"}";
        const string losing = "{\"body\":\"my update\"}";
        await using var db = await CmsTestDatabase.CreateSeededAsync();
        var caller = CmsTestPrincipal.Authenticated(roles: [role]);
        var core = CmsTestMocks.Edition(EDITION_ID_1, LifecycleStates.STATE_ACTIVE);
        var (type, id) = operation switch
        {
            EditorialEdit.Post or EditorialEdit.DeletePost => (typeof(Post), ID_POST_1),
            EditorialEdit.Sponsor => (typeof(Sponsor), ID_SPONSOR_1),
            EditorialEdit.Koalicjant => (typeof(Koalicjant), USER_ID_1),
            EditorialEdit.StaticPage => (typeof(StaticPage), Guid.Parse(CmsDbContext.static_id_guid_page_home)),
            _ => throw new ArgumentOutOfRangeException(nameof(operation))
        };
        var stale = await db.FindAsync(type, id);
        Assert.NotNull(stale);
        Assert.Equal(VERSION, db.Entry(stale).Property(nameof(Post.Version)).CurrentValue);

        await using var writer = new CmsDbContext((DbContextOptions<CmsDbContext>)db.GetService<IDbContextOptions>());
        var current = await writer.FindAsync(type, id);
        Assert.NotNull(current);
        writer.Entry(current).Property(nameof(Post.ContentJson)).CurrentValue = winning;
        writer.Entry(current).Property(nameof(Post.Version)).CurrentValue = VERSION + 1;
        await writer.SaveChangesAsync();

        Task Edit() => operation switch
        {
            EditorialEdit.Post => new PostService(db, core.Object)
                .UpdatePostAsync(caller, id, new UpdatePostRequestDto(EDITION_ID_1, "Stale edit", losing, true, VERSION)),
            EditorialEdit.DeletePost => new PostService(db, core.Object).DeletePostAsync(caller, id),
            EditorialEdit.Sponsor => new SponsorService(db)
                .UpdateSponsorAsync(caller, id, new UpdateSponsorRequestDto("Stale edit", losing, true, VERSION)),
            EditorialEdit.Koalicjant => new KoalicjantService(db, Mock.Of<IAccountModule>(MockBehavior.Strict))
                .UpdateKoalicjantAsync(caller, id, new UpsertKoalicjantRequestDto("Stale", "Edit", losing, true)),
            EditorialEdit.StaticPage => new StaticPageService(db)
                .UpdateStaticPagesAsync(caller, id, new UpdateStaticPageRequestDto(losing, VERSION)),
            _ => throw new ArgumentOutOfRangeException(nameof(operation))
        };

        var error = await Assert.ThrowsAsync<KoalaException>(Edit);

        Assert.Equal(KoalaErrorCodes.ResourceVersionConflict, error.ErrorCode);
        writer.ChangeTracker.Clear();
        var stored = await writer.FindAsync(type, id);
        Assert.NotNull(stored);
        Assert.Equal(winning, writer.Entry(stored).Property(nameof(Post.ContentJson)).CurrentValue);
        Assert.Equal(VERSION + 1, writer.Entry(stored).Property(nameof(Post.Version)).CurrentValue);
    }
}
