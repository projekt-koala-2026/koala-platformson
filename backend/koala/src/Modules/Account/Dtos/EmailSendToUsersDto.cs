using FluentValidation;
using koala.src.Shared;

namespace koala.src.Modules.Account.Dtos
{
    public record EmailSendToUsersDto
    (
        EmailSendRequestDto Email,
        List<Guid> Users
    );

    public class EmailSendToUsersDtoValidator : AbstractValidator<EmailSendToUsersDto>
    {
        public EmailSendToUsersDtoValidator()
        {
            RuleFor(x => x.Email)
                .NotNull()
                .SetValidator(new EmailSendRequestDtoValidator());

            RuleFor(x => x.Users)
                .NotEmpty()
                .WithErrorCode(KoalaValidationErrorCodes.EmailUserGuidListEmpty)
                .WithMessage("User Guid list cannot be empty!");

            RuleForEach(x => x.Users)
                .NotEmpty()
                .WithErrorCode(KoalaValidationErrorCodes.EmailUserGuidListElementEmpty)
                .WithMessage("User Guid in list cannot be empty!");
        }
    }
}