using FluentValidation;
using koala.src.Shared;

namespace koala.src.Modules.Account.Dtos
{
    public record TeamCreateRequestDto
    (
        string Name,
        Guid SchoolId
    );

    public class TeamCreateRequestDtoValidator : AbstractValidator<TeamCreateRequestDto>
    {
        public TeamCreateRequestDtoValidator()
        {
            RuleFor(x => x.Name)
                .Cascade(CascadeMode.Stop)
                .NotEmpty()
                .WithErrorCode(KoalaValidationErrorCodes.TeamNameEmpty)
                .WithMessage("Name field cannot be empty!")

                .MaximumLength(100)
                .WithErrorCode(KoalaValidationErrorCodes.TeamNameTooLong)
                .WithMessage("Name field cannot be larger than 100 characters!")

                .Matches(@"\A(?![\s\S]*[\uFE0E\uFE0F\u20E3\u203C\u2049\u3030\u303D])[\p{L}\p{M}\p{N}\p{P}\p{Zs}\x21-\x2F\x3A-\x40\x5B-\x60\x7B-\x7E]+\z")
                .WithErrorCode(KoalaValidationErrorCodes.TeamNameInvalidCharacter)
                .WithMessage("Name field can contain letters, numbers, spaces, and punctuation, but no emoji!");

            RuleFor(x => x.SchoolId)
                .NotEmpty()
                .WithErrorCode(KoalaValidationErrorCodes.TeamSchoolIdEmpty)
                .WithMessage("SchoolId field cannot be empty!")

                .NotEqual(Guid.Empty)
                .WithErrorCode(KoalaValidationErrorCodes.TeamSchoolIdInvalid)
                .WithMessage("SchoolId field must be a valid Guid7 ID!");
        }
    }
}
