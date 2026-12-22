namespace koala.src.Modules.Core.Dtos
{
    public record AdminTaskReviewDto(
        Guid Etap1SeriesId,
        Guid TeamId,
        Guid TaskItemId,
        Guid TaskPartId,
        Guid? Reviewer1Id,
        Guid? Reviewer2Id,
        bool? Review1Score,
        bool? Review2Score,
        bool? AutoReviewState,
        string? Submission,
        DateTime? UpdatedAt,
        int? Version,
        string TaskName,
        string TaskPartName,
        string TaskPartDescription,
        string State
    );
}
