using System.Data;
using FluentValidation;

namespace koala.src.Modules.Account.Dtos
{
    public record TeamStateUpdateDto
    (
        bool IsCensored
    );

    public class TeamStateUpdateDtoValidator : AbstractValidator<TeamStateUpdateDto>
    {
        public TeamStateUpdateDtoValidator()
        {
            RuleFor(x => x.IsCensored)
                .NotEmpty();
        }
    }
}