using koala.src.Modules.Account.Dtos;
using koala.src.Shared;
using Xunit;

namespace koala.src.Modules.Account.Tests.ValidationTests;

public class AdminTeamQueryDtoValidationTests
{
    private readonly TeamQueryDtoValidator _validator = new();

    [Fact]
    public void AllOptionalFiltersMayBeAbsentOrValid() =>
        ValidationAssertions.IsValid(_validator, new TeamQueryDto(null, null, null, null, null));

    [Fact]
    public void AcceptsValidOptionalFilters() =>
        ValidationAssertions.IsValid(_validator, new TeamQueryDto(Guid.NewGuid(), Guid.NewGuid(), null, null, new string('T', 100)));

    [Theory]
    [InlineData(true, false, KoalaValidationErrorCodes.TeamEditionIdInvalid)]
    [InlineData(false, true, KoalaValidationErrorCodes.TeamSchoolIdInvalid)]
    public void RejectsEmptyOptionalIds(bool invalidEdition, bool invalidSchool, string errorCode) =>
        ValidationAssertions.HasError(_validator,
            new TeamQueryDto(invalidEdition ? Guid.Empty : Guid.NewGuid(), invalidSchool ? Guid.Empty : Guid.NewGuid(), null, null, null),
            errorCode,
            invalidEdition ? "EditionId field must be a valid Guid7 ID if provided!" : "SchoolId field must be a valid Guid7 ID if provided!");

    [Fact]
    public void RejectsNameLongerThanOneHundredCharacters() =>
        ValidationAssertions.HasError(_validator, new TeamQueryDto(null, null, null, null, new string('T', 101)),
            KoalaValidationErrorCodes.TeamNameTooLong, "Name field cannot be larger than 100 characters if provided!");
}
