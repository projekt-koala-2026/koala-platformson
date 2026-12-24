using koala.src.Modules.Core.Data;
using koala.src.Shared;
using Microsoft.EntityFrameworkCore;
using Xunit;
using static koala.src.Shared.RoleNames;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class EditionTaskFileServiceTests
{
    [Theory]
    [InlineData("upload", null, KoalaErrorCodes.Unauthenticated)]
    [InlineData("delete", null, KoalaErrorCodes.Unauthenticated)]
    [InlineData("window", null, KoalaErrorCodes.Unauthenticated)]
    [InlineData("upload", NAME_ORGANIZATION_REVIEWER, KoalaErrorCodes.Forbidden)]
    [InlineData("delete", NAME_ORGANIZATION_REVIEWER, KoalaErrorCodes.Forbidden)]
    [InlineData("window", NAME_ORGANIZATION_REVIEWER, KoalaErrorCodes.Forbidden)]
    [InlineData("upload", NAME_ORGANIZATION_RODO_MODERATOR, KoalaErrorCodes.Forbidden)]
    [InlineData("delete", NAME_ORGANIZATION_RODO_MODERATOR, KoalaErrorCodes.Forbidden)]
    [InlineData("window", NAME_ORGANIZATION_RODO_MODERATOR, KoalaErrorCodes.Forbidden)]
    [InlineData("upload", NAME_TEAM_CAPTAIN, KoalaErrorCodes.Forbidden)]
    [InlineData("delete", NAME_TEAM_CAPTAIN, KoalaErrorCodes.Forbidden)]
    [InlineData("window", NAME_TEAM_CAPTAIN, KoalaErrorCodes.Forbidden)]
    [InlineData("upload", NAME_TEAM_GUARDIAN, KoalaErrorCodes.Forbidden)]
    [InlineData("delete", NAME_TEAM_GUARDIAN, KoalaErrorCodes.Forbidden)]
    [InlineData("window", NAME_TEAM_GUARDIAN, KoalaErrorCodes.Forbidden)]
    [InlineData("upload", NAME_ORGANIZATION_ADMIN, KoalaErrorCodes.EditionNotFound)]
    [InlineData("delete", NAME_ORGANIZATION_ADMIN, KoalaErrorCodes.Etap1SeriesNotFound)]
    [InlineData("window", NAME_ORGANIZATION_ADMIN, KoalaErrorCodes.EditionNotFound)]
    public async Task PdfMutations_CheckRoleAndEditionBeforeAccessingStorage(string operation, string? role, string expected)
    {
        await using var db = CoreTestDatabase.Create();
        var existing = await SeedAsync(db, withFile: true);
        var files = new CoreFileOperations();
        var service = Service(db, files);
        var caller = role is null ? null : CoreTestDatabase.Principal(role);
        var target = role == NAME_ORGANIZATION_ADMIN ? Guid.Empty : existing.Id;
        var upload = Request(existing);

        Task Change() => operation switch
        {
            "upload" => service.UpsertEditionTaskFileAsync(caller, target, upload),
            "delete" => service.DeleteEditionTaskFileAsync(caller, target),
            "window" => service.UpsertEditionTaskFileTimeWindowAsync(caller, target, new(upload.WindowOpen, upload.WindowClose)),
            _ => throw new ArgumentOutOfRangeException(nameof(operation))
        };

        var error = await Assert.ThrowsAsync<KoalaException>(Change);

        Assert.Equal(expected, error.ErrorCode);
        Assert.Empty(files.DirectoryCreations);
        Assert.Empty(files.Writes);
        Assert.Empty(files.Deletes);
        Assert.Empty(files.Moves);
        Assert.Equal(1, (await db.Editions.AsNoTracking().SingleAsync()).Version);
    }

    [Theory]
    [InlineData(NAME_ORGANIZATION_ADMIN)]
    [InlineData(NAME_ORGANIZATION_REVIEWER)]
    [InlineData(NAME_TEAM_CAPTAIN)]
    public async Task GetPdf_RejectsClosedEditionEvenDuringViewingWindow(string role)
    {
        await using var db = CoreTestDatabase.Create();
        var edition = await SeedAsync(db, withFile: true);
        edition.State = LifecycleStates.STATE_CLOSED;
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db, new())
            .GetEditionTaskFileAsync(CoreTestDatabase.Principal(role), edition.Id));

        Assert.Equal(KoalaErrorCodes.Conflict, error.ErrorCode);
    }

    [Fact]
    public async Task DeletePdf_ExistingEditionWithoutAFileDoesNotChangeMetadata()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = await SeedAsync(db);
        var files = new CoreFileOperations();

        var error = await Assert.ThrowsAsync<KoalaException>(() =>
            Service(db, files).DeleteEditionTaskFileAsync(CoreTestDatabase.Admin(), edition.Id));

        Assert.Equal(KoalaErrorCodes.FileNotFound, error.ErrorCode);
        Assert.Empty(files.Deletes);
        Assert.Equal(1, (await db.Editions.AsNoTracking().SingleAsync()).Version);
    }

    [Theory]
    [InlineData(false, false)]
    [InlineData(false, true)]
    [InlineData(true, false)]
    [InlineData(true, true)]
    public async Task UploadPdf_DatabaseFailurePreservesExistingMetadataAndAttemptsToCleanOnlyNewBytes(bool replace, bool cleanupFails)
    {
        var options = new DbContextOptionsBuilder<CoreDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
        await using var db = new SaveFailingCoreContext(options);
        var edition = await SeedAsync(db, withFile: replace);
        var (originalId, originalExtension, originalVersion) = (edition.TaskFileId, edition.TaskFileExtension, edition.Version);
        var files = new CoreFileOperations { ThrowOnDelete = cleanupFails };
        var originalPath = Path.Combine(PrivatePath, $"{originalId}{originalExtension}");
        if (replace)
            files.ExistingFiles.Add(originalPath);
        db.FailSave = true;

        var error = await Assert.ThrowsAsync<KoalaException>(() =>
            Service(db, files).UpsertEditionTaskFileAsync(CoreTestDatabase.Admin(), edition.Id, Request(edition, "replacement.PDF")));

        Assert.Equal(KoalaErrorCodes.DatabaseError, error.ErrorCode);
        var newPath = Assert.Single(files.Writes);
        Assert.Empty(files.Moves);
        if (cleanupFails)
            Assert.Contains(newPath, files.ExistingFiles);
        else
            Assert.Equal(newPath, Assert.Single(files.Deletes));
        if (replace)
            Assert.Contains(originalPath, files.ExistingFiles);
        var persisted = await db.Editions.AsNoTracking().SingleAsync();
        Assert.Equal((originalId, originalExtension, originalVersion), (persisted.TaskFileId, persisted.TaskFileExtension, persisted.Version));
    }

    [Fact]
    public async Task ReplacePdf_StagingFailureLeavesTheOriginalFileAndVersion()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = await SeedAsync(db, withFile: true);
        var originalPath = Path.Combine(PrivatePath, $"{edition.TaskFileId}{edition.TaskFileExtension}");
        var files = new CoreFileOperations { ThrowOnWrite = true };
        files.ExistingFiles.Add(originalPath);

        var error = await Assert.ThrowsAsync<KoalaException>(() =>
            Service(db, files).UpsertEditionTaskFileAsync(CoreTestDatabase.Admin(), edition.Id, Request(edition)));

        Assert.Equal(KoalaErrorCodes.FileCreationFailure, error.ErrorCode);
        Assert.Equal(originalPath, Assert.Single(files.ExistingFiles));
        Assert.Empty(files.Moves);
        Assert.Equal(1, (await db.Editions.AsNoTracking().SingleAsync()).Version);
    }

    private sealed class SaveFailingCoreContext(DbContextOptions<CoreDbContext> options) : CoreDbContext(options)
    {
        public bool FailSave { get; set; }

        public override Task<int> SaveChangesAsync(CancellationToken cancellationToken = default) =>
            FailSave ? Task.FromException<int>(new InvalidOperationException("Database write failed"))
                : base.SaveChangesAsync(cancellationToken);
    }
}
