using System.Text.Json;
using FluentValidation;
using koala.src.Shared;

namespace koala.src.Modules.Cms.Dtos
{
    public record CreateSponsorRequestDto
    (
        string Name,
        string ContentJson,
        bool IsVisible
    );

    public class CreateSponsorRequestDtoValidator : AbstractValidator<CreateSponsorRequestDto>
    {
        private static bool IsValidJson(string? content)
        {
            if (string.IsNullOrWhiteSpace(content))
            {
                return false;
            }
        
            try
            {
                using var doc = JsonDocument.Parse(content);
                return doc.RootElement.ValueKind == JsonValueKind.Object;
            }
            catch
            {
                return false;
            }
        }
        
        private static Func<string?, bool> HasNonEmptyStringProperty(string propertyName)
        {
            return content =>
            {
                if (string.IsNullOrWhiteSpace(content))
                {
                    return false;
                }
        
                try
                {
                    using var doc = JsonDocument.Parse(content);
        
                    return doc.RootElement.TryGetProperty(propertyName, out var property)
                        && property.ValueKind == JsonValueKind.String
                        && !string.IsNullOrWhiteSpace(property.GetString());
                }
                catch
                {
                    return false;
                }
            };
        }
        private static Func<string?, bool> HasStringOrNullProperty(string propertyName)
        {
            return content =>
            {
                if (string.IsNullOrWhiteSpace(content))
                    return false;

                try
                {
                    using var doc = JsonDocument.Parse(content);

                    return doc.RootElement.TryGetProperty(propertyName, out var property)
                        && (property.ValueKind == JsonValueKind.String
                            || property.ValueKind == JsonValueKind.Null);
                }
                catch
                {
                    return false;
                }
            };
        }
        public CreateSponsorRequestDtoValidator()
        {
            RuleFor(x => x.Name)
                .Cascade(CascadeMode.Stop)
                .NotEmpty()
                .WithErrorCode(KoalaValidationErrorCodes.SponsorNameEmpty)
                .WithMessage("Name field cannot be empty!")

                .MaximumLength(100)
                .WithErrorCode(KoalaValidationErrorCodes.SponsorNameTooLong)
                .WithMessage("Name field cannot be larger than 100 characters!")

                .Matches(@"\A(?![\s\S]*[\uFE0E\uFE0F\u20E3\u203C\u2049\u3030\u303D])[\p{L}\p{M}\p{N}\p{P}\p{Zs}\x21-\x2F\x3A-\x40\x5B-\x60\x7B-\x7E]+\z")
                .WithErrorCode(KoalaValidationErrorCodes.SponsorNameInvalidCharacter)
                .WithMessage("Name field can contain letters, numbers, spaces, and punctuation, but no emoji!");

            RuleFor(x => x.ContentJson)
                .NotEmpty()
                .WithErrorCode(KoalaValidationErrorCodes.ContentJsonEmpty)
                .WithMessage("ContentJson field cannot be empty!")

                .Must(IsValidJson)
                .WithErrorCode(KoalaValidationErrorCodes.ContentJsonInvalid)
                .WithMessage("ContentJson field must be a valid json!")

                .Must(HasStringOrNullProperty("sponsor_web_url"))
                .WithErrorCode(KoalaValidationErrorCodes.ContentJsonSponsorWebUrlFieldInvalid)
                .WithMessage("ContentJson filed must contain valid string for 'sponsor_web_url' or null!")

                .Must(HasStringOrNullProperty("sponsor_logo_image_url_light_theme"))
                .WithErrorCode(KoalaValidationErrorCodes.ContentJsonSponsorLogoImageUrlFieldInvalid)
                .WithMessage("ContentJson filed must contain valid string for 'sponsor_logo_image_url_light_theme' or null!")

                .Must(HasStringOrNullProperty("sponsor_logo_image_url_dark_theme"))
                .WithErrorCode(KoalaValidationErrorCodes.ContentJsonSponsorLogoImageUrlFieldInvalid)
                .WithMessage("ContentJson filed must contain valid string for 'sponsor_logo_image_url_dark_theme' or null!")

                .Must(HasStringOrNullProperty("sponsor_type"))
                .WithErrorCode(KoalaValidationErrorCodes.ContentJsonSponsorLogoImageUrlFieldInvalid)
                .WithMessage("ContentJson filed must contain valid string for 'sponsor_type' or null!")

                .Must(HasNonEmptyStringProperty("body_pl"))
                .WithErrorCode(KoalaValidationErrorCodes.ContentJsonBodyPLFieldInvalid)
                .WithMessage("ContentJson filed must contain valid 'body_pl' field!")

                .Must(HasNonEmptyStringProperty("version"))
                .WithErrorCode(KoalaValidationErrorCodes.ContentJsonVersionFieldInvalid)
                .WithMessage("ContentJson filed must contain valid 'version' field!");
        }
    }
}
