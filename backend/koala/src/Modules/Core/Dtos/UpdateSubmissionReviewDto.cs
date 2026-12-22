using System.Text.Json.Serialization;

namespace koala.src.Modules.Core.Dtos
{
    public record UpdateSubmissionReviewDto(
        [property: JsonRequired] bool Score,
        [property: JsonRequired] int Version
    );
}
