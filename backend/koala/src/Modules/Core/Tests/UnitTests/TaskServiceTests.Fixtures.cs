using System.Security.Claims;
using koala.src.Modules.Core.Data;
using koala.src.Modules.Core.Entities;
using koala.src.Shared;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class TaskServiceTests
{
    private static ClaimsPrincipal Captain(Guid userId) => Caller(RoleNames.NAME_TEAM_CAPTAIN, userId);
    private static ClaimsPrincipal Reviewer(Guid userId) => Caller(RoleNames.NAME_ORGANIZATION_REVIEWER, userId);

    private static ClaimsPrincipal Caller(string role, Guid userId) => new(new ClaimsIdentity(
    [
        new Claim(ClaimTypes.Role, role),
        new Claim(ClaimTypes.NameIdentifier, userId.ToString())
    ], "CoreTest"));

    private static Etap1Series AddSubedition(CoreDbContext db, DateTime answerClose)
    {
        var series = CoreTestDatabase.Series(CoreTestDatabase.Edition(state: LifecycleStates.STATE_ACTIVE));
        series.AnswerOpen = answerClose.AddDays(-2);
        series.AnswerClose = answerClose;
        db.Etap1Series.Add(series);
        return series;
    }

    private static TaskPart AddTask(Etap1Series series)
    {
        var task = CoreTestDatabase.Task(series, name: Guid.NewGuid().ToString());
        var part = CoreTestDatabase.Part(task);
        task.TaskParts.Add(part);
        series.TaskItems.Add(task);
        return part;
    }

    private static TaskPartSubmission AddSubmission(TaskPart part, string answer, Guid teamId) => new()
    {
        TaskPartId = part.Id, TaskPart = part, TeamId = teamId, Submission = answer,
        State = TaskSubmissionStates.STATE_UNCHECKED,
        CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
    };

    private static async Task<(Edition Edition, Etap1Series Subedition, TaskPart Task)> AddActiveTaskAsync(CoreDbContext db)
    {
        var series = AddSubedition(db, DateTime.UtcNow.AddDays(1));
        var part = AddTask(series);
        await db.SaveChangesAsync();
        return (series.Edition, series, part);
    }
}
