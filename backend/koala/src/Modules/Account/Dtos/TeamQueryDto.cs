using FluentValidation;
using koala.src.Shared;

namespace koala.src.Modules.Account.Dtos
{
    public record TeamQueryDto
    (
        Guid? EditionId,
        Guid? SchoolId,
        Guid? CaptainId,
        Guid? GuardianId,
        string? Name
    );

    public class TeamQueryDtoValidator : AbstractValidator<TeamQueryDto>
    {
        public TeamQueryDtoValidator()
        {
            RuleFor(x => x.EditionId)
                .NotEqual(Guid.Empty)
                .When(x => x.EditionId.HasValue)
                .WithErrorCode(KoalaValidationErrorCodes.TeamEditionIdInvalid)
                .WithMessage("EditionId field must be a valid Guid7 ID if provided!");

            RuleFor(x => x.SchoolId)
                .NotEqual(Guid.Empty)
                .When(x => x.SchoolId.HasValue)
                .WithErrorCode(KoalaValidationErrorCodes.TeamSchoolIdInvalid)
                .WithMessage("SchoolId field must be a valid Guid7 ID if provided!");

            RuleFor(x => x.CaptainId)
                .NotEqual(Guid.Empty).When(x => x.CaptainId.HasValue)
                .WithErrorCode(KoalaValidationErrorCodes.TeamCaptainIdInvalid)
                .WithMessage("CaptainId field must be a valid Guid7 ID if provided!");

            RuleFor(x => x.GuardianId)
                .NotEqual(Guid.Empty)
                .When(x => x.GuardianId.HasValue)
                .WithErrorCode(KoalaValidationErrorCodes.TeamGuardianIdInvalid)
                .WithMessage("GuardianId field must be a valid Guid7 ID if provided!");

            RuleFor(x => x.Name)
                .Cascade(CascadeMode.Stop)
                .NotEmpty()
                .When(x => x.Name != null)
                .WithErrorCode(KoalaValidationErrorCodes.TeamNameEmpty)
                .WithMessage("Name field cannot be empty when provided!");

            RuleFor(x => x.Name)
                .MaximumLength(100)
                .When(x => !string.IsNullOrEmpty(x.Name))
                .WithErrorCode(KoalaValidationErrorCodes.TeamNameTooLong)
                .WithMessage("Name field cannot be larger than 100 characters if provided!");

            RuleFor(x => x.Name)
                .Matches(@"\A(?![\s\S]*[\uFE0E\uFE0F\u20E3\u203C\u2049\u3030\u303D])[\p{L}\p{M}\p{N}\p{P}\p{Zs}\x21-\x2F\x3A-\x40\x5B-\x60\x7B-\x7E]+\z")
                .When(x => !string.IsNullOrEmpty(x.Name))
                .WithErrorCode(KoalaValidationErrorCodes.TeamNameInvalidCharacter)
                .WithMessage("Name field can contain letters, numbers, spaces, and punctuation, but no emoji!");
        }
    }
}
