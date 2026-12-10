using System.Text.Json;
using FluentValidation;
using koala.src.Shared;

namespace koala.src.Modules.Cms.Dtos
{
    public record UpdatePostRequestDto
    (
        Guid EditionId,
        string Name,
        string ContentJson,
        bool IsVisible,
        int Version
    );
    
    public class UpdatePostRequestDtoValidator : AbstractValidator<UpdatePostRequestDto>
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
        public UpdatePostRequestDtoValidator()
        {
            RuleFor(x => x.Name)
                .Cascade(CascadeMode.Stop)
                .NotEmpty()
                .WithErrorCode(KoalaValidationErrorCodes.PostNameEmpty)
                .WithMessage("Name field cannot be empty!")

                .MaximumLength(100)
                .WithErrorCode(KoalaValidationErrorCodes.PostNameTooLong)
                .WithMessage("Name field cannot be larger than 100 characters!")

                .Matches(@"\A(?![\s\S]*[\uFE0E\uFE0F\u20E3\u203C\u2049\u3030\u303D])[\p{L}\p{M}\p{N}\p{P}\p{Zs}\x21-\x2F\x3A-\x40\x5B-\x60\x7B-\x7E]+\z")
                .WithErrorCode(KoalaValidationErrorCodes.PostNameInvalidCharacter)
                .WithMessage("Name field can contain letters, numbers, spaces, and punctuation, but no emoji!");

            RuleFor(x => x.EditionId)
                .NotEmpty()
                .WithErrorCode(KoalaValidationErrorCodes.TeamEditionIdEmpty)
                .WithMessage("EditionId field cannot be empty!")

                .NotEqual(Guid.Empty)
                .WithErrorCode(KoalaValidationErrorCodes.TeamEditionIdInvalid)
                .WithMessage("EditionId field must be a valid Guid7 ID!");

            RuleFor(x => x.ContentJson)
                .NotEmpty()
                .WithErrorCode(KoalaValidationErrorCodes.ContentJsonEmpty)
                .WithMessage("ContentJson field cannot be empty!")

                .Must(IsValidJson)
                .WithErrorCode(KoalaValidationErrorCodes.ContentJsonInvalid)
                .WithMessage("ContentJson field must be a valid json!")

                .Must(HasNonEmptyStringProperty("title_pl"))
                .WithErrorCode(KoalaValidationErrorCodes.ContentJsonTitlePLFieldInvalid)
                .WithMessage("ContentJson filed must contain valid 'title_pl' field!")

                .Must(HasNonEmptyStringProperty("body_pl"))
                .WithErrorCode(KoalaValidationErrorCodes.ContentJsonBodyPLFieldInvalid)
                .WithMessage("ContentJson filed must contain valid 'body_pl' field!")

                .Must(HasNonEmptyStringProperty("version"))
                .WithErrorCode(KoalaValidationErrorCodes.ContentJsonVersionFieldInvalid)
                .WithMessage("ContentJson filed must contain valid 'version' field!");
            
            RuleFor(x => x.Version)
                .GreaterThan(0)
                .WithErrorCode(KoalaValidationErrorCodes.ResourceVersionInvalid)
                .WithMessage("Version cannot be 0 or less");
        }
    }
}

