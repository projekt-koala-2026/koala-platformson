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

        [Theory]
        [InlineData(-1)]
        [InlineData(0)]
        [InlineData(1)]
        [InlineData(3)]
        [InlineData(5)]
        public async Task UploadImage_RejectsVersionWhenItDoesNotMatchBeforeTouchingFileSystem(int requestVersion)
        {
            await using var db = CoreTestDatabase.Create();
            var (_, subedition, task) = await AddTaskAsync(db);
            task.Version = 4;
            await db.SaveChangesAsync();
            var files = new FakeTaskItemFileOperations();

            var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db, files).UpsertTaskItemImageAsync(
                CoreTestDatabase.Admin(), subedition.EditionId, subedition.Id, task.Id,
                new TaskItemImageUpsertDto(ImageFile("question.png"), requestVersion)));

            Assert.Equal(KoalaErrorCodes.ResourceVersionConflict, error.ErrorCode);
            Assert.Empty(files.DirectoryCreations);
            Assert.Empty(files.Writes);
        }

        [Fact]
        public async Task DeleteImage_RejectsIncompleteImageMetadata()
        {
            await using var db = CoreTestDatabase.Create();
            var (_, subedition, task) = await AddTaskAsync(db);
            task.ImageId = Guid.NewGuid();
            task.ImageType = null;
            await db.SaveChangesAsync();

            var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db, new FakeTaskItemFileOperations())
                .DeleteTaskItemImageAsync(CoreTestDatabase.Admin(), subedition.EditionId, subedition.Id, task.Id));

            Assert.Equal(KoalaErrorCodes.FileNotFound, error.ErrorCode);
        }

        [Fact]
        public async Task DeleteImage_RejectsImageTypeWithoutImageId()
        {
            await using var db = CoreTestDatabase.Create();
            var (_, subedition, task) = await AddTaskAsync(db);
            task.ImageType = ".png";
            await db.SaveChangesAsync();

            var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db, new FakeTaskItemFileOperations())
                .DeleteTaskItemImageAsync(CoreTestDatabase.Admin(), subedition.EditionId, subedition.Id, task.Id));

            Assert.Equal(KoalaErrorCodes.FileNotFound, error.ErrorCode);
            Assert.Null(task.ImageId);
            Assert.Equal(".png", task.ImageType);
            Assert.Equal(1, task.Version);
        }
}
