using koala.src.Modules.Cms.Dtos;
using koala.src.Shared;
using Xunit;

namespace koala.src.Modules.Cms.Tests.ValidationTests;

public class CreateSponsorRequestDtoValidationTests
{
    private const string ValidContent = "{\"sponsor_web_url\":\"https://example.test\",\"sponsor_logo_image_url_light_theme\":\"/logo.svg\",\"sponsor_logo_image_url_dark_theme\":\"/logo-dark.svg\",\"sponsor_type\":\"partner\",\"body_pl\":\"Opis\",\"version\":\"1\"}";
    private static CreateSponsorRequestDtoValidator Validator => new();
    private static CreateSponsorRequestDto Model(string name = "Sponsor", string? content = null) => new(name, content ?? ValidContent, true);

    [Fact] public void AcceptsValidDto() => ValidationAssertions.IsValid(Validator, Model());
    [Theory]
    [InlineData("", KoalaValidationErrorCodes.SponsorNameEmpty, "Name field cannot be empty!")]
    [InlineData(" ", KoalaValidationErrorCodes.SponsorNameEmpty, "Name field cannot be empty!")]
    [InlineData("\U0001F642", KoalaValidationErrorCodes.SponsorNameInvalidCharacter, "Name field can contain letters, numbers, spaces, and punctuation, but no emoji!")]
    public void ValidatesName(string name, string code, string message) => ValidationAssertions.HasError(Validator, Model(name), code, message);

    [Theory]
    [InlineData("1 Sponsor")]
    [InlineData("Sponsor_One")]
    [InlineData("Sponsor! / #1? & + =")]
    [InlineData("\u0141\u00F3d\u017A 2026")]
    public void AcceptsUnicodeLettersNumbersAndBasicPunctuation(string name) => ValidationAssertions.IsValid(Validator, Model(name));

    [Theory] [InlineData(1, false)] [InlineData(99, false)] [InlineData(100, false)] [InlineData(101, true)] [InlineData(200, true)]
    public void EnforcesNameLengthBoundary(int length, bool invalid)
    {
        var dto = Model(new string('S', length));
        if (invalid) ValidationAssertions.HasError(Validator, dto, KoalaValidationErrorCodes.SponsorNameTooLong, "Name field cannot be larger than 100 characters!");
        else ValidationAssertions.IsValid(Validator, dto);
    }
    [Theory] [InlineData("")] [InlineData(" ")] [InlineData("\t\n")]
    public void RejectsEmptyJson(string json) => ValidationAssertions.HasError(Validator, Model(content: json), KoalaValidationErrorCodes.ContentJsonEmpty, "ContentJson field cannot be empty!");
    [Theory] [InlineData("{")] [InlineData("nope")] [InlineData("null")] [InlineData("[]")] [InlineData("42")] [InlineData("\"string\"")]
    public void RejectsMalformedJsonAndNonObjectRoot(string json) => ValidationAssertions.HasError(Validator, Model(content: json), KoalaValidationErrorCodes.ContentJsonInvalid, "ContentJson field must be a valid json!");
    [Theory]
    [InlineData("sponsor_web_url", "sponsor_web_url", KoalaValidationErrorCodes.ContentJsonSponsorWebUrlFieldInvalid)]
    [InlineData("sponsor_logo_image_url_light_theme", "sponsor_logo_image_url_light_theme", KoalaValidationErrorCodes.ContentJsonSponsorLogoImageUrlFieldInvalid)]
    [InlineData("sponsor_type", "sponsor_type", KoalaValidationErrorCodes.ContentJsonSponsorLogoImageUrlFieldInvalid)]
    [InlineData("body_pl", "body_pl", KoalaValidationErrorCodes.ContentJsonBodyPLFieldInvalid)]
    [InlineData("version", "version", KoalaValidationErrorCodes.ContentJsonVersionFieldInvalid)]
    public void RejectsMissingRequiredJsonProperty(string key, string label, string code)
    {
        var fields = new Dictionary<string, string> { ["sponsor_web_url"] = "url", ["sponsor_logo_image_url_light_theme"] = "logo", ["sponsor_logo_image_url_dark_theme"] = "logo-dark", ["sponsor_type"] = "partner", ["body_pl"] = "body", ["version"] = "1" };
        fields.Remove(key);
        var message = key is "sponsor_web_url" or "sponsor_logo_image_url_light_theme" or "sponsor_type"
            ? $"ContentJson filed must contain valid string for '{key}' or null!"
            : $"ContentJson filed must contain valid '{label}' field!";
        ValidationAssertions.HasError(Validator, Model(content: System.Text.Json.JsonSerializer.Serialize(fields)), code, message);
    }
    [Theory]
    [InlineData("sponsor_web_url", "1")] [InlineData("sponsor_web_url", "{}")] [InlineData("sponsor_web_url", "[]")]
    [InlineData("sponsor_logo_image_url_light_theme", "1")] [InlineData("sponsor_logo_image_url_light_theme", "{}")] [InlineData("sponsor_logo_image_url_light_theme", "[]")]
    [InlineData("sponsor_type", "1")] [InlineData("sponsor_type", "{}")] [InlineData("sponsor_type", "[]")]
    [InlineData("body_pl", "null")] [InlineData("body_pl", "1")] [InlineData("body_pl", "{}")] [InlineData("body_pl", "[]")]
    [InlineData("version", "null")] [InlineData("version", "1")] [InlineData("version", "{}")] [InlineData("version", "[]")]
    public void RequiresJsonPropertyToBeAString(string key, string encoded)
    {
        var json = $"{{\"sponsor_web_url\":\"url\",\"sponsor_logo_image_url_light_theme\":\"logo\",\"sponsor_logo_image_url_dark_theme\":\"logo-dark\",\"sponsor_type\":\"partner\",\"body_pl\":\"body\",\"version\":\"1\",\"{key}\":{encoded}}}";
        var code = key switch { "sponsor_web_url" => KoalaValidationErrorCodes.ContentJsonSponsorWebUrlFieldInvalid, "sponsor_logo_image_url_light_theme" or "sponsor_type" => KoalaValidationErrorCodes.ContentJsonSponsorLogoImageUrlFieldInvalid, "body_pl" => KoalaValidationErrorCodes.ContentJsonBodyPLFieldInvalid, _ => KoalaValidationErrorCodes.ContentJsonVersionFieldInvalid };
        var message = key is "sponsor_web_url" or "sponsor_logo_image_url_light_theme" or "sponsor_type"
            ? $"ContentJson filed must contain valid string for '{key}' or null!"
            : $"ContentJson filed must contain valid '{key}' field!";
        ValidationAssertions.HasError(Validator, Model(content: json), code, message);
    }

    [Fact]
    public void OptionalSponsorUrlsAndTypeMayBeNull()
    {
        var json = "{\"sponsor_web_url\":null,\"sponsor_logo_image_url_light_theme\":null,\"sponsor_logo_image_url_dark_theme\":null,\"sponsor_type\":null,\"body_pl\":\"Opis\",\"version\":\"1\"}";
        ValidationAssertions.IsValid(Validator, Model(content: json));
    }
    [Theory]
    [InlineData("body_pl", "")] [InlineData("body_pl", " ")] [InlineData("version", "")] [InlineData("version", " ")]
    public void RejectsWhitespaceOnlyJsonStrings(string key, string value)
    {
        var fields = new Dictionary<string, string> { ["sponsor_web_url"] = "url", ["sponsor_logo_image_url_light_theme"] = "logo", ["sponsor_logo_image_url_dark_theme"] = "logo-dark", ["sponsor_type"] = "partner", ["body_pl"] = "body", ["version"] = "1", [key] = value };
        var code = key switch { "sponsor_web_url" => KoalaValidationErrorCodes.ContentJsonSponsorWebUrlFieldInvalid, "sponsor_logo_image_url_light_theme" or "sponsor_type" => KoalaValidationErrorCodes.ContentJsonSponsorLogoImageUrlFieldInvalid, "body_pl" => KoalaValidationErrorCodes.ContentJsonBodyPLFieldInvalid, _ => KoalaValidationErrorCodes.ContentJsonVersionFieldInvalid };
        ValidationAssertions.HasError(Validator, Model(content: System.Text.Json.JsonSerializer.Serialize(fields)), code, $"ContentJson filed must contain valid '{key}' field!");
    }
    [Fact]
    public void ReportsAllJsonFieldErrorsAtOnce()
    {
        var result = Validator.Validate(Model(content: "{}"));
        Assert.Contains(result.Errors, e => e.ErrorCode == KoalaValidationErrorCodes.ContentJsonSponsorWebUrlFieldInvalid);
        Assert.Contains(result.Errors, e => e.ErrorCode == KoalaValidationErrorCodes.ContentJsonSponsorLogoImageUrlFieldInvalid);
        Assert.Contains(result.Errors, e => e.ErrorCode == KoalaValidationErrorCodes.ContentJsonSponsorLogoImageUrlFieldInvalid && e.ErrorMessage.Contains("sponsor_type"));
        Assert.Contains(result.Errors, e => e.ErrorCode == KoalaValidationErrorCodes.ContentJsonBodyPLFieldInvalid);
        Assert.Contains(result.Errors, e => e.ErrorCode == KoalaValidationErrorCodes.ContentJsonVersionFieldInvalid);
    }

    [Fact]
    public void MalformedJsonReturnsSyntaxAndRequiredPropertyFailures()
    {
        var result = Validator.Validate(Model(content: "{"));
        Assert.Contains(result.Errors, e => e.ErrorCode == KoalaValidationErrorCodes.ContentJsonInvalid);
        Assert.Contains(result.Errors, e => e.ErrorCode == KoalaValidationErrorCodes.ContentJsonSponsorWebUrlFieldInvalid);
        Assert.Contains(result.Errors, e => e.ErrorCode == KoalaValidationErrorCodes.ContentJsonSponsorLogoImageUrlFieldInvalid);
        Assert.Contains(result.Errors, e => e.ErrorCode == KoalaValidationErrorCodes.ContentJsonBodyPLFieldInvalid);
        Assert.Contains(result.Errors, e => e.ErrorCode == KoalaValidationErrorCodes.ContentJsonVersionFieldInvalid);
    }
}
