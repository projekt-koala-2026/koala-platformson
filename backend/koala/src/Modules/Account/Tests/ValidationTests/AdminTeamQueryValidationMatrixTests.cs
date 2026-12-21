using koala.src.Modules.Account.Dtos;
using koala.src.Shared;
using Xunit;

namespace koala.src.Modules.Account.Tests.ValidationTests;

public class AdminTeamQueryValidationMatrixTests
{
    private readonly TeamQueryDtoValidator _validator = new();

    public static IEnumerable<object[]> QueryCases
    {
        get
        {
            for (var i = 0; i < 25; i++)
            {
                Guid? edition = i % 3 == 0 ? null : Guid.CreateVersion7();
                Guid? school = i % 4 == 0 ? null : Guid.CreateVersion7();
                string? name = i % 5 == 0 ? null : $"Valid team name {i:D2}";
                yield return [new TeamQueryDto(edition, school, null, null, name), Array.Empty<string>()];
            }

            for (var i = 0; i < 20; i++)
                yield return [new TeamQueryDto(Guid.Empty, i % 2 == 0 ? null : Guid.CreateVersion7(), null, null, $"Edition error {i:D2}"), new[] { KoalaValidationErrorCodes.TeamEditionIdInvalid }];

            for (var i = 0; i < 20; i++)
                yield return [new TeamQueryDto(i % 2 == 0 ? null : Guid.CreateVersion7(), Guid.Empty, null, null, $"School error {i:D2}"), new[] { KoalaValidationErrorCodes.TeamSchoolIdInvalid }];

            for (var length = 101; length <= 120; length++)
                yield return [new TeamQueryDto(null, null, null, null, new string('N', length)), new[] { KoalaValidationErrorCodes.TeamNameTooLong }];

            for (var i = 0; i < 5; i++)
                yield return [new TeamQueryDto(Guid.Empty, Guid.Empty, null, null, $"Combined ids {i}"), new[] { KoalaValidationErrorCodes.TeamEditionIdInvalid, KoalaValidationErrorCodes.TeamSchoolIdInvalid }];

            for (var length = 101; length <= 105; length++)
                yield return [new TeamQueryDto(Guid.Empty, Guid.CreateVersion7(), null, null, new string('E', length)), new[] { KoalaValidationErrorCodes.TeamEditionIdInvalid, KoalaValidationErrorCodes.TeamNameTooLong }];

            for (var length = 106; length <= 110; length++)
                yield return [new TeamQueryDto(Guid.CreateVersion7(), Guid.Empty, null, null, new string('S', length)), new[] { KoalaValidationErrorCodes.TeamSchoolIdInvalid, KoalaValidationErrorCodes.TeamNameTooLong }];
        }
    }

    [Theory]
    [MemberData(nameof(QueryCases))]
    public void AdminTeamOptionalFiltersReportAllExpectedErrorCombinations(TeamQueryDto query, string[] expectedCodes)
    {
        var result = _validator.Validate(query);
        var actualCodes = result.Errors.Select(error => error.ErrorCode).OrderBy(code => code, StringComparer.Ordinal).ToArray();
        var sortedExpectedCodes = expectedCodes.OrderBy(code => code, StringComparer.Ordinal).ToArray();
        Assert.Equal(sortedExpectedCodes, actualCodes);
        Assert.Equal(expectedCodes.Length == 0, result.IsValid);
    }
}
