using System.Security.Claims;
using Hangfire;
using Hangfire.Common;
using Hangfire.States;
using koala.src.Modules.Account.Dtos;
using koala.src.Modules.Account.Entities;
using koala.src.Modules.Account.Services;
using koala.src.Shared;
using koala.src.Shared.Core;
using Moq;
using Xunit;
using static koala.src.Shared.RoleNames;

namespace koala.src.Modules.Account.Tests.UnitTests;

public partial class EmailDeliveryTests
{
    public enum RecipientGroup { Schools, Captains, Guardians }

    [Theory]
    [InlineData(RecipientGroup.Schools, null, false)]
    [InlineData(RecipientGroup.Captains, null, false)]
    [InlineData(RecipientGroup.Guardians, null, false)]
    [InlineData(RecipientGroup.Schools, NAME_ORGANIZATION_ADMIN, false)]
    [InlineData(RecipientGroup.Captains, NAME_ORGANIZATION_EDITOR, true)]
    [InlineData(RecipientGroup.Guardians, NAME_ORGANIZATION_RODO_MODERATOR, true)]
    [InlineData(RecipientGroup.Schools, NAME_ORGANIZATION_ADMIN, true)]
    [InlineData(RecipientGroup.Captains, NAME_ORGANIZATION_ADMIN, true)]
    [InlineData(RecipientGroup.Guardians, NAME_ORGANIZATION_ADMIN, true)]
    public async Task BulkEmail_QueuesTheFirstPageOnlyForAuthenticatedAdmins(RecipientGroup group, string? role, bool authenticated)
    {
        await using var db = CreateDatabase();
        var (jobs, queued) = CaptureBulkJobs();
        var service = new EmailService(Configuration("user", "secret"), Mock.Of<ICoreModule>(MockBehavior.Strict), jobs.Object, db);
        var caller = new ClaimsPrincipal(new ClaimsIdentity(
            role is null ? [] : [new Claim(ClaimTypes.Role, role)], authenticated ? "Test" : null));
        var request = new EmailSendRequestDto("Notice <&>", "First line\r\nLast line");

        Task Send() => group switch
        {
            RecipientGroup.Schools => service.SendBulkEmailToSchoolsAsync(caller, request),
            RecipientGroup.Captains => service.SendBulkEmailToCaptainsAsync(caller, request),
            RecipientGroup.Guardians => service.SendBulkEmailToGuardiansAsync(caller, request),
            _ => throw new ArgumentOutOfRangeException(nameof(group))
        };

        if (role == NAME_ORGANIZATION_ADMIN && authenticated)
        {
            await Send();
            var job = Assert.Single(queued);
            Assert.Equal(WorkerName(group), job.Method.Name);
            Assert.Equal(new object[] { 80, 0 }, job.Args.Take(2));
            Assert.Equal(request.MessageSubject, job.Args[2]);
            Assert.Contains("Notice &lt;&amp;&gt;", Assert.IsType<string>(job.Args[3]));
            Assert.Contains("First line<br>Last line", Assert.IsType<string>(job.Args[3]));
            Assert.Equal(request.MessageBody, job.Args[4]);
            Assert.Equal(false, job.Args[5]);
        }
        else
        {
            var error = await Assert.ThrowsAsync<KoalaException>(Send);
            Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
            Assert.Empty(queued);
        }
    }

    [Theory]
    [InlineData(0, 0, 0, false, false)]
    [InlineData(0, 0, 0, true, true)]
    [InlineData(0, 2, 2, false, false)]
    [InlineData(0, 2, 3, true, false)]
    [InlineData(1, 1, 3, false, false)]
    [InlineData(1, 1, 4, true, false)]
    [InlineData(2, 0, 3, false, false)]
    public async Task SchoolWorker_QueuesMessagesForTheRequestedPageAndOnlySchedulesNeededContinuation(
        int page, int count, int total, bool highPriority, bool nullResponse)
    {
        await using var db = CreateDatabase();
        var (jobs, queued) = CaptureBulkJobs();
        var core = new Mock<ICoreModule>(MockBehavior.Strict);
        const int size = 2;
        var addresses = Enumerable.Range(0, count).Select(i => $"school-{page}-{i}@example.test").ToList();
        core.Setup(c => c.Internal_GetSchoolsEmailsAsync(new PageQueryDto(page, size)))
            .ReturnsAsync((nullResponse ? null! : addresses, new ApiPagination(page, size, total)));
        var service = new EmailService(Configuration("user", "secret"), core.Object, jobs.Object, db);

        await service.SchoolEmailSendBulkJobAsync(size, page, "subject", "<b>html</b>", "text", highPriority);

        AssertBulkJobs(queued, RecipientGroup.Schools, addresses, size, page, total, highPriority);
        core.Verify(c => c.Internal_GetSchoolsEmailsAsync(new PageQueryDto(page, size)), Times.Once);
        core.VerifyNoOtherCalls();
    }

    [Theory]
    [InlineData(RecipientGroup.Captains, 0, 2, false)]
    [InlineData(RecipientGroup.Captains, 1, 2, true)]
    [InlineData(RecipientGroup.Captains, 2, 2, false)]
    [InlineData(RecipientGroup.Captains, 0, 3, true)]
    [InlineData(RecipientGroup.Guardians, 0, 2, true)]
    [InlineData(RecipientGroup.Guardians, 1, 2, false)]
    [InlineData(RecipientGroup.Guardians, 2, 2, true)]
    [InlineData(RecipientGroup.Guardians, 0, 3, false)]
    public async Task TeamRoleWorkers_FilterVerifiedRecipientsBeforePaging(RecipientGroup group, int page, int size, bool highPriority)
    {
        await using var db = CreateDatabase();
        await db.Database.EnsureCreatedAsync();
        var (jobs, queued) = CaptureBulkJobs();
        var required = group == RecipientGroup.Captains ? NAME_TEAM_CAPTAIN : NAME_TEAM_GUARDIAN;
        var other = group == RecipientGroup.Captains ? NAME_TEAM_GUARDIAN : NAME_TEAM_CAPTAIN;
        var requiredId = db.Roles.Single(r => r.Name == required).Id;
        var otherId = db.Roles.Single(r => r.Name == other).Id;
        var addresses = new[] { "first@example.test", "second@example.test", "third@example.test" };
        db.Users.AddRange(
            RecipientUser(addresses[0], true, requiredId), RecipientUser("wrong-role@example.test", true, otherId),
            RecipientUser(addresses[1], true, requiredId, otherId), RecipientUser("unverified@example.test", false, requiredId),
            RecipientUser("roleless@example.test", true), RecipientUser(addresses[2], true, requiredId));
        await db.SaveChangesAsync();
        var service = new EmailService(Configuration("user", "secret"), Mock.Of<ICoreModule>(MockBehavior.Strict), jobs.Object, db);

        if (group == RecipientGroup.Captains)
            await service.CaptainsEmailSendBulkJobAsync(size, page, "subject", "<b>html</b>", "text", highPriority);
        else
            await service.GuardiansEmailSendBulkJobAsync(size, page, "subject", "<b>html</b>", "text", highPriority);

        AssertBulkJobs(queued, group, addresses.Skip(size * page).Take(size).ToArray(), size, page, addresses.Length, highPriority);
    }

    private static User RecipientUser(string email, bool verified, params Guid[] roles)
    {
        var id = Guid.NewGuid();
        return new User
        {
            Id = id, Email = email, Verified = verified,
            UserRoles = roles.Select(role => new UserRole { RoleId = role, UserId = id }).ToList()
        };
    }

    private static (Mock<IBackgroundJobClient> Client, List<Job> Jobs) CaptureBulkJobs()
    {
        var client = new Mock<IBackgroundJobClient>(MockBehavior.Strict);
        var jobs = new List<Job>();
        client.Setup(c => c.Create(It.IsAny<Job>(), It.IsAny<EnqueuedState>()))
            .Callback<Job, IState>((job, _) => jobs.Add(job)).Returns("queued");
        return (client, jobs);
    }

    private static string WorkerName(RecipientGroup group) => group switch
    {
        RecipientGroup.Schools => nameof(EmailService.SchoolEmailSendBulkJobAsync),
        RecipientGroup.Captains => nameof(EmailService.CaptainsEmailSendBulkJobAsync),
        RecipientGroup.Guardians => nameof(EmailService.GuardiansEmailSendBulkJobAsync),
        _ => throw new ArgumentOutOfRangeException(nameof(group))
    };

    private static void AssertBulkJobs(List<Job> jobs, RecipientGroup group, IReadOnlyList<string> expected,
        int pageSize, int pageNumber, int total, bool highPriority)
    {
        var deliveries = jobs.Where(job => job.Type == typeof(IEmailService)).ToArray();
        Assert.Equal(expected.Order(), deliveries.Select(job => Assert.IsType<string>(job.Args[0])).Order());
        Assert.All(deliveries, job =>
        {
            Assert.Equal(highPriority ? "critical" : "default", job.Queue);
            Assert.Equal(nameof(IEmailService.SendEmailAsync), job.Method.Name);
            Assert.Equal(new object[] { "subject", "<b>html</b>", "text", highPriority }, job.Args.Skip(1));
        });

        var continuationJobs = jobs.Except(deliveries);
        if (expected.Count == 0 || pageNumber * pageSize + expected.Count >= total)
        {
            Assert.Empty(continuationJobs);
            return;
        }

        var continuation = Assert.Single(continuationJobs);
        Assert.Equal(WorkerName(group), continuation.Method.Name);
        Assert.Equal(new object[] { pageSize, pageNumber + 1, "subject", "<b>html</b>", "text", highPriority }, continuation.Args);
    }
}
