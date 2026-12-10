using FluentValidation;
using koala.src.Shared;

namespace koala.src.Modules.Cms.Dtos
{
    public record PublicFileQueryDto
    (
        string? Type,
        string? Name
    );

    public class PublicFileQueryDtoValidator : AbstractValidator<PublicFileQueryDto>
    {
        public PublicFileQueryDtoValidator()
        {
            RuleFor(x => x.Name)
                .Cascade(CascadeMode.Stop)
                .NotEmpty()
                .When(x => x.Name != null)
                .WithErrorCode(KoalaValidationErrorCodes.PublicFileNameEmpty)
                .WithMessage("Name field cannot be empty when provided!");

            RuleFor(x => x.Name)
                .MaximumLength(100)
                .When(x => !string.IsNullOrEmpty(x.Name))
                .WithErrorCode(KoalaValidationErrorCodes.PublicFileNameTooLong)
                .WithMessage("Name field cannot be larger than 100 characters!");

            RuleFor(x => x.Name)
                .Matches(@"\A(?![\s\S]*[\uFE0E\uFE0F\u20E3\u203C\u2049\u3030\u303D])[\p{L}\p{M}\p{N}\p{P}\p{Zs}\x21-\x2F\x3A-\x40\x5B-\x60\x7B-\x7E]+\z")
                .When(x => !string.IsNullOrEmpty(x.Name))
                .WithErrorCode(KoalaValidationErrorCodes.PublicFileNameInvalidCharacter)
                .WithMessage("Name field can contain letters, numbers, spaces, and punctuation, but no emoji!");
        }
    }
}
