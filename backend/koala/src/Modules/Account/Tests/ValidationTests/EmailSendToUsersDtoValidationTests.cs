using koala.src.Modules.Account.Dtos;
using koala.src.Shared;
using Xunit;

namespace koala.src.Modules.Account.Tests.ValidationTests;

public class EmailSendToUsersDtoValidationTests
{
    private static readonly Guid First = new("00000000-0000-0000-0000-000000000001");
    private static readonly Guid Second = new("00000000-0000-0000-0000-000000000002");
    private static readonly EmailSendToUsersDtoValidator Validator = new();

    public static IEnumerable<object[]> RecipientCases()
    {
        yield return [null!, new[] { "Users" }];
        yield return [Array.Empty<Guid>(), new[] { "Users" }];
        yield return [new[] { First }, Array.Empty<string>()];
        yield return [new[] { First, Second }, Array.Empty<string>()];
        yield return [new[] { First, First }, Array.Empty<string>()];
        yield return [new[] { Guid.Empty }, new[] { "Users[0]" }];
        yield return [new[] { Guid.Empty, Second }, new[] { "Users[0]" }];
        yield return [new[] { First, Guid.Empty }, new[] { "Users[1]" }];
        yield return [new[] { Guid.Empty, First, Guid.Empty }, new[] { "Users[0]", "Users[2]" }];
        yield return [new[] { First, Guid.Empty, Guid.Empty }, new[] { "Users[1]", "Users[2]" }];
    }

    [Theory]
    [MemberData(nameof(RecipientCases))]
    public void ValidatesRecipientCollectionAndReportsInvalidElementIndices(Guid[]? ids, string[] invalidProperties)
    {
        var result = Validator.Validate(new EmailSendToUsersDto(new("Subject", "Body"), ids?.ToList()!));

        Assert.Equal(invalidProperties, result.Errors.Select(error => error.PropertyName));
        Assert.All(result.Errors, error => Assert.Equal(
            error.PropertyName == "Users"
                ? KoalaValidationErrorCodes.EmailUserGuidListEmpty
                : KoalaValidationErrorCodes.EmailUserGuidListElementEmpty,
            error.ErrorCode));
    }

    [Theory]
    [InlineData("Subject", "Body", false, false)]
    [InlineData("Wiadomo\u015b\u0107", "First line\r\nSecond line", false, false)]
    [InlineData(null, "Body", true, false)]
    [InlineData("", "Body", true, false)]
    [InlineData(" \t", "Body", true, false)]
    [InlineData("Subject", null, false, true)]
    [InlineData("Subject", "", false, true)]
    [InlineData("Subject", "\r\n", false, true)]
    [InlineData(null, null, true, true)]
    [InlineData("", "\t", true, true)]
    public void ValidatesNestedSubjectAndBody(string? subject, string? body, bool invalidSubject, bool invalidBody)
    {
        var result = Validator.Validate(new EmailSendToUsersDto(new(subject!, body!), [First]));

        Assert.Equal((invalidSubject ? 1 : 0) + (invalidBody ? 1 : 0), result.Errors.Count);
        if (invalidSubject)
            Assert.Contains(result.Errors, e => e.PropertyName == "Email.MessageSubject" && e.ErrorCode == KoalaValidationErrorCodes.EmailSubjectEmpty);
        if (invalidBody)
            Assert.Contains(result.Errors, e => e.PropertyName == "Email.MessageBody" && e.ErrorCode == KoalaValidationErrorCodes.EmailBodyEmpty);
    }

    public enum MessageShape { Absent, NoSubject, NoBody, BothFieldsEmpty }
    public enum InvalidRecipientShape { Absent, Empty, EmptyElement }

    [Theory]
    [InlineData(MessageShape.Absent, InvalidRecipientShape.Absent)]
    [InlineData(MessageShape.Absent, InvalidRecipientShape.Empty)]
    [InlineData(MessageShape.Absent, InvalidRecipientShape.EmptyElement)]
    [InlineData(MessageShape.NoSubject, InvalidRecipientShape.Absent)]
    [InlineData(MessageShape.NoSubject, InvalidRecipientShape.EmptyElement)]
    [InlineData(MessageShape.NoBody, InvalidRecipientShape.Empty)]
    [InlineData(MessageShape.NoBody, InvalidRecipientShape.EmptyElement)]
    [InlineData(MessageShape.BothFieldsEmpty, InvalidRecipientShape.Absent)]
    [InlineData(MessageShape.BothFieldsEmpty, InvalidRecipientShape.Empty)]
    [InlineData(MessageShape.BothFieldsEmpty, InvalidRecipientShape.EmptyElement)]
    public void ReportsEmailAndRecipientErrorsTogether(MessageShape message, InvalidRecipientShape recipients)
    {
        var email = message switch
        {
            MessageShape.NoSubject => new EmailSendRequestDto("", "Body"),
            MessageShape.NoBody => new EmailSendRequestDto("Subject", ""),
            MessageShape.BothFieldsEmpty => new EmailSendRequestDto("", ""),
            _ => null
        };
        List<Guid>? ids = recipients switch
        {
            InvalidRecipientShape.Empty => [],
            InvalidRecipientShape.EmptyElement => [First, Guid.Empty, Second],
            _ => null
        };
        var expectedProperties = new List<string>();
        if (message == MessageShape.Absent)
            expectedProperties.Add("Email");
        if (message is MessageShape.NoSubject or MessageShape.BothFieldsEmpty)
            expectedProperties.Add("Email.MessageSubject");
        if (message is MessageShape.NoBody or MessageShape.BothFieldsEmpty)
            expectedProperties.Add("Email.MessageBody");
        expectedProperties.Add(recipients == InvalidRecipientShape.EmptyElement ? "Users[1]" : "Users");

        var result = Validator.Validate(new EmailSendToUsersDto(email!, ids!));

        Assert.Equal(expectedProperties, result.Errors.Select(error => error.PropertyName));
    }
}
