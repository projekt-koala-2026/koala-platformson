using koala.src.Modules.Account.Dtos;
using koala.src.Shared;
using Xunit;

namespace koala.src.Modules.Account.Tests.ValidationTests;

public class RegistrationNameBoundaryValidationTests
{
    public static IEnumerable<object[]> RejectedNameTokens => InvalidNameTokens.Select(token => new object[] { token });

    private static readonly string[] InvalidNameTokens =
    [
        .. Enumerable.Range('0', 10).Select(value => ((char)value).ToString()),
        .. "!\"#$%&()*+,./:;<=>?@[\\]^_`{|}~".Select(value => value.ToString()),
        "€", "£", "¥", "©", "®", "™", "§", "¶", "×", "÷", "→", "∞", "★", "♥", "☂", "♣", "✓", "℃",
        "\t", "\n", "\r", "\0", "\u200B", "\u200D", "\u2060", "\u2028",
        "😀", "☀️", "❤️", "👨‍👩‍👧‍👦", "👩🏽‍💻", "🏳️‍🌈", "🇵🇱", "1️⃣", "👍🏻", "🧑‍🚀"
    ];

    private static LinkConsumeRegisterRequestDto Registration(string first, string last) =>
        new(first, last, "StrongPass1!", true, true, true, false);

    [Theory]
    [MemberData(nameof(RejectedNameTokens))]
    public void RegistrationNamesRejectDigitsSymbolsControlsAndEmoji(string token)
    {
        var dto = Registration($"An{token}na", $"No{token}wak");
        var errors = new LinkConsumeRegisterRequestDtoValidator().Validate(dto).Errors;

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
    public void RegistrationAcceptsUnicodeNamesAndNamePunctuation(string first, string last) =>
        ValidationAssertions.IsValid(new LinkConsumeRegisterRequestDtoValidator(), Registration(first, last));

    [Theory]
    [InlineData(1)]
    [InlineData(100)]
    public void RegistrationAcceptsNamesAtBothLengthBoundaries(int length) =>
        ValidationAssertions.IsValid(new LinkConsumeRegisterRequestDtoValidator(),
            Registration(new string('A', length), new string('Ż', length)));

    [Fact]
    public void RegistrationRejectsBothNamesAtLengthOneHundredAndOne()
    {
        var errors = new LinkConsumeRegisterRequestDtoValidator()
            .Validate(Registration(new string('A', 101), new string('Ż', 101))).Errors;

        Assert.Contains(errors, error => error.PropertyName == "NameFirst"
            && error.ErrorCode == KoalaValidationErrorCodes.NameFirstTooLong);
        Assert.Contains(errors, error => error.PropertyName == "NameLast"
            && error.ErrorCode == KoalaValidationErrorCodes.NameLastTooLong);
    }
}
