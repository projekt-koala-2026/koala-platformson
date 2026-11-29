using koala.src.Modules.Core.Data;
using koala.src.Modules.Core.Dtos;
using koala.src.Modules.Core.Entities;
using koala.src.Modules.Core.Services;
using koala.src.Shared;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class TaskItemImageServiceTests
{
    private const string PrivatePath = "private-test-files";

    [Fact]
    public async Task UploadImage_SavesFileMetadataAndIncrementsTaskVersion()
    {
        await using var db = CoreTestDatabase.Create();
        var (_, subedition, task) = await AddTaskAsync(db);
        var files = new FakeTaskItemFileOperations();

        var returnedPath = await Service(db, files).UpsertTaskItemImageAsync(CoreTestDatabase.Admin(), subedition.EditionId,
            subedition.Id, task.Id, new TaskItemImageUpsertDto(ImageFile("question.png"), task.Version));

        Assert.Equal(Path.Combine(PrivatePath, $"{task.ImageId}.png"), returnedPath);
        Assert.NotNull(task.ImageId);
        Assert.Equal(".png", task.ImageType);
        Assert.Equal(2, task.Version);
        Assert.Contains(returnedPath, files.ExistingFiles);
        Assert.Single(files.Writes);
    }

    [Fact]
    public async Task ReplaceImage_KeepsImageIdMovesReplacementAndDeletesOldExtension()
    {
        await using var db = CoreTestDatabase.Create();
        var (_, subedition, task) = await AddTaskAsync(db);
        var existingId = Guid.NewGuid();
        task.ImageId = existingId;
        task.ImageType = ".jpg";
        await db.SaveChangesAsync();
        var files = new FakeTaskItemFileOperations();
        var oldPath = Path.Combine(PrivatePath, $"{existingId}.jpg");
        files.ExistingFiles.Add(oldPath);

        var returnedPath = await Service(db, files).UpsertTaskItemImageAsync(CoreTestDatabase.Admin(), subedition.EditionId,
            subedition.Id, task.Id, new TaskItemImageUpsertDto(ImageFile("replacement.png"), task.Version));

        Assert.Equal(existingId, task.ImageId);
        Assert.Equal(".png", task.ImageType);
        Assert.Equal(2, task.Version);
        Assert.Contains(files.Moves, move => move.Destination == returnedPath);
        Assert.DoesNotContain(oldPath, files.ExistingFiles);
        Assert.Contains(oldPath, files.Deletes);
    }

    [Fact]
    public async Task ReplaceImageWithSameExtension_OverwritesExistingPathWithoutDeletingIt()
    {
        await using var db = CoreTestDatabase.Create();
        var (_, subedition, task) = await AddTaskAsync(db);
        var imageId = Guid.NewGuid();
        task.ImageId = imageId;
        task.ImageType = ".png";
        await db.SaveChangesAsync();
        var files = new FakeTaskItemFileOperations();
        var imagePath = Path.Combine(PrivatePath, $"{imageId}.png");
        files.ExistingFiles.Add(imagePath);

        var returnedPath = await Service(db, files).UpsertTaskItemImageAsync(CoreTestDatabase.Admin(), subedition.EditionId,
            subedition.Id, task.Id, new TaskItemImageUpsertDto(ImageFile("new-content.png"), task.Version));

        Assert.Equal(imagePath, returnedPath);
        Assert.Equal(imageId, task.ImageId);
        Assert.Equal(".png", task.ImageType);
        Assert.Equal(2, task.Version);
        Assert.DoesNotContain(imagePath, files.Deletes);
        Assert.Contains(imagePath, files.ExistingFiles);
        Assert.Single(files.Moves);
    }



    [Fact]
    public async Task UploadImage_RejectsUnauthenticatedCallerBeforeTouchingFileSystem()
    {
        await using var db = CoreTestDatabase.Create();
        var (_, subedition, task) = await AddTaskAsync(db);
        var files = new FakeTaskItemFileOperations();

        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db, files).UpsertTaskItemImageAsync(
            null, subedition.EditionId, subedition.Id, task.Id, new TaskItemImageUpsertDto(ImageFile("x.png"), task.Version)));

        Assert.Equal(KoalaErrorCodes.Unauthenticated, error.ErrorCode);
        Assert.Empty(files.DirectoryCreations);
        Assert.Empty(files.Writes);
    }

    [Fact]
    public async Task UploadImage_RejectsNonAdminCallerBeforeTouchingFileSystem()
    {
        await using var db = CoreTestDatabase.Create();
        var (_, subedition, task) = await AddTaskAsync(db);
        var files = new FakeTaskItemFileOperations();

        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db, files).UpsertTaskItemImageAsync(
            CoreTestDatabase.Principal(RoleNames.NAME_ORGANIZATION_REVIEWER), subedition.EditionId, subedition.Id, task.Id,
            new TaskItemImageUpsertDto(ImageFile("x.png"), task.Version)));

        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
        Assert.Empty(files.DirectoryCreations);
        Assert.Empty(files.Writes);
    }

    [Fact]
    public async Task DeleteImage_RemovesPhysicalFileClearsMetadataAndIncrementsVersion()
    {
        await using var db = CoreTestDatabase.Create();
        var (_, subedition, task) = await AddTaskAsync(db);
        var imageId = Guid.NewGuid();
        task.ImageId = imageId;
        task.ImageType = ".png";
        await db.SaveChangesAsync();
        var files = new FakeTaskItemFileOperations();
        var path = Path.Combine(PrivatePath, $"{imageId}.png");
        files.ExistingFiles.Add(path);

        await Service(db, files).DeleteTaskItemImageAsync(CoreTestDatabase.Admin(), subedition.EditionId, subedition.Id, task.Id);

        Assert.Null(task.ImageId);
        Assert.Null(task.ImageType);
        Assert.Equal(2, task.Version);
        Assert.DoesNotContain(path, files.ExistingFiles);
        Assert.Contains(path, files.Deletes);
    }



    [Fact]
    public async Task DeleteImage_RejectsUnknownTask()
    {
        await using var db = CoreTestDatabase.Create();
        var (_, subedition, _) = await AddTaskAsync(db);

        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db, new FakeTaskItemFileOperations())
            .DeleteTaskItemImageAsync(CoreTestDatabase.Admin(), subedition.EditionId, subedition.Id, Guid.NewGuid()));

        Assert.Equal(KoalaErrorCodes.TaskNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task DeleteImage_RejectsUnauthenticatedCaller()
    {
        await using var db = CoreTestDatabase.Create();
        var (_, subedition, task) = await AddTaskAsync(db);
        var files = new FakeTaskItemFileOperations();

        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db, files)
            .DeleteTaskItemImageAsync(null, subedition.EditionId, subedition.Id, task.Id));

        Assert.Equal(KoalaErrorCodes.Unauthenticated, error.ErrorCode);
        Assert.Empty(files.Deletes);
    }

    [Fact]
    public async Task GetImage_ReturnsStoredFilePath()
    {
        await using var db = CoreTestDatabase.Create();
        var (_, subedition, task) = await AddTaskAsync(db);
        task.ImageId = Guid.NewGuid();
        task.ImageType = ".webp";
        await db.SaveChangesAsync();

        var path = await Service(db, new FakeTaskItemFileOperations()).GetTaskItemImageAsync(
            CoreTestDatabase.Principal(RoleNames.NAME_ORGANIZATION_REVIEWER), subedition.EditionId, subedition.Id, task.Id);

        Assert.Equal(Path.Combine(PrivatePath, $"{task.ImageId}.webp"), path);
    }

    [Fact]
    public async Task GetImage_RejectsTaskWithoutImageMetadata()
    {
        await using var db = CoreTestDatabase.Create();
        var (_, subedition, task) = await AddTaskAsync(db);

        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db, new FakeTaskItemFileOperations())
            .GetTaskItemImageAsync(CoreTestDatabase.Admin(), subedition.EditionId, subedition.Id, task.Id));

        Assert.Equal(KoalaErrorCodes.FileNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task GetImage_RejectsSubeditionFromDifferentEdition()
    {
        await using var db = CoreTestDatabase.Create();
        var (_, subedition, task) = await AddTaskAsync(db);
        task.ImageId = Guid.NewGuid();
        task.ImageType = ".png";
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db, new FakeTaskItemFileOperations())
            .GetTaskItemImageAsync(CoreTestDatabase.Admin(), Guid.NewGuid(), subedition.Id, task.Id));

        Assert.Equal(KoalaErrorCodes.SubEditionNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task GetImage_RejectsClosedSubedition()
    {
        await using var db = CoreTestDatabase.Create();
        var (_, subedition, task) = await AddTaskAsync(db);
        subedition.State = LifecycleStates.STATE_CLOSED;
        task.ImageId = Guid.NewGuid();
        task.ImageType = ".png";
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db, new FakeTaskItemFileOperations())
            .GetTaskItemImageAsync(CoreTestDatabase.Admin(), subedition.EditionId, subedition.Id, task.Id));

        Assert.Equal(KoalaErrorCodes.Conflict, error.ErrorCode);
    }

    [Fact]
    public async Task GetImage_RejectsUnauthenticatedCaller()
    {
        await using var db = CoreTestDatabase.Create();
        var (_, subedition, task) = await AddTaskAsync(db);

        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db, new FakeTaskItemFileOperations())
            .GetTaskItemImageAsync(null, subedition.EditionId, subedition.Id, task.Id));

        Assert.Equal(KoalaErrorCodes.Unauthenticated, error.ErrorCode);
    }

    [Fact]
    public async Task GetImage_RejectsCaptainOutsideAnswerWindow()
    {
        await using var db = CoreTestDatabase.Create();
        var (_, subedition, task) = await AddTaskAsync(db);
        subedition.AnswerOpen = DateTime.UtcNow.AddHours(2);
        subedition.AnswerClose = DateTime.UtcNow.AddHours(3);
        task.ImageId = Guid.NewGuid();
        task.ImageType = ".png";
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db, new FakeTaskItemFileOperations())
            .GetTaskItemImageAsync(CoreTestDatabase.Principal(RoleNames.NAME_TEAM_CAPTAIN), subedition.EditionId, subedition.Id, task.Id));

        Assert.Equal(KoalaErrorCodes.SubEditionNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task UploadImage_RejectsClosedEditionBeforeCreatingFiles()
    {
        await using var db = CoreTestDatabase.Create();
        var (edition, subedition, task) = await AddTaskAsync(db);
        edition.State = LifecycleStates.STATE_CLOSED;
        await db.SaveChangesAsync();
        var files = new FakeTaskItemFileOperations();

        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db, files).UpsertTaskItemImageAsync(
            CoreTestDatabase.Admin(), edition.Id, subedition.Id, task.Id,
            new TaskItemImageUpsertDto(ImageFile("blocked.png"), task.Version)));

        Assert.Equal(KoalaErrorCodes.Conflict, error.ErrorCode);
        Assert.Empty(files.DirectoryCreations);
        Assert.Empty(files.Writes);
    }

    [Fact]
    public async Task DeleteImage_ClearsMetadataWhenPhysicalFileIsAlreadyMissing()
    {
        await using var db = CoreTestDatabase.Create();
        var (_, subedition, task) = await AddTaskAsync(db);
        task.ImageId = Guid.NewGuid();
        task.ImageType = ".png";
        await db.SaveChangesAsync();
        var files = new FakeTaskItemFileOperations();

        await Service(db, files).DeleteTaskItemImageAsync(CoreTestDatabase.Admin(), subedition.EditionId, subedition.Id, task.Id);

        Assert.Null(task.ImageId);
        Assert.Null(task.ImageType);
        Assert.Equal(2, task.Version);
        Assert.Empty(files.Deletes);
    }

    [Fact]
    public async Task DeleteImage_MapsPhysicalDeleteFailureAndPreservesMetadata()
    {
        await using var db = CoreTestDatabase.Create();
        var (_, subedition, task) = await AddTaskAsync(db);
        var imageId = Guid.NewGuid();
        task.ImageId = imageId;
        task.ImageType = ".png";
        await db.SaveChangesAsync();
        var files = new FakeTaskItemFileOperations { ThrowOnDelete = true };
        files.ExistingFiles.Add(Path.Combine(PrivatePath, $"{imageId}.png"));

        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db, files)
            .DeleteTaskItemImageAsync(CoreTestDatabase.Admin(), subedition.EditionId, subedition.Id, task.Id));

        Assert.Equal(KoalaErrorCodes.FileNotFound, error.ErrorCode);
        Assert.Equal(imageId, task.ImageId);
        Assert.Equal(".png", task.ImageType);
        Assert.Equal(1, task.Version);
    }

    [Fact]
    public async Task UploadImage_MapsWriteFailureAndDoesNotPersistImageMetadata()
    {
        await using var db = CoreTestDatabase.Create();
        var (_, subedition, task) = await AddTaskAsync(db);
        var files = new FakeTaskItemFileOperations { ThrowOnWrite = true };

        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db, files).UpsertTaskItemImageAsync(
            CoreTestDatabase.Admin(), subedition.EditionId, subedition.Id, task.Id,
            new TaskItemImageUpsertDto(ImageFile("broken.png"), task.Version)));

        Assert.Equal(KoalaErrorCodes.FileCreationFailure, error.ErrorCode);
        Assert.Null(task.ImageId);
        Assert.Null(task.ImageType);
        Assert.Equal(1, task.Version);
    }

    [Fact]
    public async Task UploadImage_MapsDirectoryCreationFailureToKoalaError()
    {
        await using var db = CoreTestDatabase.Create();
        var (_, subedition, task) = await AddTaskAsync(db);
        var files = new FakeTaskItemFileOperations { ThrowOnCreateDirectory = true };

        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db, files).UpsertTaskItemImageAsync(
            CoreTestDatabase.Admin(), subedition.EditionId, subedition.Id, task.Id,
            new TaskItemImageUpsertDto(ImageFile("question.png"), task.Version)));

        Assert.Equal(KoalaErrorCodes.FolderCreationFailure, error.ErrorCode);
        Assert.Empty(files.Writes);
    }

    private static EditionService Service(CoreDbContext db, FakeTaskItemFileOperations files) =>
        new(db, null!, PrivatePath, files);

    private static IFormFile ImageFile(string name)
    {
        var stream = new MemoryStream([1, 2, 3]);
        return new FormFile(stream, 0, stream.Length, "File", name);
    }

    private static async Task<(Edition Edition, SubEdition Subedition, TaskItem Task)> AddTaskAsync(CoreDbContext db)
    {
        var edition = CoreTestDatabase.Edition();
        var opensAt = DateTime.UtcNow.AddDays(-1);
        var subedition = new SubEdition
        {
            Id = Guid.NewGuid(), EditionId = edition.Id, Edition = edition, Name = "Image test round",
            State = LifecycleStates.STATE_INACTIVE, AnswerOpen = opensAt, AnswerClose = opensAt.AddDays(2),
            CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
        };
        var task = new TaskItem
        {
            Id = Guid.NewGuid(), SubEditionId = subedition.Id, SubEdition = subedition, Name = "Image test task",
            Tier = CompetitionTiers.TIER_1, ContentJson = "{}", CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow, Version = 1
        };
        subedition.TaskItems.Add(task);
        db.SubEditions.Add(subedition);
        await db.SaveChangesAsync();
        return (edition, subedition, task);
    }

    private sealed class FakeTaskItemFileOperations : ITaskItemFileOperations
    {
        public HashSet<string> ExistingFiles { get; } = [];
        public List<string> DirectoryCreations { get; } = [];
        public List<string> Deletes { get; } = [];
        public List<(string Source, string Destination)> Moves { get; } = [];
        public List<string> Writes { get; } = [];
        public bool ThrowOnCreateDirectory { get; init; }
        public bool ThrowOnWrite { get; init; }
        public bool ThrowOnDelete { get; init; }

        public void CreateDirectory(string path)
        {
            if (ThrowOnCreateDirectory) throw new IOException("Disk unavailable");
            DirectoryCreations.Add(path);
        }

        public void Move(string source_path, string destination_path, bool overwrite)
        {
            Moves.Add((source_path, destination_path));
            ExistingFiles.Remove(source_path);
            ExistingFiles.Add(destination_path);
        }

        public Task WriteAsync(string path, IFormFile file, bool overwrite)
        {
            if (ThrowOnWrite) throw new IOException("Disk is full");
            Writes.Add(path);
            ExistingFiles.Add(path);
            return Task.CompletedTask;
        }

        public Task<byte[]> ReadAllBytesAsync(string path) => Task.FromResult(Array.Empty<byte>());
        public bool Exists(string path) => ExistingFiles.Contains(path);

        public void Delete(string path)
        {
            if (ThrowOnDelete) throw new IOException("File is locked");
            Deletes.Add(path);
            ExistingFiles.Remove(path);
        }
    }
}
