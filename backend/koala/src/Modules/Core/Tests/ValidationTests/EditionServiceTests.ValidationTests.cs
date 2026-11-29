using koala.src.Modules.Core.Dtos;
using koala.src.Modules.Core.Services;
using koala.src.Modules.Core.Entities;
using koala.src.Shared;
using koala.src.Shared.Account;
using Moq;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class EditionServiceTests
{

        [Fact]
        public async Task CreateEdition_RejectsInvalidRegistrationWindow()
        {
            await using var db = CoreTestDatabase.Create();
            var now = DateTime.UtcNow;
            var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).CreateEditionAsync(CoreTestDatabase.Admin(),
                new EditionCreateDto("New", now, now)));
            Assert.Equal(KoalaErrorCodes.BadRequest, error.ErrorCode);
        }

        [Fact]
        public async Task CreateEdition_RejectsReversedRegistrationWindow()
        {
            await using var db = CoreTestDatabase.Create();
            var close = DateTime.UtcNow;

            var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).CreateEditionAsync(CoreTestDatabase.Admin(),
                new EditionCreateDto("New", close.AddDays(1), close)));

            Assert.Equal(KoalaErrorCodes.BadRequest, error.ErrorCode);
            Assert.Empty(db.Editions);
        }

        [Fact]
        public async Task CreateEdition_RejectsDuplicateName()
        {
            await using var db = CoreTestDatabase.Create();
            db.Editions.Add(CoreTestDatabase.Edition(name: "Existing"));
            await db.SaveChangesAsync();
            var now = DateTime.UtcNow;

            var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).CreateEditionAsync(CoreTestDatabase.Admin(),
                new EditionCreateDto("Existing", now.AddDays(1), now.AddDays(2))));

            Assert.Equal(KoalaErrorCodes.EditionAlreadyExists, error.ErrorCode);
            Assert.Single(db.Editions);
        }

        [Theory]
        [InlineData(-1)]
        [InlineData(0)]
        [InlineData(1)]
        [InlineData(3)]
        public async Task UpdateEdition_RejectsVersionWhenItDoesNotMatch(int requestVersion)
        {
            await using var db = CoreTestDatabase.Create();
            var edition = CoreTestDatabase.Edition(version: 2);
            db.Editions.Add(edition);
            await db.SaveChangesAsync();

            var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).UpdateEditionAsync(CoreTestDatabase.Admin(), edition.Id,
                new EditionUpdateDto("Renamed", DateTime.UtcNow.AddDays(1), DateTime.UtcNow.AddDays(2), requestVersion)));

            Assert.Equal(KoalaErrorCodes.ResourceVersionConflict, error.ErrorCode);
            Assert.Equal("Test edition", edition.Name);
        }

        [Theory]
        [InlineData(0)]
        [InlineData(-1)]
        public async Task UpdateEdition_RejectsInvalidRegistrationWindow(int minutesBetween)
        {
            await using var db = CoreTestDatabase.Create();
            var edition = CoreTestDatabase.Edition();
            db.Editions.Add(edition);
            await db.SaveChangesAsync();
            var opensAt = DateTime.UtcNow.AddDays(1);

            var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).UpdateEditionAsync(CoreTestDatabase.Admin(), edition.Id,
                new EditionUpdateDto("Renamed", opensAt, opensAt.AddMinutes(minutesBetween), edition.Version)));

            Assert.Equal(KoalaErrorCodes.BadRequest, error.ErrorCode);
            Assert.Equal("Test edition", edition.Name);
        }

        [Fact]
        public async Task UpdateEdition_RejectsNameUsedByAnotherEdition()
        {
            await using var db = CoreTestDatabase.Create();
            var first = CoreTestDatabase.Edition(name: "First");
            db.Editions.AddRange(first, CoreTestDatabase.Edition(name: "Second"));
            await db.SaveChangesAsync();
            var open = DateTime.UtcNow.AddDays(1);

            var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).UpdateEditionAsync(CoreTestDatabase.Admin(), first.Id,
                new EditionUpdateDto("Second", open, open.AddDays(1), first.Version)));

            Assert.Equal(KoalaErrorCodes.EditionAlreadyExists, error.ErrorCode);
        }

        [Theory]
        [InlineData("NOT_A_STATE")]
        [InlineData("active")]
        [InlineData("ACTIVE ")]
        public async Task GetEditions_RejectsUnknownStateFilter(string state)
        {
            await using var db = CoreTestDatabase.Create();

            var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).GetEditionsAsync(null, new PageQueryDto(),
                new EditionQueryDto { States = [state] }));

            Assert.Equal(KoalaErrorCodes.EditionInvalidStates, error.ErrorCode);
        }

        [Theory]
        [InlineData(0)]
        [InlineData(-1)]
        public async Task CreateSubEdition_RejectsInvalidAnswerWindow(int minutesBetween)
        {
            await using var db = CoreTestDatabase.Create();
            var edition = CoreTestDatabase.Edition();
            db.Editions.Add(edition);
            await db.SaveChangesAsync();
            var opensAt = DateTime.UtcNow.AddDays(1);

            var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).CreateSubEditionAsync(CoreTestDatabase.Admin(), edition.Id,
                new SubEditionCreateDto("Round one", opensAt, opensAt.AddMinutes(minutesBetween))));

            Assert.Equal(KoalaErrorCodes.BadRequest, error.ErrorCode);
        }

        [Fact]
        public async Task CreateSubEdition_RejectsDuplicateNameWithinEdition()
        {
            await using var db = CoreTestDatabase.Create();
            var edition = CoreTestDatabase.Edition();
            db.SubEditions.Add(NewSubedition(edition, "Round one"));
            await db.SaveChangesAsync();
            var open = DateTime.UtcNow.AddDays(1);

            var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).CreateSubEditionAsync(CoreTestDatabase.Admin(), edition.Id,
                new SubEditionCreateDto("Round one", open, open.AddDays(1))));

            Assert.Equal(KoalaErrorCodes.SubEditionAlreadyExists, error.ErrorCode);
        }

        [Theory]
        [InlineData(-1)]
        [InlineData(0)]
        [InlineData(1)]
        [InlineData(3)]
        public async Task UpdateSubEdition_RejectsVersionWhenItDoesNotMatch(int requestVersion)
        {
            await using var db = CoreTestDatabase.Create();
            var edition = CoreTestDatabase.Edition();
            var subedition = NewSubedition(edition, "Round one", version: 2);
            db.SubEditions.Add(subedition);
            await db.SaveChangesAsync();
            var open = DateTime.UtcNow.AddDays(1);

            var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).UpdateSubEditionAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id,
                new SubEditionUpdateDto("Renamed", open, open.AddDays(1), requestVersion)));

            Assert.Equal(KoalaErrorCodes.ResourceVersionConflict, error.ErrorCode);
            Assert.Equal("Round one", subedition.Name);
        }

        [Fact]
        public async Task UpdateSubEdition_RejectsNameUsedByAnotherSubedition()
        {
            await using var db = CoreTestDatabase.Create();
            var edition = CoreTestDatabase.Edition();
            var first = NewSubedition(edition, "First");
            var second = NewSubedition(edition, "Second");
            db.SubEditions.AddRange(first, second);
            await db.SaveChangesAsync();
            var open = DateTime.UtcNow.AddDays(1);

            var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).UpdateSubEditionAsync(CoreTestDatabase.Admin(), edition.Id, first.Id,
                new SubEditionUpdateDto("Second", open, open.AddDays(1), first.Version)));

            Assert.Equal(KoalaErrorCodes.SubEditionAlreadyExists, error.ErrorCode);
        }

        [Theory]
        [InlineData(0)]
        [InlineData(-1)]
        public async Task UpdateSubEdition_RejectsInvalidAnswerWindow(int minutesBetween)
        {
            await using var db = CoreTestDatabase.Create();
            var edition = CoreTestDatabase.Edition();
            var subedition = NewSubedition(edition, "Round one");
            db.SubEditions.Add(subedition);
            await db.SaveChangesAsync();
            var opensAt = DateTime.UtcNow.AddDays(1);

            var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).UpdateSubEditionAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id,
                new SubEditionUpdateDto("Renamed", opensAt, opensAt.AddMinutes(minutesBetween), subedition.Version)));

            Assert.Equal(KoalaErrorCodes.BadRequest, error.ErrorCode);
        }
}
