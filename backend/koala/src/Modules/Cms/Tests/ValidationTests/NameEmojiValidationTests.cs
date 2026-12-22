using FluentValidation;
using koala.src.Modules.Cms.Dtos;
using koala.src.Shared;
using Microsoft.AspNetCore.Http;
using Xunit;

namespace koala.src.Modules.Cms.Tests.ValidationTests;

public class NameEmojiValidationTests
{
    private const string PostContent = "{\"title_pl\":\"Title\",\"body_pl\":\"Body\",\"version\":\"1\"}";
    private const string SponsorContent = "{\"sponsor_web_url\":\"https://example.test\",\"sponsor_logo_image_url_light_theme\":\"/logo.svg\",\"sponsor_logo_image_url_dark_theme\":\"/logo-dark.svg\",\"sponsor_type\":\"partner\",\"body_pl\":\"Body\",\"version\":\"1\"}";
    private const string PersonContent = "{\"koalicjant_profile_image_url\":\"/profile.png\",\"body_pl\":\"Body\",\"version\":\"1\"}";

    [Theory]
    [MemberData(nameof(EmojiTestCases.All), MemberType = typeof(EmojiTestCases))]
    public void EveryCmsNameValidatorRejectsEmoji(string emoji)
    {
        AssertError(new CreatePostRequestDtoValidator(), new CreatePostRequestDto(Guid.NewGuid(), emoji, PostContent, true), "Name", KoalaValidationErrorCodes.PostNameInvalidCharacter, GenericNameMessage);
        AssertError(new UpdatePostRequestDtoValidator(), new UpdatePostRequestDto(Guid.NewGuid(), emoji, PostContent, true, 1), "Name", KoalaValidationErrorCodes.PostNameInvalidCharacter, GenericNameMessage);
        AssertError(new CreateSponsorRequestDtoValidator(), new CreateSponsorRequestDto(emoji, SponsorContent, true), "Name", KoalaValidationErrorCodes.SponsorNameInvalidCharacter, GenericNameMessage);
        AssertError(new UpdateSponsorRequestDtoValidator(), new UpdateSponsorRequestDto(emoji, SponsorContent, true, 1), "Name", KoalaValidationErrorCodes.SponsorNameInvalidCharacter, GenericNameMessage);
        AssertError(new CreatePublicFileRequestDtoValidator(), new CreatePublicFileRequestDto(emoji, null, TestFile()), "Name", KoalaValidationErrorCodes.PublicFileNameInvalidCharacter, GenericNameMessage);
        AssertError(new UpdatePublicFileRequestDtoValidator(), new UpdatePublicFileRequestDto(emoji, null), "Name", KoalaValidationErrorCodes.PublicFileNameInvalidCharacter, GenericNameMessage);
        AssertError(new PostQueryDtoDtoValidator(), new PostQueryDto(null, emoji, null), "Name", KoalaValidationErrorCodes.PostNameInvalidCharacter, GenericNameMessage);
        AssertError(new PublicFileQueryDtoValidator(), new PublicFileQueryDto(null, emoji), "Name", KoalaValidationErrorCodes.PublicFileNameInvalidCharacter, GenericNameMessage);

        AssertError(new UpsertKoalicjantRequestDtoValidator(), Person(first: emoji), "NameFirst", KoalaValidationErrorCodes.NameFirstInvalidCharacter, FirstNameMessage);
        AssertError(new UpsertKoalicjantRequestDtoValidator(), Person(last: emoji), "NameLast", KoalaValidationErrorCodes.NameLastInvalidCharacter, LastNameMessage);
    }

    [Theory]
    [InlineData("A + B #42?.,! / (draft) = _")]
    [InlineData("\u0141\u00F3d\u017A 2026")]
    [InlineData("\u6771\u4EAC 2026")]
    public void GenericCmsNamesAcceptUnicodeLettersDigitsAndBasicPunctuation(string value)
    {
        ValidationAssertions.IsValid(new CreatePostRequestDtoValidator(), new CreatePostRequestDto(Guid.NewGuid(), value, PostContent, true));
        ValidationAssertions.IsValid(new UpdatePostRequestDtoValidator(), new UpdatePostRequestDto(Guid.NewGuid(), value, PostContent, true, 1));
        ValidationAssertions.IsValid(new CreateSponsorRequestDtoValidator(), new CreateSponsorRequestDto(value, SponsorContent, true));
        ValidationAssertions.IsValid(new UpdateSponsorRequestDtoValidator(), new UpdateSponsorRequestDto(value, SponsorContent, true, 1));
        ValidationAssertions.IsValid(new CreatePublicFileRequestDtoValidator(), new CreatePublicFileRequestDto(value, null, TestFile()));
        ValidationAssertions.IsValid(new UpdatePublicFileRequestDtoValidator(), new UpdatePublicFileRequestDto(value, null));
        ValidationAssertions.IsValid(new PostQueryDtoDtoValidator(), new PostQueryDto(null, value, null));
        ValidationAssertions.IsValid(new PublicFileQueryDtoValidator(), new PublicFileQueryDto(null, value));
    }

    [Theory]
    [InlineData(1)] [InlineData(99)] [InlineData(100)]
    public void EveryCmsGenericNameValidatorAcceptsLengthThroughOneHundred(int length)
    {
        var value = new string('N', length);
        GenericCmsNamesAcceptUnicodeLettersDigitsAndBasicPunctuation(value);
    }

    [Fact]
    public void EveryCmsGenericNameValidatorRejectsLengthOneHundredAndOne()
    {
        var value = new string('N', 101);
        AssertError(new CreatePostRequestDtoValidator(), new CreatePostRequestDto(Guid.NewGuid(), value, PostContent, true), "Name", KoalaValidationErrorCodes.PostNameTooLong, "Name field cannot be larger than 100 characters!");
        AssertError(new UpdatePostRequestDtoValidator(), new UpdatePostRequestDto(Guid.NewGuid(), value, PostContent, true, 1), "Name", KoalaValidationErrorCodes.PostNameTooLong, "Name field cannot be larger than 100 characters!");
        AssertError(new CreateSponsorRequestDtoValidator(), new CreateSponsorRequestDto(value, SponsorContent, true), "Name", KoalaValidationErrorCodes.SponsorNameTooLong, "Name field cannot be larger than 100 characters!");
        AssertError(new UpdateSponsorRequestDtoValidator(), new UpdateSponsorRequestDto(value, SponsorContent, true, 1), "Name", KoalaValidationErrorCodes.SponsorNameTooLong, "Name field cannot be larger than 100 characters!");
        AssertError(new CreatePublicFileRequestDtoValidator(), new CreatePublicFileRequestDto(value, null, TestFile()), "Name", KoalaValidationErrorCodes.PublicFileNameTooLong, "Name field cannot be larger than 100 characters!");
        AssertError(new UpdatePublicFileRequestDtoValidator(), new UpdatePublicFileRequestDto(value, null), "Name", KoalaValidationErrorCodes.PublicFileNameTooLong, "Name field cannot be larger than 100 characters!");
        AssertError(new PostQueryDtoDtoValidator(), new PostQueryDto(null, value, null), "Name", KoalaValidationErrorCodes.PostNameTooLong, "Name field cannot be larger than 100 characters!");
        AssertError(new PublicFileQueryDtoValidator(), new PublicFileQueryDto(null, value), "Name", KoalaValidationErrorCodes.PublicFileNameTooLong, "Name field cannot be larger than 100 characters!");
    }

    [Theory]
    [InlineData("Jean-Luc", "O'Connor")]
    [InlineData("D\u2019Arcy", "Smith-Jones")]
    public void CmsPersonNamesAcceptNamePunctuation(string first, string last) =>
        ValidationAssertions.IsValid(new UpsertKoalicjantRequestDtoValidator(), Person(first, last));

    private static UpsertKoalicjantRequestDto Person(string first = "Anna", string last = "Nowak") =>
        new(first, last, PersonContent, true);

    private static IFormFile TestFile() => new FormFile(new MemoryStream([1]), 0, 1, "File", "asset.txt")
    {
        Headers = new HeaderDictionary(),
        ContentType = "text/plain"
    };

    private const string GenericNameMessage = "Name field can contain letters, numbers, spaces, and punctuation, but no emoji!";
    private const string FirstNameMessage = "NameFirst field can only contain letters, spaces, hyphens, or apostrophes (no emoji)!";
    private const string LastNameMessage = "NameLast field can only contain letters, spaces, hyphens, or apostrophes (no emoji)!";

    private static void AssertError<T>(IValidator<T> validator, T model, string property, string code, string message)
    {
        var result = validator.Validate(model);
        Assert.Contains(result.Errors, error => error.PropertyName == property && error.ErrorCode == code && error.ErrorMessage == message);
    }
}
