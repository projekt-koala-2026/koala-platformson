using FluentValidation;
using koala.src.Shared;

namespace koala.src.Modules.Core.Dtos
{
    //TODO: poprawic nazwe i upewnic sie ze pola sa dobre
    public record SchoolUpdateRequestDto
    (
        string NameFull,
        string NameShort,
        string State,
        string City,
        string Road,
        string Building,
        string Rspo,
        string Type,
        string Email,
        int Version
    );

    public class SchoolUpdateRequestDtoValidator : AbstractValidator<SchoolUpdateRequestDto>
    {
        public SchoolUpdateRequestDtoValidator()
        {
            RuleFor(x => x.NameFull)
                .Cascade(CascadeMode.Stop)
                .NotEmpty()
                .WithErrorCode(KoalaValidationErrorCodes.NameEmpty)
                .WithMessage("NameFull field cannot be empty!")
                .MaximumLength(100)
                .WithErrorCode(KoalaValidationErrorCodes.NameTooLong)
                .WithMessage("NameFull field cannot be larger than 100 characters!")
                .Matches(@"\A(?![\s\S]*[\uFE0E\uFE0F\u20E3\u203C\u2049\u3030\u303D])[\p{L}\p{M}\p{N}\p{P}\p{Zs}\x21-\x2F\x3A-\x40\x5B-\x60\x7B-\x7E]+\z")
                .WithErrorCode(KoalaValidationErrorCodes.NameInvalidCharacter)
                .WithMessage("NameFull field can contain letters, numbers, spaces, and punctuation, but no emoji!");

            RuleFor(x => x.NameShort)
                .Cascade(CascadeMode.Stop)
                .NotEmpty()
                .WithErrorCode(KoalaValidationErrorCodes.NameEmpty)
                .WithMessage("NameShort field cannot be empty!")
                .MaximumLength(100)
                .WithErrorCode(KoalaValidationErrorCodes.NameTooLong)
                .WithMessage("NameShort field cannot be larger than 100 characters!")
                .Matches(@"\A(?![\s\S]*[\uFE0E\uFE0F\u20E3\u203C\u2049\u3030\u303D])[\p{L}\p{M}\p{N}\p{P}\p{Zs}\x21-\x2F\x3A-\x40\x5B-\x60\x7B-\x7E]+\z")
                .WithErrorCode(KoalaValidationErrorCodes.NameInvalidCharacter)
                .WithMessage("NameShort field can contain letters, numbers, spaces, and punctuation, but no emoji!");
        }
    }
}
