using koala.src.Modules.Core.Dtos;
using koala.src.Modules.Core.Services;
using koala.src.Shared;
using Microsoft.AspNetCore.Http;
using System.Text;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class SchoolServiceTests
{

        [Fact]
        public async Task CreateSchool_MapsSchoolTypeToTier()
        {
            await using var db = CoreTestDatabase.Create();
            var result = await new SchoolService(db).CreateSchoolAsync(CoreTestDatabase.Admin(), Request("1", SchoolTypes.TYPE_3_TIER_2));

            Assert.Equal(CompetitionTiers.TIER_2, result.Tier);
            Assert.Equal(1, result.Version);
            Assert.Equal("1", result.Rspo);
            Assert.Single(db.Schools);
        }

        [Theory]
        [InlineData(SchoolTypes.TYPE_1_TIER_1, CompetitionTiers.TIER_1)]
        [InlineData(SchoolTypes.TYPE_2_TIER_1, CompetitionTiers.TIER_1)]
        [InlineData(SchoolTypes.TYPE_3_TIER_1, CompetitionTiers.TIER_1)]
        [InlineData(SchoolTypes.TYPE_1_TIER_2, CompetitionTiers.TIER_2)]
        [InlineData(SchoolTypes.TYPE_2_TIER_2, CompetitionTiers.TIER_2)]
        [InlineData(SchoolTypes.TYPE_3_TIER_2, CompetitionTiers.TIER_2)]
        [InlineData(SchoolTypes.TYPE_4_TIER_2, CompetitionTiers.TIER_2)]
        [InlineData(SchoolTypes.TYPE_5_TIER_2, CompetitionTiers.TIER_2)]
        [InlineData(SchoolTypes.TYPE_6_TIER_2, CompetitionTiers.TIER_2)]
        [InlineData(SchoolTypes.TYPE_7_TIER_2, CompetitionTiers.TIER_2)]
        [InlineData(SchoolTypes.TYPE_8_TIER_2, CompetitionTiers.TIER_2)]
        [InlineData(SchoolTypes.TYPE_9_TIER_2, CompetitionTiers.TIER_2)]
        [InlineData(SchoolTypes.TYPE_10_TIER_2, CompetitionTiers.TIER_2)]
        public async Task CreateSchool_MapsEverySupportedType(string type, string expectedTier)
        {
            await using var db = CoreTestDatabase.Create();

            var result = await new SchoolService(db).CreateSchoolAsync(CoreTestDatabase.Admin(), Request(Guid.NewGuid().ToString(), type));

            Assert.Equal(expectedTier, result.Tier);
        }

        [Fact]
        public async Task CreateSchool_MapsTypeWithoutDependingOnLetterCase()
        {
            await using var db = CoreTestDatabase.Create();
            var type = SchoolTypes.TYPE_3_TIER_2.ToLowerInvariant();

            var result = await new SchoolService(db).CreateSchoolAsync(CoreTestDatabase.Admin(), Request("lowercase-type", type));

            Assert.Equal(CompetitionTiers.TIER_2, result.Tier);
            Assert.Equal(type, result.Type);
        }

        [Fact]
        public async Task CreateSchool_RejectsDuplicateRspo()
        {
            await using var db = CoreTestDatabase.Create();
            var service = new SchoolService(db);
            await service.CreateSchoolAsync(CoreTestDatabase.Admin(), Request("1"));

            var error = await Assert.ThrowsAsync<KoalaException>(() => service.CreateSchoolAsync(CoreTestDatabase.Admin(), Request("1")));
            Assert.Equal(KoalaErrorCodes.SchoolAlreadyExists, error.ErrorCode);
        }

        [Theory]
        [InlineData("")]
        [InlineData(" ")]
        [InlineData("unknown")]
        [InlineData("School that is not supported")]
        public async Task CreateSchool_RejectsBlankOrUnknownType(string type)
        {
            await using var db = CoreTestDatabase.Create();
            var error = await Assert.ThrowsAsync<KoalaException>(() => new SchoolService(db).CreateSchoolAsync(CoreTestDatabase.Admin(), Request("1", type)));
            Assert.Equal(KoalaErrorCodes.SchoolNotFound, error.ErrorCode);
            Assert.Empty(db.Schools);
        }

        [Fact]
        public async Task CreateSchool_TrimsTypeBeforeMappingTier()
        {
            await using var db = CoreTestDatabase.Create();
            var type = $"  {SchoolTypes.TYPE_1_TIER_2}  ";

            var result = await new SchoolService(db).CreateSchoolAsync(CoreTestDatabase.Admin(), Request("trimmed", type));

            Assert.Equal(CompetitionTiers.TIER_2, result.Tier);
        }

        [Theory]
        [InlineData(-1)]
        [InlineData(0)]
        [InlineData(2)]
        [InlineData(8)]
        public async Task UpdateSchool_RejectsAnyVersionOtherThanCurrent(int requestVersion)
        {
            await using var db = CoreTestDatabase.Create();
            var service = new SchoolService(db);
            var school = await service.CreateSchoolAsync(CoreTestDatabase.Admin(), Request("1"));

            var error = await Assert.ThrowsAsync<KoalaException>(() => service.UpdateSchoolAsync(
                CoreTestDatabase.Admin(), school.Id, UpdateRequest("1", requestVersion)));
            Assert.Equal(KoalaErrorCodes.ResourceVersionConflict, error.ErrorCode);
            Assert.Equal(1, db.Schools.Single().Version);
        }

        [Theory]
        [InlineData("")]
        [InlineData(" ")]
        [InlineData("unknown")]
        [InlineData("Liceum bez typu")]
        public async Task UpdateSchool_RejectsBlankOrUnsupportedType(string type)
        {
            await using var db = CoreTestDatabase.Create();
            var service = new SchoolService(db);
            var school = await service.CreateSchoolAsync(CoreTestDatabase.Admin(), Request("type-update"));
            var request = new SchoolUpdateRequestDto("Updated", "U", "State", "City", "Road", "2", "type-update", type, "u@example.test", school.Version);

            var error = await Assert.ThrowsAsync<KoalaException>(() => service.UpdateSchoolAsync(CoreTestDatabase.Admin(), school.Id, request));

            Assert.Equal(KoalaErrorCodes.SchoolNotFound, error.ErrorCode);
            Assert.Equal(SchoolTypes.TYPE_3_TIER_1, db.Schools.Single().Type);
        }

        [Fact]
        public async Task UpdateSchool_RejectsRspoAlreadyUsedByAnotherSchool()
        {
            await using var db = CoreTestDatabase.Create();
            var service = new SchoolService(db);
            var first = await service.CreateSchoolAsync(CoreTestDatabase.Admin(), Request("1"));
            await service.CreateSchoolAsync(CoreTestDatabase.Admin(), Request("2"));

            var error = await Assert.ThrowsAsync<KoalaException>(() => service.UpdateSchoolAsync(
                CoreTestDatabase.Admin(), first.Id, UpdateRequest("2", first.Version)));

            Assert.Equal(KoalaErrorCodes.SchoolAlreadyExists, error.ErrorCode);
            Assert.Equal("1", db.Schools.Single(school => school.Id == first.Id).Rspo);
        }

        [Fact]
        public async Task ImportSchools_RejectsCsvWithoutRequiredHeaders()
        {
            await using var db = CoreTestDatabase.Create();
            var bytes = Encoding.UTF8.GetBytes("column1;column2\nvalue1;value2\n");
            using var stream = new MemoryStream(bytes);
            var file = new FormFile(stream, 0, stream.Length, "File", "schools.csv");

            var error = await Assert.ThrowsAsync<KoalaException>(() => new SchoolService(db).ImportSchoolsAsync(
                CoreTestDatabase.Admin(), new SchoolImportRequestDto(file)));

            Assert.Equal(KoalaErrorCodes.FileReadFailure, error.ErrorCode);
            Assert.Empty(db.Schools);
        }

        [Fact]
        public async Task ImportSchools_ReturnsZeroForEmptyFile()
        {
            await using var db = CoreTestDatabase.Create();
            using var stream = new MemoryStream();
            var file = new FormFile(stream, 0, 0, "File", "schools.csv");

            var imported = await new SchoolService(db).ImportSchoolsAsync(CoreTestDatabase.Admin(), new SchoolImportRequestDto(file));

            Assert.Equal(0, imported);
            Assert.Empty(db.Schools);
        }

        [Fact]
        public async Task ImportSchools_ImportsValidRowsAndSkipsDuplicateOrUnsupportedRows()
        {
            await using var db = CoreTestDatabase.Create();
            var csv = string.Join('\n',
                "Numer RSPO;Nazwa;Wojew\u00f3dztwo;Miejscowo\u015b\u0107;Ulica;Numer budynku;Typ;E-mail",
                $"rspo-1;Valid School;State;City;Road;12;{SchoolTypes.TYPE_3_TIER_1};school@example.test",
                $"rspo-1;Duplicate School;State;City;Road;13;{SchoolTypes.TYPE_3_TIER_1};duplicate@example.test",
                "rspo-2;Unsupported School;State;City;Road;14;unknown;unsupported@example.test");
            var bytes = Encoding.UTF8.GetBytes(csv);
            using var stream = new MemoryStream(bytes);
            var file = new FormFile(stream, 0, stream.Length, "File", "schools.csv");

            var imported = await new SchoolService(db).ImportSchoolsAsync(CoreTestDatabase.Admin(), new SchoolImportRequestDto(file));

            var school = Assert.Single(db.Schools);
            Assert.Equal(1, imported);
            Assert.Equal("rspo-1", school.Rspo);
            Assert.Equal(CompetitionTiers.TIER_1, school.Tier);
            Assert.Equal("Valid School", school.NameFull);
        }

        [Fact]
        public async Task ImportSchools_SkipsRspoAlreadyInDatabaseIgnoringCaseAndWhitespace()
        {
            await using var db = CoreTestDatabase.Create();
            var service = new SchoolService(db);
            await service.CreateSchoolAsync(CoreTestDatabase.Admin(), Request("Existing-RSPO"));
            var csv = string.Join('\n',
                "Numer RSPO;Nazwa;Wojew\u00f3dztwo;Miejscowo\u015b\u0107;Ulica;Numer budynku;Typ;E-mail",
                $" existing-rspo ;Duplicate;State;City;Road;1;{SchoolTypes.TYPE_3_TIER_1};duplicate@example.test",
                $"new-rspo;Imported;State;City;Road;2;{SchoolTypes.TYPE_3_TIER_1};new@example.test");
            var bytes = Encoding.UTF8.GetBytes(csv);
            using var stream = new MemoryStream(bytes);
            var file = new FormFile(stream, 0, stream.Length, "File", "schools.csv");

            var imported = await service.ImportSchoolsAsync(CoreTestDatabase.Admin(), new SchoolImportRequestDto(file));

            Assert.Equal(1, imported);
            Assert.Equal(2, db.Schools.Count());
            Assert.Contains(db.Schools, school => school.Rspo == "new-rspo");
            Assert.DoesNotContain(db.Schools, school => school.NameFull == "Duplicate");
        }

        [Fact]
        public async Task ImportSchools_SkipsRowsWithoutRspoAndUnquotesExcelBuildingNumbers()
        {
            await using var db = CoreTestDatabase.Create();
            var csv = string.Join('\n',
                "Numer RSPO;Nazwa;Wojew\u00f3dztwo;Miejscowo\u015b\u0107;Ulica;Numer budynku;Typ;E-mail",
                $"   ;No identifier;State;City;Road;1;{SchoolTypes.TYPE_3_TIER_1};empty@example.test",
                $"quoted-building;Imported;State;City;Road;\"=\"\"12A\"\"\";{SchoolTypes.TYPE_3_TIER_2};valid@example.test");
            var bytes = Encoding.UTF8.GetBytes(csv);
            using var stream = new MemoryStream(bytes);
            var file = new FormFile(stream, 0, stream.Length, "File", "schools.csv");

            var imported = await new SchoolService(db).ImportSchoolsAsync(CoreTestDatabase.Admin(), new SchoolImportRequestDto(file));

            var school = Assert.Single(db.Schools);
            Assert.Equal(1, imported);
            Assert.Equal("quoted-building", school.Rspo);
            Assert.Equal("12A", school.Building);
            Assert.Equal(CompetitionTiers.TIER_2, school.Tier);
        }
}
