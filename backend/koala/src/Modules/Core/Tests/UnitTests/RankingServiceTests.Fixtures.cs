using koala.src.Modules.Core.Entities;
using koala.src.Shared;
using koala.src.Shared.Account;
using Moq;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class RankingServiceTests
{
    private static _TeamResponseDto Team(Guid edition, string tier, string name) =>
        new(Guid.NewGuid(), edition, Guid.NewGuid(), Guid.NewGuid(), tier, name, MemberCount: 3);

    private static Mock<IAccountModule> Accounts(Guid edition, params _TeamResponseDto[] teams)
    {
        var account = new Mock<IAccountModule>();
        account.Setup(a => a.Internal_GetTeamsForEditionAsync(edition)).ReturnsAsync(teams.ToList());
        return account;
    }

    private static RankingData Row(Ranking ranking, string team, int achieved, int max) => new()
    {
        Id = Guid.NewGuid(), RankingId = ranking.RankingId, Ranking = ranking, TeamName = team,
        PointsAchived = achieved, PointsMax = max,
        CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
    };

    private static TaskPartSubmission Reviewed(TaskPart part, Guid team, bool score) => new()
    {
        TaskPartId = part.Id, TaskPart = part, TeamId = team, Submission = "answer",
        State = TaskSubmissionStates.STATE_UNCHECKED,
        Reviewer1Id = Guid.NewGuid(), Reviewer2Id = Guid.NewGuid(),
        Review1Score = score, Review2Score = score, AutoReviewState = score,
        CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
    };
}
