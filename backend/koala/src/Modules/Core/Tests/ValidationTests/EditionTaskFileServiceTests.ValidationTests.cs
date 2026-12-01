using koala.src.Modules.Core.Dtos;
using koala.src.Modules.Core.Services;
using koala.src.Modules.Core.Tests.UnitTests;
using koala.src.Shared;
using Microsoft.AspNetCore.Http;
using Xunit;

namespace koala.src.Modules.Core.Tests.ValidationTests;

public class EditionTaskFileValidationTests
{
    [Theory]
    [InlineData(-1)]
    [InlineData(0)]
    [InlineData(1)]
    [InlineData(3)]
    public async Task UploadPdf_RejectsStaleVersionWithoutWritingOrMovingFile(int version)
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition(version: 2);
        db.Editions.Add(edition);
        await db.SaveChangesAsync();
        var files = new CoreFileOperations();
        var file = new FormFile(new MemoryStream([1]), 0, 1, "File", "tasks.pdf");
        var error = await Assert.ThrowsAsync<KoalaException>(() => new EditionService(db, null!, "private-test-files", files)
            .UpsertEditionTaskFileAsync(CoreTestDatabase.Admin(), edition.Id, new(DateTime.UtcNow, DateTime.UtcNow.AddDays(1), file, version)));
        Assert.Equal(KoalaErrorCodes.ResourceVersionConflict, error.ErrorCode);
        Assert.Empty(files.Writes);
        Assert.Empty(files.Moves);
        Assert.Null(edition.TaskFileId);
        Assert.Equal(2, edition.Version);
    }

    [Theory]
    [InlineData("upload")]
    [InlineData("delete")]
    [InlineData("window")]
    public async Task PdfMutations_RejectClosedEdition(string operation)
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_CLOSED);
        db.Editions.Add(edition);
        await db.SaveChangesAsync();
        var files = new CoreFileOperations();
        var service = new EditionService(db, null!, "private-test-files", files);
        var error = await Assert.ThrowsAsync<KoalaException>(() => operation switch
        {
            "upload" => service.UpsertEditionTaskFileAsync(CoreTestDatabase.Admin(), edition.Id, new(DateTime.UtcNow, DateTime.UtcNow.AddDays(1), new FormFile(Stream.Null, 0, 0, "File", "tasks.pdf"), edition.Version)),
            "delete" => service.DeleteEditionTaskFileAsync(CoreTestDatabase.Admin(), edition.Id),
            _ => service.UpsertEditionTaskFileTimeWindowAsync(CoreTestDatabase.Admin(), edition.Id, new(DateTime.UtcNow, DateTime.UtcNow.AddDays(1)))
        });
        Assert.Equal(KoalaErrorCodes.Conflict, error.ErrorCode);
        Assert.Empty(files.Writes);
        Assert.Empty(files.Deletes);
    }

    [Fact]
    public async Task UpdatePdfWindow_RequiresExistingPdf()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        db.Editions.Add(edition);
        await db.SaveChangesAsync();
        var error = await Assert.ThrowsAsync<KoalaException>(() => new EditionService(db, null!, "private-test-files", new CoreFileOperations())
            .UpsertEditionTaskFileTimeWindowAsync(CoreTestDatabase.Admin(), edition.Id, new(DateTime.UtcNow, DateTime.UtcNow.AddDays(1))));
        Assert.Equal(KoalaErrorCodes.Conflict, error.ErrorCode);
    }
}
