using FluentValidation;
using koala.src.Modules.Core.Dtos;
using koala.src.Shared;
using Xunit;

namespace koala.src.Modules.Core.Tests.ValidationTests;

public class NameDtoValidationTests
{
    private const string NameEmptyMessage = "Name field cannot be empty!";
    private const string NameTooLongMessage = "Name field cannot be larger than 100 characters!";
    private const string NameInvalidMessage = "Name field can contain letters, numbers, spaces, and punctuation, but no emoji!";
    private const string TeamNameEmptyMessage = "TeamName field cannot be empty!";
    private const string TeamNameTooLongMessage = "TeamName field cannot be larger than 100 characters!";
    private const string TeamNameInvalidMessage = "TeamName field can contain letters, numbers, spaces, and punctuation, but no emoji!";

    [Theory]
    [InlineData("A")]
    [InlineData("\u0141\u00F3d\u017A 2026 #1?.,! + = _ / (A)")]
    [InlineData("\u6771\u4EAC 2026")]
    [InlineData("e\u0301")]
    public void EveryCoreNameDtoAcceptsLettersNumbersAndBasicPunctuation(string value) => AssertAllCoreNamesValid(value);

    [Theory]
    [InlineData(1)]
    [InlineData(99)]
    [InlineData(100)]
    public void EveryCoreNameDtoAcceptsValuesAtAndBelowTheMaximumLength(int length) => AssertAllCoreNamesValid(new string('A', length));

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("\t\r\n")]
    [InlineData("\u00A0")]
    public void EveryCoreNameDtoRejectsEmptyValuesWithTheConfiguredCodeAndMessage(string? value) =>
        AssertAllCoreNameErrors(value!, KoalaValidationErrorCodes.NameEmpty, NameEmptyMessage, KoalaValidationErrorCodes.TeamNameEmpty, TeamNameEmptyMessage);

    [Fact]
    public void EveryCoreNameDtoRejectsValuesAboveOneHundredCharactersWithTheConfiguredCodeAndMessage() =>
        AssertAllCoreNameErrors(new string('A', 101), KoalaValidationErrorCodes.NameTooLong, NameTooLongMessage, KoalaValidationErrorCodes.TeamNameTooLong, TeamNameTooLongMessage);

    [Theory]
    [MemberData(nameof(EmojiTestCases.All), MemberType = typeof(EmojiTestCases))]
    public void EveryCoreNameDtoRejectsEmoji(string emoji) =>
        AssertAllCoreNameErrors(emoji, KoalaValidationErrorCodes.NameInvalidCharacter, NameInvalidMessage, KoalaValidationErrorCodes.TeamNameInvalidCharacter, TeamNameInvalidMessage);

    [Theory]
    [InlineData("Name\n")]
    [InlineData("Name\t1")]
    [InlineData("Name\u0000")]
    [InlineData("Name\u200B")]
    public void EveryCoreNameDtoRejectsControlAndInvisibleFormatCharacters(string value) =>
        AssertAllCoreNameErrors(value, KoalaValidationErrorCodes.NameInvalidCharacter, NameInvalidMessage, KoalaValidationErrorCodes.TeamNameInvalidCharacter, TeamNameInvalidMessage);

    private static void AssertAllCoreNamesValid(string value)
    {
        var now = DateTime.UtcNow;
        AssertValid(new EditionCreateDtoValidator(), new EditionCreateDto(value, now, now.AddDays(1)));
        AssertValid(new EditionUpdateDtoValidator(), new EditionUpdateDto(value, now, now.AddDays(1), 1));
        AssertValid(new Etap1SeriesCreateDtoValidator(), new Etap1SeriesCreateDto(value, now, now.AddDays(1)));
        AssertValid(new Etap1SeriesUpdateDtoValidator(), new Etap1SeriesUpdateDto(value, now, now.AddDays(1), 1));
        AssertValid(new RankingUpdateDtoValidator(), new RankingUpdateDto(value, "TIER_1", 1));
        AssertValid(new RankingDataUpsertDtoValidator(), new RankingDataUpsertDto(value, true, 10, 20, 1));
        AssertValid(new TaskItemCreateDtoValidator(), new TaskItemCreateDto(value, true, false, []));
        AssertValid(new TaskItemUpdateDtoValidator(), new TaskItemUpdateDto(value, true, false));
        AssertValid(new TaskPartCreateDtoValidator(), new TaskPartCreateDto(value, "Description", 100, []));
        AssertValid(new TaskPartUpdateDtoValidator(), new TaskPartUpdateDto(value, "Description", 100));
        AssertValid(new SchoolCreateRequestDtoValidator(), SchoolCreate(value));
        AssertValid(new SchoolUpdateRequestDtoValidator(), SchoolUpdate(value));
    }

    private static void AssertAllCoreNameErrors(string value, string nameCode, string nameMessage, string teamCode, string teamMessage)
    {
        var now = DateTime.UtcNow;
        AssertError(new EditionCreateDtoValidator(), new EditionCreateDto(value, now, now.AddDays(1)), "Name", nameCode, nameMessage);
        AssertError(new EditionUpdateDtoValidator(), new EditionUpdateDto(value, now, now.AddDays(1), 1), "Name", nameCode, nameMessage);
        AssertError(new Etap1SeriesCreateDtoValidator(), new Etap1SeriesCreateDto(value, now, now.AddDays(1)), "Name", nameCode, nameMessage);
        AssertError(new Etap1SeriesUpdateDtoValidator(), new Etap1SeriesUpdateDto(value, now, now.AddDays(1), 1), "Name", nameCode, nameMessage);
        AssertError(new RankingUpdateDtoValidator(), new RankingUpdateDto(value, "TIER_1", 1), "Name", nameCode, nameMessage);
        AssertError(new RankingDataUpsertDtoValidator(), new RankingDataUpsertDto(value, true, 10, 20, 1), "TeamName", teamCode, teamMessage);
        AssertError(new TaskItemCreateDtoValidator(), new TaskItemCreateDto(value, true, false, []), "Name", nameCode, nameMessage);
        AssertError(new TaskItemUpdateDtoValidator(), new TaskItemUpdateDto(value, true, false), "Name", nameCode, nameMessage);
        AssertError(new TaskPartCreateDtoValidator(), new TaskPartCreateDto(value, "Description", 100, []), "Name", nameCode, nameMessage);
        AssertError(new TaskPartUpdateDtoValidator(), new TaskPartUpdateDto(value, "Description", 100), "Name", nameCode, nameMessage);

        var schoolCreate = SchoolCreate(value);
        AssertError(new SchoolCreateRequestDtoValidator(), schoolCreate, "NameFull", nameCode, nameMessage.Replace("Name field", "NameFull field", StringComparison.Ordinal));
        AssertError(new SchoolCreateRequestDtoValidator(), schoolCreate with { NameFull = "Valid school" }, "NameShort", nameCode, nameMessage.Replace("Name field", "NameShort field", StringComparison.Ordinal));

        var schoolUpdate = SchoolUpdate(value);
        AssertError(new SchoolUpdateRequestDtoValidator(), schoolUpdate, "NameFull", nameCode, nameMessage.Replace("Name field", "NameFull field", StringComparison.Ordinal));
        AssertError(new SchoolUpdateRequestDtoValidator(), schoolUpdate with { NameFull = "Valid school" }, "NameShort", nameCode, nameMessage.Replace("Name field", "NameShort field", StringComparison.Ordinal));
    }

    private static SchoolCreateRequestDto SchoolCreate(string name) =>
        new(name, name, "State", "City", "Road", "1", "12345", "type", "school@example.test");

    private static SchoolUpdateRequestDto SchoolUpdate(string name) =>
        new(name, name, "State", "City", "Road", "1", "12345", "type", "school@example.test", 1);

    private static void AssertValid<T>(IValidator<T> validator, T dto)
    {
        var result = validator.Validate(dto);
        Assert.True(result.IsValid, string.Join(Environment.NewLine, result.Errors.Select(error => error.ErrorMessage)));
    }

    private static void AssertError<T>(IValidator<T> validator, T dto, string property, string code, string message)
    {
        var result = validator.Validate(dto);
        Assert.Contains(result.Errors, error => error.PropertyName == property && error.ErrorCode == code && error.ErrorMessage == message);
    }
}
