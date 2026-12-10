using FluentValidation;
using koala.src.Shared;

namespace koala.src.Modules.Core.Dtos
{
    //TODO: poprawic nazwe i upewnic sie ze pola sa dobre
    public record TaskItemCreateDto
    (
        string Name,
        bool IsPrimarySchoolTask,
        bool IsSecondarySchoolTask,
        List<TaskPartCreateDto> TaskPartCreateDtos
    );

    public class TaskItemCreateDtoValidator : AbstractValidator<TaskItemCreateDto>
    {
        public TaskItemCreateDtoValidator()
        {
            RuleFor(x => x.Name)
                .Cascade(CascadeMode.Stop)
                .NotEmpty()
                .WithErrorCode(KoalaValidationErrorCodes.NameEmpty)
                .WithMessage("Name field cannot be empty!")
                .MaximumLength(100)
                .WithErrorCode(KoalaValidationErrorCodes.NameTooLong)
                .WithMessage("Name field cannot be larger than 100 characters!")
                .Matches(@"\A(?![\s\S]*[\uFE0E\uFE0F\u20E3\u203C\u2049\u3030\u303D])[\p{L}\p{M}\p{N}\p{P}\p{Zs}\x21-\x2F\x3A-\x40\x5B-\x60\x7B-\x7E]+\z")
                .WithErrorCode(KoalaValidationErrorCodes.NameInvalidCharacter)
                .WithMessage("Name field can contain letters, numbers, spaces, and punctuation, but no emoji!");

            RuleForEach(x => x.TaskPartCreateDtos).SetValidator(new TaskPartCreateDtoValidator());
        }
    }
}
