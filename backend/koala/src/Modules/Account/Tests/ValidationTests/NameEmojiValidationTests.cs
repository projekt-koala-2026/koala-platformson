using FluentValidation;
using koala.src.Modules.Account.Dtos;
using koala.src.Shared;
using Xunit;

namespace koala.src.Modules.Account.Tests.ValidationTests;

public class NameEmojiValidationTests
{
    [Theory]
    [MemberData(nameof(EmojiTestCases.All), MemberType = typeof(EmojiTestCases))]
    public void EveryAccountNameValidatorRejectsEmoji(string emoji)
    {
        AssertError(new TeamCreateRequestDtoValidator(), new TeamCreateRequestDto(emoji, Guid.NewGuid()), "Name", KoalaValidationErrorCodes.TeamNameInvalidCharacter, "Name field can contain letters, numbers, spaces, and punctuation, but no emoji!");
        AssertError(new TeamUpdateNameRequestDtoValidator(), new TeamUpdateNameRequestDto(emoji, 1), "Name", KoalaValidationErrorCodes.TeamNameInvalidCharacter, "Name field can contain letters, numbers, spaces, and punctuation, but no emoji!");
        AssertError(new TeamQueryDtoValidator(), new TeamQueryDto(null, null, null, null, emoji), "Name", KoalaValidationErrorCodes.TeamNameInvalidCharacter, "Name field can contain letters, numbers, spaces, and punctuation, but no emoji!");
        AssertError(new TeamQueryDtoValidator(), new TeamQueryDto(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), emoji), "Name", KoalaValidationErrorCodes.TeamNameInvalidCharacter, "Name field can contain letters, numbers, spaces, and punctuation, but no emoji!");

        AssertError(new UserChangeNamesDtoValidator(), new UserChangeNamesDto(emoji, "Nowak", 1), "NameFirst", KoalaValidationErrorCodes.NameFirstInvalidCharacter, "NameFirst field can only contain letters, spaces, hyphens, or apostrophes (no emoji)!");
        AssertError(new UserChangeNamesDtoValidator(), new UserChangeNamesDto("Jan", emoji, 1), "NameLast", KoalaValidationErrorCodes.NameLastInvalidCharacter, "NameLast field can only contain letters, spaces, hyphens, or apostrophes (no emoji)!");
        AssertError(new TeamMemberUpsertRequestDtoValidator(), new TeamMemberUpsertRequestDto(emoji, "Nowak", null), "NameFirst", KoalaValidationErrorCodes.NameFirstInvalidCharacter, "NameFirst field can only contain letters, spaces, hyphens, or apostrophes (no emoji)!");
        AssertError(new TeamMemberUpsertRequestDtoValidator(), new TeamMemberUpsertRequestDto("Jan", emoji, null), "NameLast", KoalaValidationErrorCodes.NameLastInvalidCharacter, "NameLast field can only contain letters, spaces, hyphens, or apostrophes (no emoji)!");
        AssertError(new LinkConsumeRegisterRequestDtoValidator(), Register(first: emoji), "NameFirst", KoalaValidationErrorCodes.NameFirstInvalidCharacter, "NameFirst field can only contain letters, spaces, hyphens, or apostrophes (no emoji)!");
        AssertError(new LinkConsumeRegisterRequestDtoValidator(), Register(last: emoji), "NameLast", KoalaValidationErrorCodes.NameLastInvalidCharacter, "NameLast field can only contain letters, spaces, hyphens, or apostrophes (no emoji)!");
        AssertError(new UserQueryDtoValidator(), new UserQueryDto(NameFirst: emoji), "NameFirst", KoalaValidationErrorCodes.NameFirstInvalidCharacter, "NameFirst field can only contain letters, spaces, hyphens, or apostrophes (no emoji)!");
        AssertError(new UserQueryDtoValidator(), new UserQueryDto(NameLast: emoji), "NameLast", KoalaValidationErrorCodes.NameLastInvalidCharacter, "NameLast field can only contain letters, spaces, hyphens, or apostrophes (no emoji)!");
    }

    [Theory]
    [InlineData("\u0141\u00F3d\u017A 2026 #1?.,! + = _ / (A)")]
    [InlineData("O'Connor & Sons")]
    [InlineData("\u6771\u4EAC 2026 #1")]
    public void GenericTeamNamesKeepUnicodeLettersDigitsAndBasicPunctuation(string value)
    {
        ValidationAssertions.IsValid(new TeamCreateRequestDtoValidator(), new TeamCreateRequestDto(value, Guid.NewGuid()));
        ValidationAssertions.IsValid(new TeamUpdateNameRequestDtoValidator(), new TeamUpdateNameRequestDto(value, 1));
        ValidationAssertions.IsValid(new TeamQueryDtoValidator(), new TeamQueryDto(null, null, null, null, value));
        ValidationAssertions.IsValid(new TeamQueryDtoValidator(), new TeamQueryDto(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), value));
    }

    [Theory]
    [InlineData("Jean-Luc", "O'Connor")]
    [InlineData("D\u2019Arcy", "\u0141ucja\u017B")]
    public void AccountPersonNameValidatorsAcceptLettersAndNamePunctuation(string first, string last)
    {
        ValidationAssertions.IsValid(new UserChangeNamesDtoValidator(), new UserChangeNamesDto(first, last, 1));
        ValidationAssertions.IsValid(new TeamMemberUpsertRequestDtoValidator(), new TeamMemberUpsertRequestDto(first, last, 1));
        ValidationAssertions.IsValid(new LinkConsumeRegisterRequestDtoValidator(), Register(first, last));
        ValidationAssertions.IsValid(new UserQueryDtoValidator(), new UserQueryDto(NameFirst: first, NameLast: last));
    }

    private static LinkConsumeRegisterRequestDto Register(string first = "Jan", string last = "Nowak") =>
        new(first, last, "Strong1!", true, true, true, false);

    private static void AssertError<T>(IValidator<T> validator, T model, string property, string code, string message)
    {
        var result = validator.Validate(model);
        Assert.Contains(result.Errors, error => error.PropertyName == property && error.ErrorCode == code && error.ErrorMessage == message);
    }
}
