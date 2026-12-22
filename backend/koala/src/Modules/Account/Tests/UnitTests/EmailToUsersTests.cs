using System.Security.Claims;
using Hangfire;
using Hangfire.Common;
using Hangfire.States;
using koala.src.Modules.Account.Controllers;
using koala.src.Modules.Account.Data;
using koala.src.Modules.Account.Dtos;
using koala.src.Modules.Account.Entities;
using koala.src.Modules.Account.Services;
using koala.src.Shared;
using koala.src.Shared.Core;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Moq;
using Xunit;
using static koala.src.Shared.RoleNames;

namespace koala.src.Modules.Account.Tests.UnitTests;

public class EmailToUsersTests
{
    private static readonly Guid First = new("00000000-0000-0000-0000-000000000001");
    private static readonly Guid Second = new("00000000-0000-0000-0000-000000000002");
    private static readonly Guid Third = new("00000000-0000-0000-0000-000000000003");
    private static readonly Guid Unverified = new("00000000-0000-0000-0000-000000000004");
    private static readonly Guid Missing = new("00000000-0000-0000-0000-000000000005");

    private const string FirstEmail = "first@example.test";
    private const string SecondEmail = "second@example.test";
    private const string ThirdEmail = "third@example.test";
    private static readonly EmailSendRequestDto Message = new("Notice <&>", "Line one\r\nLine two & more");

    [Theory]
    [InlineData(null, false)]
    [InlineData(NAME_ORGANIZATION_ADMIN, false)]
    [InlineData(null, true)]
    [InlineData(NAME_ORGANIZATION_RODO_MODERATOR, true)]
    [InlineData(NAME_ORGANIZATION_EDITOR, true)]
    [InlineData(NAME_ORGANIZATION_REVIEWER, true)]
    [InlineData(NAME_TEAM_CAPTAIN, true)]
    [InlineData(NAME_TEAM_GUARDIAN, true)]
    public async Task SendToUsers_RequiresAuthenticatedAdmin(string? role, bool authenticated)
    {
        await using var db = await CreateDatabase();
        var jobs = new Mock<IBackgroundJobClient>(MockBehavior.Strict);
        var principal = role is null && !authenticated
            ? null
            : new ClaimsPrincipal(new ClaimsIdentity(
                role is null ? [] : [new Claim(ClaimTypes.Role, role)], authenticated ? "Test" : null));

        var error = await Assert.ThrowsAsync<KoalaException>(() => Service(db, jobs).SendEmailToUsersAsync(principal, Message, [First]));
        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
        jobs.VerifyNoOtherCalls();
    }

    public static IEnumerable<object[]> InvalidRecipientLists()
    {
        yield return [new[] { Missing }];
        yield return [new[] { Unverified }];
        yield return [new[] { First, Unverified }];
        yield return [new[] { Missing, First }];
        yield return [new[] { First, Second, Missing }];
        yield return [new[] { Unverified, Missing }];
        yield return [new[] { First, First, Unverified, Unverified }];
        yield return [new[] { First, Guid.Empty }];
    }

    [Theory]
    [MemberData(nameof(InvalidRecipientLists))]
    public async Task SendToUsers_RejectsWholeRequestIfAnyRecipientIsUnavailable(Guid[] recipients)
    {
        await using var db = await CreateDatabase();
        var jobs = new Mock<IBackgroundJobClient>(MockBehavior.Strict);

        var error = await Assert.ThrowsAsync<KoalaException>(() =>
            Service(db, jobs).SendEmailToUsersAsync(Admin(), Message, [.. recipients]));

        Assert.Equal(KoalaErrorCodes.UserNotFound, error.ErrorCode);
        jobs.VerifyNoOtherCalls();
    }

    public static IEnumerable<object[]> ValidRecipientLists()
    {
        yield return [new[] { First }, new[] { First }, false];
        yield return [new[] { Second }, new[] { Second }, true];
        yield return [new[] { First, First }, new[] { First }, true];
        yield return [new[] { First, Second }, new[] { First, Second }, false];
        yield return [new[] { Second, First, Second }, new[] { First, Second }, true];
        yield return [new[] { Third, Second, First }, new[] { First, Second, Third }, false];
        yield return [new[] { First, Second, First, Third, Third }, new[] { First, Second, Third }, true];
        yield return [new[] { Third, Third, Third }, new[] { Third }, false];
    }

    [Theory]
    [MemberData(nameof(ValidRecipientLists))]
    public async Task SendToUsers_QueuesUniqueRecipientsAndBothMessageFormats(Guid[] recipients, Guid[] expectedIds, bool multipleRoles)
    {
        await using var db = await CreateDatabase();
        var (jobs, queued) = CaptureJobs();
        var principal = multipleRoles ? Admin(NAME_ORGANIZATION_RODO_MODERATOR) : Admin();

        await Service(db, jobs).SendEmailToUsersAsync(principal, Message, [.. recipients]);

        var job = Assert.Single(queued);
        Assert.Equal(typeof(EmailService), job.Type);
        Assert.Equal(nameof(EmailService.UsersEmailSendBulkWithGuidListAsync), job.Method.Name);
        Assert.Equal(expectedIds.Order(), Assert.IsType<List<Guid>>(job.Args[0]).Order());
        Assert.Equal(Message.MessageSubject, job.Args[1]);
        var html = Assert.IsType<string>(job.Args[2]);
        Assert.Contains("Notice &lt;&amp;&gt;", html);
        Assert.Contains("Line one<br>Line two &amp; more", html);
        Assert.Equal(Message.MessageBody, job.Args[3]);
        Assert.Equal(false, job.Args[4]);
    }

    public static IEnumerable<object[]> WorkerRecipients()
    {
        var cases = new (Guid[] Ids, string[] Addresses)[]
        {
            ([First], [FirstEmail]),
            ([Second, Third, Second], [SecondEmail, ThirdEmail]),
            ([Third, First, Second], [FirstEmail, SecondEmail, ThirdEmail]),
            ([First, Unverified, Missing], [FirstEmail]),
            ([Unverified, Missing], []),
            ([], []),
            ([Missing, Second, Guid.Empty], [SecondEmail])
        };

        foreach (var (ids, addresses) in cases)
        foreach (var highPriority in new[] { false, true })
            yield return [ids, addresses, highPriority];
    }

    [Theory]
    [MemberData(nameof(WorkerRecipients))]
    public async Task DeliveryJob_QueuesOneMessagePerStillVerifiedRecipient(Guid[] ids, string[] expectedAddresses, bool highPriority)
    {
        await using var db = await CreateDatabase();
        var (jobs, queued) = CaptureJobs();
        const string html = "<p>A separate HTML body</p>";

        await Service(db, jobs).UsersEmailSendBulkWithGuidListAsync([.. ids], Message.MessageSubject, html, Message.MessageBody, highPriority);

        Assert.Equal(expectedAddresses.Order(), queued.Select(job => Assert.IsType<string>(job.Args[0])).Order());
        Assert.All(queued, job =>
        {
            Assert.Equal(typeof(IEmailService), job.Type);
            Assert.Equal(nameof(IEmailService.SendEmailAsync), job.Method.Name);
            Assert.Equal(highPriority ? "critical" : "default", job.Queue);
            Assert.Equal(Message.MessageSubject, job.Args[1]);
            Assert.Equal(html, job.Args[2]);
            Assert.Equal(Message.MessageBody, job.Args[3]);
            Assert.Equal(highPriority, job.Args[4]);
        });
    }

    [Fact]
    public async Task SendToUsers_ControllerForwardsRequestAndReturnsSuccess()
    {
        var email = new Mock<IEmailService>(MockBehavior.Strict);
        var controller = Controller(email.Object, Admin());
        var request = new EmailSendToUsersDto(Message, [First, Second]);
        email.Setup(service => service.SendEmailToUsersAsync(controller.User, request.Email, request.Users))
            .Returns(Task.CompletedTask)
            .Verifiable();

        var result = Assert.IsType<ObjectResult>(await controller.SendToUsersManual(request));
        var body = Assert.IsType<ApiResponseWrapper<object>>(result.Value);

        Assert.Equal(StatusCodes.Status200OK, result.StatusCode);
        Assert.True(body.Success);
        email.Verify();
        email.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task SendToUsers_ControllerPropagatesRecipientErrors()
    {
        await using var db = await CreateDatabase();
        var jobs = new Mock<IBackgroundJobClient>(MockBehavior.Strict);
        var controller = Controller(Service(db, jobs), Admin());
        var error = await Assert.ThrowsAsync<KoalaException>(() => controller.SendToUsersManual(new(Message, [Missing])));

        Assert.Equal(KoalaErrorCodes.UserNotFound, error.ErrorCode);
        jobs.VerifyNoOtherCalls();
    }

    private static ClaimsPrincipal Admin(params string[] additionalRoles) =>
        new(new ClaimsIdentity(additionalRoles.Prepend(NAME_ORGANIZATION_ADMIN).Select(role => new Claim(ClaimTypes.Role, role)), "Test"));

    private static EmailService Service(AccountDbContext db, Mock<IBackgroundJobClient> jobs) =>
        new(new ConfigurationBuilder().Build(), Mock.Of<ICoreModule>(), jobs.Object, db);

    private static EmailController Controller(IEmailService service, ClaimsPrincipal principal) => new(service)
    {
        ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = principal } }
    };

    private static (Mock<IBackgroundJobClient> Client, List<Job> Jobs) CaptureJobs()
    {
        var client = new Mock<IBackgroundJobClient>(MockBehavior.Strict);
        var jobs = new List<Job>();
        client.Setup(c => c.Create(It.IsAny<Job>(), It.IsAny<EnqueuedState>()))
            .Callback<Job, IState>((job, _) => jobs.Add(job))
            .Returns("queued");
        return (client, jobs);
    }

    private static async Task<AccountDbContext> CreateDatabase()
    {
        var options = new DbContextOptionsBuilder<AccountDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
        var db = new AccountDbContext(options);
        db.Users.AddRange(
            new User { Id = First, Email = FirstEmail, Verified = true, Version = 1 },
            new User { Id = Second, Email = SecondEmail, Verified = true, Version = 1 },
            new User { Id = Third, Email = ThirdEmail, Verified = true, Version = 1 },
            new User { Id = Unverified, Email = "unverified@example.test", Version = 1 });
        await db.SaveChangesAsync();
        return db;
    }
}
