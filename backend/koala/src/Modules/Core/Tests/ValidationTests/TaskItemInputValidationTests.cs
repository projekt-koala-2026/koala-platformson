using koala.src.Modules.Core.Dtos;
using koala.src.Modules.Core.Services;
using koala.src.Shared;
using koala.src.Shared.Account;
using Microsoft.EntityFrameworkCore;
using Moq;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

// The current task DTO has structured parts; arbitrary contentJson is no longer an input.
public partial class TaskServiceTests
{
    [Theory]
    [InlineData(0, false)]
    [InlineData(1, true)]
    [InlineData(10, true)]
    [InlineData(11, false)]
    public async Task SubmitPart_EnforcesConfiguredLengthBeforePersisting(int length, bool accepted)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var captain = Guid.NewGuid();
        var team = Guid.NewGuid();
        var series = AddSubedition(db, DateTime.UtcNow.AddDays(1));
        var part = AddTask(series);
        part.MaxSubmissionLength = 10;
        await db.SaveChangesAsync();
        var account = new Mock<IAccountModule>();
        account.Setup(a => a.Internal_GetTeamInfo(team)).ReturnsAsync(new _TeamResponseDto(team, series.EditionId, captain, null, CompetitionTiers.TIER_1, "Team"));
        var service = new TaskService(db, account.Object);
        var request = new UpsertTaskSubmissionDto(new string('x', length), 0);
        if (accepted)
        {
            var result = await service.UpdateTaskSubmissionTeamAsync(Captain(captain), series.Id, part.Id, team, request);
            Assert.Equal(length, result.Submission.Length);
            Assert.Equal(part.Id, result.TaskPartId);
            Assert.Equal(1, result.Version);
            db.ChangeTracker.Clear();
            Assert.Equal(request.Submission, (await db.TaskSubmissions.SingleAsync()).Submission);
        }
        else
        {
            var error = await Assert.ThrowsAsync<KoalaException>(() => service.UpdateTaskSubmissionTeamAsync(Captain(captain), series.Id, part.Id, team, request));
            Assert.Equal(KoalaErrorCodes.TaskSubmissionNotFound, error.ErrorCode);
            Assert.Empty(db.TaskSubmissions);
        }
    }
}
