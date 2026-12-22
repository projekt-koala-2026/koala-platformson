using FluentValidation;
using koala.src.Modules.Account.Entities;
using koala.src.Shared;

namespace koala.src.Modules.Account.Dtos
{
    public record UserQueryDto
    (
        string? Email = null,
        string? NameFirst = null,
        string? NameLast = null,
        List<string>? UserRoles = null,
        bool? ShowCensored = false,
        bool? Verified = null
    );

    public class UserQueryDtoValidator : AbstractValidator<UserQueryDto>
    {
        private static readonly string[] AllowedRoles = new[]
        {
            RoleNames.NAME_ORGANIZATION_ADMIN,
            RoleNames.NAME_ORGANIZATION_EDITOR,
            RoleNames.NAME_ORGANIZATION_REVIEWER,
            RoleNames.NAME_ORGANIZATION_RODO_MODERATOR,
            RoleNames.NAME_TEAM_CAPTAIN,
            RoleNames.NAME_TEAM_GUARDIAN
        };
        public UserQueryDtoValidator()
        {
            RuleFor(x => x.NameFirst)
                .Cascade(CascadeMode.Stop)
                .NotEmpty()
                .When(x => x.NameFirst != null)
                .WithErrorCode(KoalaValidationErrorCodes.NameFirstEmpty)
                .WithMessage("NameFirst field cannot be empty when provided!");

            RuleFor(x => x.NameFirst)
                .MaximumLength(100)
                .When(x => !string.IsNullOrEmpty(x.NameFirst))
                .WithErrorCode(KoalaValidationErrorCodes.NameFirstTooLong)
                .WithMessage("NameFirst field cannot be larger than 100 characters!");

            RuleFor(x => x.NameFirst)
                .Matches(@"\A(?![\s\S]*[\uFE0E\uFE0F\u20E3\u203C\u2049\u3030\u303D])[\p{L}\p{M}\p{Zs}\p{Pd}'\u2019]+\z")
                .When(x => !string.IsNullOrEmpty(x.NameFirst))
                .WithErrorCode(KoalaValidationErrorCodes.NameFirstInvalidCharacter)
                .WithMessage("NameFirst field can only contain letters, spaces, hyphens, or apostrophes (no emoji)!");

            RuleFor(x => x.NameLast)
                .Cascade(CascadeMode.Stop)
                .NotEmpty()
                .When(x => x.NameLast != null)
                .WithErrorCode(KoalaValidationErrorCodes.NameLastEmpty)
                .WithMessage("NameLast field cannot be empty when provided!");

            RuleFor(x => x.NameLast)
                .MaximumLength(100)
                .When(x => !string.IsNullOrEmpty(x.NameLast))
                .WithErrorCode(KoalaValidationErrorCodes.NameLastTooLong)
                .WithMessage("NameLast field cannot be larger than 100 characters!");

            RuleFor(x => x.NameLast)
                .Matches(@"\A(?![\s\S]*[\uFE0E\uFE0F\u20E3\u203C\u2049\u3030\u303D])[\p{L}\p{M}\p{Zs}\p{Pd}'\u2019]+\z")
                .When(x => !string.IsNullOrEmpty(x.NameLast))
                .WithErrorCode(KoalaValidationErrorCodes.NameLastInvalidCharacter)
                .WithMessage("NameLast field can only contain letters, spaces, hyphens, or apostrophes (no emoji)!");

            RuleFor(x => x.Email)
                .MaximumLength(320)
                .When(x => !string.IsNullOrEmpty(x.Email))
                .WithErrorCode(KoalaValidationErrorCodes.EmailTooLong)
                .WithMessage("Email field cannot be larger than 320 characters!")

                .EmailAddress()
                .When(x => !string.IsNullOrEmpty(x.Email))
                .WithErrorCode(KoalaValidationErrorCodes.EmailInvalid)
                .WithMessage("Email field must be a valid email address!");

            RuleForEach(x => x.UserRoles)
                .NotEmpty()
                .When(x => x.UserRoles != null)
                .WithErrorCode(KoalaValidationErrorCodes.UserRoleEmpty)
                .WithMessage("Role item cannot be empty!")

                .MaximumLength(50)
                .When(x => x.UserRoles != null)
                .WithErrorCode(KoalaValidationErrorCodes.UserRoleTooLong)
                .WithMessage("Role item name cannot exceed 50 characters!")

                .Must(role => AllowedRoles.Contains(role))
                .When(x => x.UserRoles != null)
                .WithErrorCode(KoalaValidationErrorCodes.UserRoleInvalid)
                .WithMessage("Invalid role specified!");
        }
    }
}
