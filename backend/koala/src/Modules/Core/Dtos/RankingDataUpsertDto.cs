using FluentValidation;
using koala.src.Shared;

namespace koala.src.Modules.Core.Dtos
{
    public record RankingDataUpsertDto(
        string TeamName,
        bool HasQualifiedToNextEtap,
        int PointsAchived,
        int PointsMax,
        int? Version,
        string? SchoolName = null,
        string? SchoolCity = null,
        bool? IsPointsCensored = null
    );

    public class RankingDataUpsertDtoValidator : AbstractValidator<RankingDataUpsertDto>
    {
        public RankingDataUpsertDtoValidator()
        {
            RuleFor(x => x.TeamName)
                .Cascade(CascadeMode.Stop)
                .NotEmpty()
                .WithErrorCode(KoalaValidationErrorCodes.TeamNameEmpty)
                .WithMessage("TeamName field cannot be empty!")
                .MaximumLength(100)
                .WithErrorCode(KoalaValidationErrorCodes.TeamNameTooLong)
                .WithMessage("TeamName field cannot be larger than 100 characters!")
                .Matches(@"\A(?![\s\S]*[\uFE0E\uFE0F\u20E3\u203C\u2049\u3030\u303D])[\p{L}\p{M}\p{N}\p{P}\p{Zs}\x21-\x2F\x3A-\x40\x5B-\x60\x7B-\x7E]+\z")
                .WithErrorCode(KoalaValidationErrorCodes.TeamNameInvalidCharacter)
                .WithMessage("TeamName field can contain letters, numbers, spaces, and punctuation, but no emoji!");
        }
    }
}
