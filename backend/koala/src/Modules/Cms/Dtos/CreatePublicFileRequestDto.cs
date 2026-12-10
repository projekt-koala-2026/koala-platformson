using FluentValidation;
using koala.src.Shared;

namespace koala.src.Modules.Cms.Dtos
{
    public record CreatePublicFileRequestDto
    (
        string Name,
        string? Description,
        IFormFile File
    );

    public class CreatePublicFileRequestDtoValidator : AbstractValidator<CreatePublicFileRequestDto>
    {
        private const long MaxFileSizeBytes = 10 * 1024 * 1024;

        public CreatePublicFileRequestDtoValidator()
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

            RuleFor(x => x.File)
                .Cascade(CascadeMode.Stop)
                .NotEmpty()
                .WithErrorCode(KoalaValidationErrorCodes.FileEmpty)
                .WithMessage("File cannot be empty!")

                .Must(file => file.Length > 0)
                .WithErrorCode(KoalaValidationErrorCodes.FileEmpty)
                .WithMessage("File cannot be empty!")

                .Must(file => file.Length <= MaxFileSizeBytes)
                .WithErrorCode(KoalaValidationErrorCodes.FileToLarge)
                .WithMessage("File size cannot exceed 10 MB!")

                .Must(file => PublicFileTypes.ALLOWED_CONTENT_TYPES.Contains(file.ContentType, StringComparer.OrdinalIgnoreCase))
                .WithErrorCode(KoalaValidationErrorCodes.FileInvalidType)
                .WithMessage("File content type is not supported.")

                .Must(file => PublicFileTypes.ALLOWED_EXTENSIONS.Contains(Path.GetExtension(file.FileName), StringComparer.OrdinalIgnoreCase))
                .WithErrorCode(KoalaValidationErrorCodes.FileInvalidType)
                .WithMessage($"Invalid file extension. Allowed extensions are: {string.Join(", ", PublicFileTypes.ALLOWED_EXTENSIONS)}");
        }
    }
}
