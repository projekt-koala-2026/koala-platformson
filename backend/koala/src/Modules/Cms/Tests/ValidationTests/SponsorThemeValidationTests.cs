using System.Text.Json.Nodes;
using koala.src.Modules.Cms.Dtos;
using koala.src.Shared;
using Xunit;

namespace koala.src.Modules.Cms.Tests.ValidationTests;

public class SponsorThemeValidationTests
{
    private const string Light = "sponsor_logo_image_url_light_theme";
    private const string Dark = "sponsor_logo_image_url_dark_theme";
    private const string Legacy = "sponsor_logo_image_url";

    public enum LogoCase
    {
        DistinctLogos, SameLogo, LightOnly, DarkOnly, NoLogos, EmptyDark, RelativeDark, LegacyAlongsideThemes,
        MissingDark, NeitherTheme, LegacyOnly, LegacyAndLight, LegacyAndDark, WrongCaseDark,
        BooleanDark, NumericDark, ObjectDark, ArrayDark, BooleanLight, BothWrongType
    }

    public static IEnumerable<object[]> ThemeCases() =>
        from update in new[] { false, true }
        from testCase in Enum.GetValues<LogoCase>()
        select new object[] { update, testCase };

    [Theory]
    [MemberData(nameof(ThemeCases))]
    public void ValidatesEachLogoFieldIndependentlyForCreateAndUpdate(bool update, LogoCase testCase)
    {
        var fields = new JsonObject
        {
            ["sponsor_web_url"] = "https://sponsor.example.test",
            ["sponsor_type"] = "partner",
            ["body_pl"] = "Opis",
            ["version"] = "1",
            [Light] = "https://cdn.example.test/logo-light.svg",
            [Dark] = "https://cdn.example.test/logo-dark.svg"
        };
        var expectedFields = ConfigureLogos(fields, testCase);
        var content = fields.ToJsonString();

        var result = update
            ? new UpdateSponsorRequestDtoValidator().Validate(new UpdateSponsorRequestDto("Sponsor", content, true, 1))
            : new CreateSponsorRequestDtoValidator().Validate(new CreateSponsorRequestDto("Sponsor", content, true));

        Assert.Equal(expectedFields.Length, result.Errors.Count);
        foreach (var field in expectedFields)
        {
            Assert.Contains(result.Errors, error =>
                error.PropertyName == "ContentJson" &&
                error.ErrorCode == KoalaValidationErrorCodes.ContentJsonSponsorLogoImageUrlFieldInvalid &&
                error.ErrorMessage.Contains($"'{field}'", StringComparison.Ordinal));
        }
    }

    private static string[] ConfigureLogos(JsonObject fields, LogoCase testCase)
    {
        switch (testCase)
        {
            case LogoCase.DistinctLogos:
                return [];
            case LogoCase.SameLogo:
                fields[Dark] = fields[Light]?.GetValue<string>();
                return [];
            case LogoCase.LightOnly:
                fields[Dark] = null;
                return [];
            case LogoCase.DarkOnly:
                fields[Light] = null;
                return [];
            case LogoCase.NoLogos:
                fields[Light] = fields[Dark] = null;
                return [];
            case LogoCase.EmptyDark:
                fields[Dark] = "";
                return [];
            case LogoCase.RelativeDark:
                fields[Dark] = "/media/logo-dark.svg";
                return [];
            case LogoCase.LegacyAlongsideThemes:
                fields[Legacy] = "/media/legacy.svg";
                return [];
            case LogoCase.MissingDark:
                fields.Remove(Dark);
                return [Dark];
            case LogoCase.NeitherTheme:
                fields.Remove(Light);
                fields.Remove(Dark);
                return [Light, Dark];
            case LogoCase.LegacyOnly:
                fields[Legacy] = "/media/legacy.svg";
                fields.Remove(Light);
                fields.Remove(Dark);
                return [Light, Dark];
            case LogoCase.LegacyAndLight:
                fields[Legacy] = "/media/legacy.svg";
                fields.Remove(Dark);
                return [Dark];
            case LogoCase.LegacyAndDark:
                fields[Legacy] = "/media/legacy.svg";
                fields.Remove(Light);
                return [Light];
            case LogoCase.WrongCaseDark:
                fields[Dark.ToUpperInvariant()] = fields[Dark]?.DeepClone();
                fields.Remove(Dark);
                return [Dark];
            case LogoCase.BooleanDark:
                fields[Dark] = false;
                return [Dark];
            case LogoCase.NumericDark:
                fields[Dark] = 123;
                return [Dark];
            case LogoCase.ObjectDark:
                fields[Dark] = new JsonObject { ["url"] = "/media/logo.svg" };
                return [Dark];
            case LogoCase.ArrayDark:
                fields[Dark] = new JsonArray("/media/logo.svg");
                return [Dark];
            case LogoCase.BooleanLight:
                fields[Light] = true;
                return [Light];
            case LogoCase.BothWrongType:
                fields[Light] = false;
                fields[Dark] = 123;
                return [Light, Dark];
            default:
                throw new ArgumentOutOfRangeException(nameof(testCase));
        }
    }
}
