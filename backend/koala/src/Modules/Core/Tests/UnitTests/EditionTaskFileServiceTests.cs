using koala.src.Modules.Core.Data;
using koala.src.Modules.Core.Dtos;
using koala.src.Modules.Core.Entities;
using koala.src.Modules.Core.Services;
using koala.src.Shared;
using Microsoft.AspNetCore.Http;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class EditionTaskFileServiceTests
{
    private const string PrivatePath = "private-test-files";

    [Fact]
    public async Task UploadPdf_SavesEditionMetadataWindowAndVersion()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = await SeedAsync(db);
        var files = new CoreFileOperations();
        var request = Request(edition);
        var path = await Service(db, files).UpsertEditionTaskFileAsync(CoreTestDatabase.Admin(), edition.Id, request);
        Assert.NotNull(edition.TaskFileId);
        Assert.Equal(".pdf", edition.TaskFileExtension);
        Assert.Equal(request.WindowOpen, edition.TaskPdfFileOpen);
        Assert.Equal(request.WindowClose, edition.TaskPdfFileClose);
        Assert.Equal(2, edition.Version);
        Assert.Equal(Path.Combine(PrivatePath, $"{edition.TaskFileId}.pdf"), path);
        Assert.Equal(path, Assert.Single(files.Writes));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task EditorCanReplaceExistingPdfWithoutChangingItsViewingWindow(bool withFile)
    {
        await using var db = CoreTestDatabase.Create();
        var edition = await SeedAsync(db, withFile);
        var files = new CoreFileOperations();
        var service = Service(db, files);
        var editor = CoreTestDatabase.Principal(RoleNames.NAME_ORGANIZATION_EDITOR);
        var originalWindow = (edition.TaskPdfFileOpen, edition.TaskPdfFileClose);

        if (withFile)
        {
            var path = await service.UpsertEditionTaskFileAsync(editor, edition.Id, Request(edition));
            Assert.Equal(path, Assert.Single(files.Moves).Destination);
            Assert.Equal(2, edition.Version);
        }
        else
        {
            var error = await Assert.ThrowsAsync<KoalaException>(() => service.UpsertEditionTaskFileAsync(editor, edition.Id, Request(edition)));
            Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
            Assert.Empty(files.Writes);
        }

        Assert.Equal(originalWindow, (edition.TaskPdfFileOpen, edition.TaskPdfFileClose));
    }

    [Theory]
    [InlineData(".pdf")]
    [InlineData(".PDF")]
    public async Task ReplacePdf_KeepsIdStagesReplacementAndMovesToFinalPath(string extension)
    {
        await using var db = CoreTestDatabase.Create();
        var edition = await SeedAsync(db, withFile: true);
        var id = edition.TaskFileId;
        var files = new CoreFileOperations();
        files.ExistingFiles.Add(Path.Combine(PrivatePath, $"{id}.pdf"));
        var path = await Service(db, files).UpsertEditionTaskFileAsync(CoreTestDatabase.Admin(), edition.Id, Request(edition, "tasks" + extension));
        Assert.Equal(id, edition.TaskFileId);
        Assert.Equal(2, edition.Version);
        Assert.EndsWith(".tmp", Assert.Single(files.Writes));
        Assert.Equal(path, Assert.Single(files.Moves).Destination);
        Assert.Empty(files.Deletes);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task DeletePdf_ClearsMetadataWhetherOrNotPhysicalFileExists(bool exists)
    {
        await using var db = CoreTestDatabase.Create();
        var edition = await SeedAsync(db, withFile: true);
        var files = new CoreFileOperations();
        var path = Path.Combine(PrivatePath, $"{edition.TaskFileId}.pdf");
        if (exists) files.ExistingFiles.Add(path);
        await Service(db, files).DeleteEditionTaskFileAsync(CoreTestDatabase.Admin(), edition.Id);
        Assert.Null(edition.TaskFileId);
        Assert.Null(edition.TaskFileExtension);
        Assert.Equal(exists ? 1 : 0, files.Deletes.Count);
    }

    [Fact]
    public async Task DeletePdf_PhysicalDeleteFailureKeepsMetadata()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = await SeedAsync(db, withFile: true);
        var id = edition.TaskFileId;
        var files = new CoreFileOperations { ThrowOnDelete = true };
        files.ExistingFiles.Add(Path.Combine(PrivatePath, $"{id}.pdf"));
        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db, files).DeleteEditionTaskFileAsync(CoreTestDatabase.Admin(), edition.Id));
        Assert.Equal(KoalaErrorCodes.FileNotFound, error.ErrorCode);
        Assert.Equal(id, edition.TaskFileId);
    }

    [Theory]
    [InlineData(RoleNames.NAME_ORGANIZATION_ADMIN)]
    [InlineData(RoleNames.NAME_ORGANIZATION_EDITOR)]
    [InlineData(RoleNames.NAME_ORGANIZATION_REVIEWER)]
    public async Task GetPdf_OrganizationRolesCanReadOutsideParticipantWindow(string role)
    {
        await using var db = CoreTestDatabase.Create();
        var edition = await SeedAsync(db, withFile: true);
        edition.TaskPdfFileClose = DateTime.UtcNow.AddDays(-1);
        await db.SaveChangesAsync();
        var path = await Service(db, new()).GetEditionTaskFileAsync(CoreTestDatabase.Principal(role), edition.Id);
        Assert.Equal(Path.Combine(PrivatePath, $"{edition.TaskFileId}.pdf"), path);
    }

    [Theory]
    [InlineData(-3, -2)]
    [InlineData(2, 3)]
    public async Task GetPdf_CaptainCannotReadOutsideViewingWindow(int open, int close)
    {
        await using var db = CoreTestDatabase.Create();
        var edition = await SeedAsync(db, withFile: true);
        edition.TaskPdfFileOpen = DateTime.UtcNow.AddDays(open);
        edition.TaskPdfFileClose = DateTime.UtcNow.AddDays(close);
        await db.SaveChangesAsync();
        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db, new()).GetEditionTaskFileAsync(CoreTestDatabase.Principal(RoleNames.NAME_TEAM_CAPTAIN), edition.Id));
        Assert.Equal(KoalaErrorCodes.EditionNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task GetPdf_CaptainCanReadDuringWindow()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = await SeedAsync(db, withFile: true);
        var path = await Service(db, new()).GetEditionTaskFileAsync(CoreTestDatabase.Principal(RoleNames.NAME_TEAM_CAPTAIN), edition.Id);
        Assert.Equal(Path.Combine(PrivatePath, $"{edition.TaskFileId}.pdf"), path);
    }

    [Fact]
    public async Task GetPdf_RejectsMissingFileMetadata()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = await SeedAsync(db);
        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db, new()).GetEditionTaskFileAsync(CoreTestDatabase.Admin(), edition.Id));
        Assert.Equal(KoalaErrorCodes.FileNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task UpdatePdfWindow_PreservesFileAndUpdatesWindow()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = await SeedAsync(db, withFile: true);
        var id = edition.TaskFileId;
        var request = new EditionTaskFileUpserTimeWindoDto(DateTime.UtcNow.AddDays(1), DateTime.UtcNow.AddDays(4));
        var result = await Service(db, new()).UpsertEditionTaskFileTimeWindowAsync(CoreTestDatabase.Admin(), edition.Id, request);
        Assert.Equal(id, edition.TaskFileId);
        Assert.Equal(request.WindowOpen, result.TaskFileTimeWindowOpen);
        Assert.Equal(request.WindowClose, result.TaskFileTimeWindowClose);
        Assert.Equal(2, result.Version);
    }

    [Theory]
    [InlineData("directory", KoalaErrorCodes.FolderCreationFailure)]
    [InlineData("write", KoalaErrorCodes.FileCreationFailure)]
    public async Task UploadPdf_MapsStorageFailuresWithoutPersistingFile(string failure, string code)
    {
        await using var db = CoreTestDatabase.Create();
        var edition = await SeedAsync(db);
        var files = new CoreFileOperations { ThrowOnCreateDirectory = failure == "directory", ThrowOnWrite = failure == "write" };
        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db, files).UpsertEditionTaskFileAsync(CoreTestDatabase.Admin(), edition.Id, Request(edition)));
        Assert.Equal(code, error.ErrorCode);
        Assert.Null(edition.TaskFileId);
    }

    private static EditionService Service(CoreDbContext db, CoreFileOperations files) => new(db, null!, PrivatePath, files);

    private static EditionTaskFileUpserDto Request(Edition edition, string fileName = "tasks.pdf") => new(
        DateTime.UtcNow.AddDays(-1), DateTime.UtcNow.AddDays(2),
        new FormFile(new MemoryStream([1, 2, 3]), 0, 3, "File", fileName)
        {
            Headers = new HeaderDictionary(), ContentType = "application/pdf"
        }, edition.Version);

    private static async Task<Edition> SeedAsync(CoreDbContext db, bool withFile = false)
    {
        var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_ACTIVE);
        if (withFile) { edition.TaskFileId = Guid.NewGuid(); edition.TaskFileExtension = ".pdf"; }
        edition.TaskPdfFileOpen = DateTime.UtcNow.AddDays(-1);
        edition.TaskPdfFileClose = DateTime.UtcNow.AddDays(1);
        db.Editions.Add(edition);
        await db.SaveChangesAsync();
        return edition;
    }
}
