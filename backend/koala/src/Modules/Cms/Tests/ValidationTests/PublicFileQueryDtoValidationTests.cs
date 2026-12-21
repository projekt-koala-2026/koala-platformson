using koala.src.Modules.Cms.Dtos;
using koala.src.Shared;
using Xunit;

namespace koala.src.Modules.Cms.Tests.ValidationTests;

public class PublicFileQueryDtoValidationTests
{
    private static readonly PublicFileQueryDtoValidator Validator = new();

    [Theory]
    [InlineData(null, null)]
    [InlineData(".pdf", null)]
    [InlineData(null, "A")]
    [InlineData(".pdf", "Zażółć 2026 (nr 1).pdf")]
    [InlineData(".txt", "e\u0301")]
    [InlineData(".csv", "Raport\u00A02026")]
    public void AcceptsOptionalFiltersAndSupportedNameCharacters(string? type, string? name) =>
        ValidationAssertions.IsValid(Validator, new(type, name));

    [Theory]
    [InlineData(99, true)]
    [InlineData(100, true)]
    [InlineData(101, false)]
    public void EnforcesNameLengthBoundary(int length, bool valid) =>
        AssertErrors(new string('A', length), valid ? [] : [KoalaValidationErrorCodes.PublicFileNameTooLong]);

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("\u00A0")]
    public void RejectsBlankNames(string name) =>
        AssertErrors(name, KoalaValidationErrorCodes.PublicFileNameEmpty);

    [Theory]
    [InlineData("Report\n")]
    [InlineData("Report\t2026")]
    [InlineData("Report\u0000")]
    [InlineData("Report\u200B")]
    [InlineData("Report😀")]
    [InlineData("Report1\uFE0F\u20E3")]
    public void RejectsControlCharactersAndEmoji(string name) =>
        AssertErrors(name, KoalaValidationErrorCodes.PublicFileNameInvalidCharacter);

    [Fact]
    public void ReportsLengthAndCharacterErrorsForTheSameName() =>
        AssertErrors(new string('a', 100) + "\n",
            KoalaValidationErrorCodes.PublicFileNameTooLong, KoalaValidationErrorCodes.PublicFileNameInvalidCharacter);

    private static void AssertErrors(string name, params string[] codes)
    {
        var result = Validator.Validate(new PublicFileQueryDto(".pdf", name));
        Assert.Equal(codes, result.Errors.Select(error => error.ErrorCode));
        Assert.All(result.Errors, error => Assert.Equal("Name", error.PropertyName));
    }
}
