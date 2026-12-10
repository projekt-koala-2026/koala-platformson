using koala.src.Modules.Cms.Dtos;
using koala.src.Shared;
using Xunit;

namespace koala.src.Modules.Cms.Tests.ValidationTests;

public class KoalicjantNameBoundaryValidationTests
{
    private const string ValidContent = "{\"koalicjant_profile_image_url\":\"/profile.png\",\"body_pl\":\"Opis\",\"version\":\"1\"}";

    public static IEnumerable<object[]> RejectedNameTokens => InvalidNameTokens.Select(token => new object[] { token });

    private static readonly string[] InvalidNameTokens =
    [
        .. Enumerable.Range('0', 10).Select(value => ((char)value).ToString()),
        .. "!\"#$%&()*+,./:;<=>?@[\\]^_`{|}~".Select(value => value.ToString()),
        "€", "£", "¥", "©", "®", "™", "§", "¶", "×", "÷", "→", "∞", "★", "♥", "☂", "♣", "✓", "℃",
        "\t", "\n", "\r", "\0", "\u200B", "\u200D", "\u2060", "\u2028",
        "😀", "☀️", "❤️", "👨‍👩‍👧‍👦", "👩🏽‍💻", "🏳️‍🌈", "🇵🇱", "1️⃣", "👍🏻", "🧑‍🚀"
    ];

    [Theory]
    [MemberData(nameof(RejectedNameTokens))]
    public void FirstAndLastNameRejectDigitsSymbolsControlsAndEmoji(string token)
    {
        var dto = new UpsertKoalicjantRequestDto($"An{token}na", $"No{token}wak", ValidContent, true);
        var errors = new UpsertKoalicjantRequestDtoValidator().Validate(dto).Errors;

        Assert.Contains(errors, error => error.PropertyName == nameof(dto.NameFirst)
            && error.ErrorCode == KoalaValidationErrorCodes.NameFirstInvalidCharacter);
        Assert.Contains(errors, error => error.PropertyName == nameof(dto.NameLast)
            && error.ErrorCode == KoalaValidationErrorCodes.NameLastInvalidCharacter);
    }

    [Theory]
    [InlineData("A", "B")]
    [InlineData("Jean-Luc", "O'Connor")]
    [InlineData("D’Arcy", "Smith-Jones")]
    [InlineData("Łucja Żółć", "Van der Berg")]
    [InlineData("Iñaki", "García")]
    [InlineData("Αλέξανδρος", "Παπαδόπουλος")]
    [InlineData("李", "王")]
    [InlineData("محمد", "الحسن")]
    [InlineData("A\u0301nne", "Jo\u0308rg")]
    public void AcceptsNamesMadeOfUnicodeLettersMarksAndNamePunctuation(string first, string last) =>
        ValidationAssertions.IsValid(new UpsertKoalicjantRequestDtoValidator(),
            new UpsertKoalicjantRequestDto(first, last, ValidContent, true));

    [Theory]
    [InlineData(1)]
    [InlineData(100)]
    public void AcceptsPersonNamesAtBothLengthBoundaries(int length) =>
        ValidationAssertions.IsValid(new UpsertKoalicjantRequestDtoValidator(),
            new UpsertKoalicjantRequestDto(new string('A', length), new string('Ż', length), ValidContent, true));

    [Fact]
    public void RejectsBothNamesAtLengthOneHundredAndOne()
    {
        var dto = new UpsertKoalicjantRequestDto(new string('A', 101), new string('Ż', 101), ValidContent, true);
        var errors = new UpsertKoalicjantRequestDtoValidator().Validate(dto).Errors;

        Assert.Contains(errors, error => error.PropertyName == nameof(dto.NameFirst)
            && error.ErrorCode == KoalaValidationErrorCodes.NameFirstTooLong);
        Assert.Contains(errors, error => error.PropertyName == nameof(dto.NameLast)
            && error.ErrorCode == KoalaValidationErrorCodes.NameLastTooLong);
    }
}
