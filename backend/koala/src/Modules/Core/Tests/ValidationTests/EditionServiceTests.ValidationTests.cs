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
            await using var db = CoreTestDatabase.CreateRelational();
            var now = DateTime.UtcNow;
            var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).CreateEditionAsync(CoreTestDatabase.Admin(),
                new EditionCreateDto("New", now, now)));
            Assert.Equal(KoalaErrorCodes.BadRequest, error.ErrorCode);
        }

        [Fact]
        public async Task CreateEdition_RejectsReversedRegistrationWindow()
        {
            await using var db = CoreTestDatabase.CreateRelational();
            var close = DateTime.UtcNow;

            var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).CreateEditionAsync(CoreTestDatabase.Admin(),
                new EditionCreateDto("New", close.AddDays(1), close)));

            Assert.Equal(KoalaErrorCodes.BadRequest, error.ErrorCode);
            Assert.Empty(db.Editions);
        }

        [Fact]
        public async Task CreateEdition_RejectsDuplicateName()
        {
            await using var db = CoreTestDatabase.CreateRelational();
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
            await using var db = CoreTestDatabase.CreateRelational();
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
            await using var db = CoreTestDatabase.CreateRelational();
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
            await using var db = CoreTestDatabase.CreateRelational();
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
            await using var db = CoreTestDatabase.CreateRelational();

            var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).GetEditionsAsync(null, new PageQueryDto(),
                new EditionQueryDto { States = [state] }));

            Assert.Equal(KoalaErrorCodes.EditionInvalidStates, error.ErrorCode);
        }

        [Theory]
        [InlineData(0)]
        [InlineData(-1)]
        public async Task CreateEtap1Series_RejectsInvalidAnswerWindow(int minutesBetween)
        {
            await using var db = CoreTestDatabase.CreateRelational();
            var edition = CoreTestDatabase.Edition();
            db.Editions.Add(edition);
            await db.SaveChangesAsync();
            var opensAt = DateTime.UtcNow.AddDays(1);

            var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).CreateEtap1SeriesAsync(CoreTestDatabase.Admin(), edition.Id,
                new Etap1SeriesCreateDto("Round one", opensAt, opensAt.AddMinutes(minutesBetween))));

            Assert.Equal(KoalaErrorCodes.BadRequest, error.ErrorCode);
        }

        [Fact]
        public async Task CreateEtap1Series_RejectsDuplicateNameWithinEdition()
        {
            await using var db = CoreTestDatabase.CreateRelational();
            var edition = CoreTestDatabase.Edition();
            db.Etap1Series.Add(NewSubedition(edition, "Round one"));
            await db.SaveChangesAsync();
            var open = DateTime.UtcNow.AddDays(1);

            var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).CreateEtap1SeriesAsync(CoreTestDatabase.Admin(), edition.Id,
                new Etap1SeriesCreateDto("Round one", open, open.AddDays(1))));

            Assert.Equal(KoalaErrorCodes.Etap1SeriesAlreadyExists, error.ErrorCode);
        }

        [Theory]
        [InlineData(-1)]
        [InlineData(0)]
        [InlineData(1)]
        [InlineData(3)]
        public async Task UpdateEtap1Series_RejectsVersionWhenItDoesNotMatch(int requestVersion)
        {
            await using var db = CoreTestDatabase.CreateRelational();
            var edition = CoreTestDatabase.Edition();
            var subedition = NewSubedition(edition, "Round one", version: 2);
            db.Etap1Series.Add(subedition);
            await db.SaveChangesAsync();
            var open = DateTime.UtcNow.AddDays(1);

            var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).UpdateEtap1SeriesAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id,
                new Etap1SeriesUpdateDto("Renamed", open, open.AddDays(1), requestVersion)));

            Assert.Equal(KoalaErrorCodes.ResourceVersionConflict, error.ErrorCode);
            Assert.Equal("Round one", subedition.Name);
        }

        [Fact]
        public async Task UpdateEtap1Series_RejectsNameUsedByAnotherSubedition()
        {
            await using var db = CoreTestDatabase.CreateRelational();
            var edition = CoreTestDatabase.Edition();
            var first = NewSubedition(edition, "First");
            var second = NewSubedition(edition, "Second");
            db.Etap1Series.AddRange(first, second);
            await db.SaveChangesAsync();
            var open = DateTime.UtcNow.AddDays(1);

            var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).UpdateEtap1SeriesAsync(CoreTestDatabase.Admin(), edition.Id, first.Id,
                new Etap1SeriesUpdateDto("Second", open, open.AddDays(1), first.Version)));

            Assert.Equal(KoalaErrorCodes.Etap1SeriesAlreadyExists, error.ErrorCode);
        }

        [Theory]
        [InlineData(0)]
        [InlineData(-1)]
        public async Task UpdateEtap1Series_RejectsInvalidAnswerWindow(int minutesBetween)
        {
            await using var db = CoreTestDatabase.CreateRelational();
            var edition = CoreTestDatabase.Edition();
            var subedition = NewSubedition(edition, "Round one");
            db.Etap1Series.Add(subedition);
            await db.SaveChangesAsync();
            var opensAt = DateTime.UtcNow.AddDays(1);

            var error = await Assert.ThrowsAsync<KoalaException>(() => CreateService(db).UpdateEtap1SeriesAsync(CoreTestDatabase.Admin(), edition.Id, subedition.Id,
                new Etap1SeriesUpdateDto("Renamed", opensAt, opensAt.AddMinutes(minutesBetween), subedition.Version)));

            Assert.Equal(KoalaErrorCodes.BadRequest, error.ErrorCode);
        }
}
