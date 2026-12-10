using FluentValidation;
using koala.src.Shared;

namespace koala.src.Modules.Cms.Dtos
{
    public record PostQueryDto
    (
        Guid? EditionId,
        string? Name,
        bool? ShowHidden,
        string? Search = null,
        string? Title = null
    );

    public class PostQueryDtoDtoValidator : AbstractValidator<PostQueryDto>
    {
        public PostQueryDtoDtoValidator()
        {
            RuleFor(x => x.Name)
                .Cascade(CascadeMode.Stop)
                .NotEmpty()
                .When(x => x.Name != null)
                .WithErrorCode(KoalaValidationErrorCodes.PostNameEmpty)
                .WithMessage("Name field cannot be empty when provided!");

            RuleFor(x => x.Name)
                .MaximumLength(100)
                .When(x => !string.IsNullOrEmpty(x.Name))
                .WithErrorCode(KoalaValidationErrorCodes.PostNameTooLong)
                .WithMessage("Name field cannot be larger than 100 characters!");

            RuleFor(x => x.Name)
                .Matches(@"\A(?![\s\S]*[\uFE0E\uFE0F\u20E3\u203C\u2049\u3030\u303D])[\p{L}\p{M}\p{N}\p{P}\p{Zs}\x21-\x2F\x3A-\x40\x5B-\x60\x7B-\x7E]+\z")
                .When(x => !string.IsNullOrEmpty(x.Name))
                .WithErrorCode(KoalaValidationErrorCodes.PostNameInvalidCharacter)
                .WithMessage("Name field can contain letters, numbers, spaces, and punctuation, but no emoji!");

            RuleFor(x => x.EditionId)
                .NotEqual(Guid.Empty)
                .When(x => x.EditionId.HasValue)
                .WithErrorCode(KoalaValidationErrorCodes.TeamEditionIdInvalid)
                .WithMessage("EditionId field must be a valid Guid7 ID!");
        }
    }
}
