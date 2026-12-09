using koala.src.Modules.Cms.Dtos;
using koala.src.Shared;
using Xunit;

namespace koala.src.Modules.Cms.Tests.ValidationTests;

public class UpdateKoalicjantRequestDtoValidationTests
{
    private const string ValidContent = "{\"koalicjant_profile_image_url\":\"/profile.png\",\"body_pl\":\"Opis\",\"version\":\"1\"}";
    private static UpsertKoalicjantRequestDtoValidator Validator => new();
    private static UpsertKoalicjantRequestDto Model(string first = "Anna", string last = "Nowak", string? content = null, bool visible = true) => new(first, last, content ?? ValidContent, visible);

    [Fact]
    public void AcceptsValidDto() => ValidationAssertions.IsValid(Validator, Model());

    [Theory]
    [InlineData("first", "", KoalaValidationErrorCodes.NameFirstEmpty, "NameFirst field cannot be empty!")]
    [InlineData("first", " ", KoalaValidationErrorCodes.NameFirstEmpty, "NameFirst field cannot be empty!")]
    [InlineData("first", "Anna_", KoalaValidationErrorCodes.NameFirstInvalidCharacter, "NameFirst field can only contain letters, spaces, hyphens, or apostrophes (no emoji)!")]
    [InlineData("last", "", KoalaValidationErrorCodes.NameLastEmpty, "NameLast field cannot be empty!")]
    [InlineData("last", " ", KoalaValidationErrorCodes.NameLastEmpty, "NameLast field cannot be empty!")]
    [InlineData("last", "Nowak.", KoalaValidationErrorCodes.NameLastInvalidCharacter, "NameLast field can only contain letters, spaces, hyphens, or apostrophes (no emoji)!")]
    public void ValidatesRequiredPersonNames(string field, string value, string code, string message)
    {
        var dto = field == "first" ? Model(first: value) : Model(last: value);
        ValidationAssertions.HasError(Validator, dto, code, message);
    }

    [Theory]
    [InlineData("first", 1, false)] [InlineData("first", 99, false)] [InlineData("first", 100, false)] [InlineData("first", 101, true)]
    [InlineData("last", 1, false)] [InlineData("last", 99, false)] [InlineData("last", 100, false)] [InlineData("last", 101, true)]
    public void EnforcesPersonNameLength(string field, int length, bool tooLong)
    {
        var value = new string('A', length);
        var dto = field == "first" ? Model(first: value) : Model(last: value);
        if (!tooLong)
        {
            ValidationAssertions.IsValid(Validator, dto);
            return;
        }

        var code = field == "first" ? KoalaValidationErrorCodes.NameFirstTooLong : KoalaValidationErrorCodes.NameLastTooLong;
        var message = field == "first" ? "NameFirst field cannot be larger than 100 characters!" : "NameLast field cannot be larger than 100 characters!";
        ValidationAssertions.HasError(Validator, dto, code, message);
    }

    [Theory]
    [InlineData("Jean-Luc", "O'Connor")]
    [InlineData("D\u2019Arcy", "\u0141ucja\u017B")]
    [InlineData("\u017B\u00F3\u0142\u0107", "Van der Berg")]
    public void AcceptsUnicodeLettersSpacesHyphensAndApostrophes(string first, string last) =>
        ValidationAssertions.IsValid(Validator, Model(first, last));

    [Theory]
    [InlineData("")]
    [InlineData(" ")]
    [InlineData("\t")]
    public void RejectsEmptyContent(string content) =>
        ValidationAssertions.HasError(Validator, Model(content: content), KoalaValidationErrorCodes.ContentJsonEmpty, "ContentJson field cannot be empty!");

    [Theory]
    [InlineData("{")]
    [InlineData("null")]
    [InlineData("[]")]
    [InlineData("\"text\"")]
    public void RejectsMalformedJsonAndNonObjectRoots(string content) =>
        ValidationAssertions.HasError(Validator, Model(content: content), KoalaValidationErrorCodes.ContentJsonInvalid, "ContentJson field must be a valid json!");

    [Theory]
    [InlineData("koalicjant_profile_image_url", KoalaValidationErrorCodes.ContentJsonKoalicjantProfileImageUrlFieldInvalid, "profile_image_url")]
    [InlineData("body_pl", KoalaValidationErrorCodes.ContentJsonBodyPLFieldInvalid, "body_pl")]
    [InlineData("version", KoalaValidationErrorCodes.ContentJsonVersionFieldInvalid, "version")]
    public void RequiresEveryContentProperty(string key, string code, string label)
    {
        var fields = new Dictionary<string, string>
        {
            ["koalicjant_profile_image_url"] = "image",
            ["body_pl"] = "body",
            ["version"] = "1"
        };
        fields.Remove(key);
        ValidationAssertions.HasError(Validator, Model(content: System.Text.Json.JsonSerializer.Serialize(fields)), code,
            $"ContentJson filed must contain valid '{label}' field!");
    }

    [Theory]
    [InlineData("koalicjant_profile_image_url", "null", KoalaValidationErrorCodes.ContentJsonKoalicjantProfileImageUrlFieldInvalid, "profile_image_url")]
    [InlineData("koalicjant_profile_image_url", "1", KoalaValidationErrorCodes.ContentJsonKoalicjantProfileImageUrlFieldInvalid, "profile_image_url")]
    [InlineData("body_pl", "[]", KoalaValidationErrorCodes.ContentJsonBodyPLFieldInvalid, "body_pl")]
    [InlineData("version", "1", KoalaValidationErrorCodes.ContentJsonVersionFieldInvalid, "version")]
    public void RequiresContentPropertiesToBeNonEmptyStrings(string key, string value, string code, string label)
    {
        var json = $"{{\"koalicjant_profile_image_url\":\"image\",\"body_pl\":\"body\",\"version\":\"1\",\"{key}\":{value}}}";
        ValidationAssertions.HasError(Validator, Model(content: json), code, $"ContentJson filed must contain valid '{label}' field!");
    }
}
