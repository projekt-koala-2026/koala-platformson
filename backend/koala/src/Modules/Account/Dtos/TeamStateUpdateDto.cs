using System.Text.Json.Serialization;
using FluentValidation;

namespace koala.src.Modules.Account.Dtos
{
    public record TeamStateUpdateDto
    (
        [property: JsonRequired] bool IsCensored
    );

    public class TeamStateUpdateDtoValidator : AbstractValidator<TeamStateUpdateDto>
    {
        public TeamStateUpdateDtoValidator()
        {
            RuleFor(x => x).NotNull();
        }
    }
}
