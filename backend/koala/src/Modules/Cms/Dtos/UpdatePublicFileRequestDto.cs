using FluentValidation;
using koala.src.Shared;

namespace koala.src.Modules.Cms.Dtos
{
    public record UpdatePublicFileRequestDto
    (
        string Name,
        string? Description
    );

    public class UpdatePublicFileRequestDtoValidator : AbstractValidator<UpdatePublicFileRequestDto>
    {
        private const long MaxFileSizeBytes = 10 * 1024 * 1024;

        public UpdatePublicFileRequestDtoValidator()
        {
            RuleFor(x => x.Name)
                .Cascade(CascadeMode.Stop)
                .NotEmpty()
                .WithErrorCode(KoalaValidationErrorCodes.PublicFileNameEmpty)
                .WithMessage("Name field cannot be empty!")

                .MaximumLength(100)
                .WithErrorCode(KoalaValidationErrorCodes.PublicFileNameTooLong)
                .WithMessage("Name field cannot be larger than 100 characters!")

                .Matches(@"\A(?![\s\S]*[\uFE0E\uFE0F\u20E3\u203C\u2049\u3030\u303D])[\p{L}\p{M}\p{N}\p{P}\p{Zs}\x21-\x2F\x3A-\x40\x5B-\x60\x7B-\x7E]+\z")
                .WithErrorCode(KoalaValidationErrorCodes.PublicFileNameInvalidCharacter)
                .WithMessage("Name field can contain letters, numbers, spaces, and punctuation, but no emoji!");

            RuleFor(x => x.Description)
                .Cascade(CascadeMode.Stop)
                .NotEmpty()
                .WithErrorCode(KoalaValidationErrorCodes.PublicFileDescriptionEmpty)
                .WithMessage("Description field cannot be empty when not null!")
                .When(x => x.Description != null);
        }
    }
}
