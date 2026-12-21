namespace koala.src.Modules.Core.Dtos
{
    public record TeamTaskSubmissionDto(
        Guid TeamId,
        Guid TaskItemId,
        Guid TaskPartId,
        string Submission,
        string State,
        DateTime CreatedAt,
        DateTime? UpdatedAt,
        int? Version,
        string TaskName,
        string TaskPartName
    );
}
