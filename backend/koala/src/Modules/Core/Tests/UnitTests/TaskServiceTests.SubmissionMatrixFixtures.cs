using koala.src.Modules.Core.Data;
using koala.src.Modules.Core.Entities;
using koala.src.Shared;
using koala.src.Shared.Account;
using Moq;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class TaskServiceTests
{
    private static readonly (bool? First, bool? Second, string ReviewState)[] ReviewCombinations =
    [
        (null, null, TaskSubmissionStates.STATE_SUBMITTED),
        (null, false, TaskSubmissionStates.STATE_SUBMITTED),
        (null, true, TaskSubmissionStates.STATE_SUBMITTED),
        (false, null, TaskSubmissionStates.STATE_SUBMITTED),
        (false, false, TaskSubmissionStates.STATE_FAIL),
        (false, true, TaskSubmissionStates.STATE_CONFLICT),
        (true, null, TaskSubmissionStates.STATE_SUBMITTED),
        (true, false, TaskSubmissionStates.STATE_CONFLICT),
        (true, true, TaskSubmissionStates.STATE_PASS)
    ];

    private static _TeamResponseDto CompetitionTeam(Etap1Series series, string tier = CompetitionTiers.TIER_1) =>
        new(Guid.NewGuid(), series.EditionId, Guid.NewGuid(), Guid.NewGuid(), tier, "Competition team", MemberCount: 3);

    private static Mock<IAccountModule> SubmissionAccounts(params _TeamResponseDto[] teams)
    {
        var account = new Mock<IAccountModule>(MockBehavior.Strict);
        foreach (var team in teams)
            account.Setup(a => a.Internal_GetTeamInfo(team.TeamId)).ReturnsAsync(team);
        return account;
    }

    private static TaskPartSubmission AddReviewAnswer(CoreDbContext db, TaskPart part, Guid teamId,
        bool? first, bool? second, string text = "Team answer")
    {
        var answer = AddSubmission(part, text, teamId);
        answer.Reviewer1Id = Guid.NewGuid();
        answer.Reviewer2Id = Guid.NewGuid();
        answer.Review1Score = first;
        answer.Review2Score = second;
        answer.AutoReviewState = first == second ? first : null;
        db.TaskSubmissions.Add(answer);
        return answer;
    }
}
