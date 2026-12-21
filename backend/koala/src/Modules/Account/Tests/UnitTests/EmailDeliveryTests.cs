using Hangfire;
using Hangfire.Common;
using Hangfire.States;
using koala.src.Modules.Account.Data;
using koala.src.Modules.Account.Services;
using koala.src.Shared.Core;
using MailKit;
using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using MimeKit;
using Moq;
using Xunit;

namespace koala.src.Modules.Account.Tests.UnitTests;

public partial class EmailDeliveryTests
{
    private const string Recipient = "recipient@example.test";
    private const string Sender = "sender@example.test";
    private const string Host = "smtp.example.test";
    private const int Port = 1465;
    private const string Frontend = "https://koala.example.test";

    [Theory]
    [InlineData(true, "user", "secret", true, null, SecureSocketOptions.SslOnConnect)]
    [InlineData(false, "user", "secret", true, "SslOnConnect", SecureSocketOptions.SslOnConnect)]
    [InlineData(false, "", "secret", false, null, SecureSocketOptions.SslOnConnect)]
    [InlineData(false, "user", "", false, null, SecureSocketOptions.SslOnConnect)]
    [InlineData(true, "", "", false, "None", SecureSocketOptions.None)]
    [InlineData(false, "user", "secret", true, "StartTls", SecureSocketOptions.StartTls)]
    [InlineData(false, "", "", false, "", SecureSocketOptions.SslOnConnect)]
    public async Task SendEmail_UsesConfiguredSmtpSecurityAndSendsBothBodiesWithConfiguredPriority(bool highPriority,
        string user, string password, bool expectAuthentication, string? smtpSecurity, SecureSocketOptions expectedSecurity)
    {
        await using var db = CreateDatabase();
        var client = new Mock<ISmtpClient>(MockBehavior.Strict);
        var sequence = new MockSequence();
        client.InSequence(sequence).Setup(c => c.ConnectAsync(Host, Port, expectedSecurity, default)).Returns(Task.CompletedTask);
        if (expectAuthentication)
            client.InSequence(sequence).Setup(c => c.AuthenticateAsync(user, password, default)).Returns(Task.CompletedTask);
        MimeMessage? sent = null;
        client.InSequence(sequence).Setup(c => c.SendAsync(It.IsAny<MimeMessage>(), default, null))
            .Callback<MimeMessage, CancellationToken, ITransferProgress?>((message, _, _) => sent = message)
            .ReturnsAsync("accepted");
        client.InSequence(sequence).Setup(c => c.DisconnectAsync(true, default)).Returns(Task.CompletedTask);
        client.InSequence(sequence).Setup(c => c.Dispose());
        var service = new TestEmailService(Configuration(user, password, smtpSecurity), db, client.Object);

        await service.SendEmailAsync(Recipient, "Wiadomość", "<strong>Treść HTML</strong>", "Treść tekstowa", highPriority);

        Assert.NotNull(sent);
        Assert.Equal(Sender, Assert.Single(sent.From.Mailboxes).Address);
        Assert.Equal(Recipient, Assert.Single(sent.To.Mailboxes).Address);
        Assert.Equal("Wiadomość", sent.Subject);
        Assert.Equal("Treść tekstowa", sent.TextBody);
        Assert.Contains("<!DOCTYPE html>", sent.HtmlBody);
        Assert.Contains("<strong>Treść HTML</strong>", sent.HtmlBody);
        Assert.Contains("</html>", sent.HtmlBody);
        Assert.Equal(highPriority ? MessagePriority.Urgent : MessagePriority.Normal, sent.Priority);
        Assert.Equal(highPriority ? XMessagePriority.Highest : XMessagePriority.Normal, sent.XPriority);
        client.Verify(c => c.Dispose(), Times.Once);
    }

    [Fact]
    public void EmailService_RejectsAnUnrecognizedSmtpSecurityMode()
    {
        using var db = CreateDatabase();
        var error = Assert.Throws<InvalidOperationException>(() =>
            new TestEmailService(Configuration("", "", "StartTlsWhenAvailable"), db, Mock.Of<ISmtpClient>()));
        Assert.Contains("EmailSettings:SmtpSecurity", error.Message);
    }

    [Theory]
    [InlineData("connect")]
    [InlineData("authenticate")]
    [InlineData("send")]
    [InlineData("disconnect")]
    public async Task SendEmail_PropagatesTransportFailureAndDisposesClient(string stage)
    {
        await using var db = CreateDatabase();
        var client = new Mock<ISmtpClient>(MockBehavior.Strict);
        var failure = new IOException($"SMTP {stage} failed");
        client.Setup(c => c.ConnectAsync(Host, Port, SecureSocketOptions.SslOnConnect, default))
            .Returns(stage == "connect" ? Task.FromException(failure) : Task.CompletedTask);
        client.Setup(c => c.AuthenticateAsync("user", "secret", default))
            .Returns(stage == "authenticate" ? Task.FromException(failure) : Task.CompletedTask);
        client.Setup(c => c.SendAsync(It.IsAny<MimeMessage>(), default, null))
            .Returns(stage == "send" ? Task.FromException<string>(failure) : Task.FromResult("accepted"));
        client.Setup(c => c.DisconnectAsync(true, default))
            .Returns(stage == "disconnect" ? Task.FromException(failure) : Task.CompletedTask);
        client.Setup(c => c.Dispose());
        var service = new TestEmailService(Configuration("user", "secret"), db, client.Object);

        Assert.Same(failure, await Assert.ThrowsAsync<IOException>(() => service.SendEmailAsync(Recipient, "subject", "html", "text")));
        client.Verify(c => c.SendAsync(It.IsAny<MimeMessage>(), default, null),
            stage is "send" or "disconnect" ? Times.Once() : Times.Never());
        client.Verify(c => c.DisconnectAsync(true, default), stage == "disconnect" ? Times.Once() : Times.Never());
        client.Verify(c => c.Dispose(), Times.Once);
    }

    [Theory]
    [InlineData(false, "a+b &=/?#%", "ignored", "/register?token=a%2Bb%20%26%3D%2F%3F%23%25")]
    [InlineData(false, "plain", "ignored", "/register?token=plain")]
    [InlineData(true, "a+b &=/?#%", "team /?", "/reset-password?token=a%2Bb%20%26%3D%2F%3F%23%25&area=team%20%2F%3F")]
    [InlineData(true, "żółć", "organization", "/reset-password?token=%C5%BC%C3%B3%C5%82%C4%87&area=organization")]
    public async Task AccountEmail_QueuesCriticalDeliveryWithEncodedLinkInBothFormats(bool passwordReset,
        string token, string area, string route)
    {
        await using var db = CreateDatabase();
        var jobs = new Mock<IBackgroundJobClient>(MockBehavior.Strict);
        Job? queued = null;
        jobs.Setup(c => c.Create(It.IsAny<Job>(), It.IsAny<EnqueuedState>()))
            .Callback<Job, IState>((job, _) => queued = job).Returns("queued");
        var service = new EmailService(Configuration("user", "secret"), Mock.Of<ICoreModule>(), jobs.Object, db);

        if (passwordReset)
            await service.SendPasswordResetEmailAsync(Recipient, token, area);
        else
            await service.SendRegisterEmailAsync(Recipient, token);

        Assert.NotNull(queued);
        Assert.Equal("critical", queued.Queue);
        Assert.Equal(nameof(EmailService.SendEmailAsync), queued.Method.Name);
        Assert.Equal(Recipient, queued.Args[0]);
        Assert.Equal(passwordReset ? "Password Reset" : "Zaproszenie do wzięcia udziału w konkursie Koala", queued.Args[1]);
        Assert.Contains($"href=\"{Frontend}{route}\"", Assert.IsType<string>(queued.Args[2]));
        Assert.Contains(Frontend + route, Assert.IsType<string>(queued.Args[3]));
        Assert.True(Assert.IsType<bool>(queued.Args[4]));
        jobs.Verify(c => c.Create(It.IsAny<Job>(), It.IsAny<EnqueuedState>()), Times.Once);
    }

    private static AccountDbContext CreateDatabase() =>
        new(new DbContextOptionsBuilder<AccountDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private static IConfiguration Configuration(string user, string password, string? smtpSecurity = null) =>
        new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["EmailSettings:SenderEmail"] = Sender,
            ["EmailSettings:SmtpHost"] = Host,
            ["EmailSettings:SmtpPort"] = Port.ToString(),
            ["EmailSettings:SmtpUser"] = user,
            ["EmailSettings:SmtpPass"] = password,
            ["EmailSettings:SmtpSecurity"] = smtpSecurity,
            ["Urls:Frontend"] = Frontend
        }).Build();

    private sealed class TestEmailService(IConfiguration configuration, AccountDbContext db, ISmtpClient client)
        : EmailService(configuration, Mock.Of<ICoreModule>(), Mock.Of<IBackgroundJobClient>(), db)
    {
        protected override ISmtpClient CreateSmtpClient() => client;
    }
}
