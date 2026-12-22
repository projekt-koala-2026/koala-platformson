using System.Text.Json;
using FluentValidation;
using FluentValidation.Results;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace koala.src.Shared.Tests.UnitTests;

public class KoalaExceptionHandlerTests
{
    [Theory]
    [InlineData(KoalaErrorCodes.Unauthenticated, 401)]
    [InlineData(KoalaErrorCodes.Forbidden, 403)]
    [InlineData(KoalaErrorCodes.UserNotGuardianOfThisTeam, 403)]
    [InlineData(KoalaErrorCodes.TeamNotFound, 404)]
    [InlineData(KoalaErrorCodes.RankingNotFound, 404)]
    [InlineData(KoalaErrorCodes.TaskSubmissionNotFound, 404)]
    [InlineData(KoalaErrorCodes.Conflict, 409)]
    [InlineData(KoalaErrorCodes.ResourceVersionConflict, 409)]
    [InlineData(KoalaErrorCodes.PostAlreadyPinned, 400)]
    [InlineData(KoalaErrorCodes.InvalidJson, 400)]
    [InlineData(KoalaErrorCodes.DatabaseError, 500)]
    [InlineData(KoalaErrorCodes.FileDeleteFailure, 500)]
    public async Task DomainErrorsPreserveCodeAndDetailWithTheMappedStatus(string code, int status)
    {
        using var services = new ServiceCollection().BuildServiceProvider();
        using var body = new MemoryStream();
        var http = Context(services, body);

        Assert.True(await new KoalaExceptionHandler().TryHandleAsync(http, new KoalaException(code, "Request details"), default));

        Assert.Equal(status, http.Response.StatusCode);
        body.Position = 0;
        using var json = await JsonDocument.ParseAsync(body);
        var data = json.RootElement;
        Assert.Equal(status, data.GetProperty("status").GetInt32());
        Assert.Equal(code, data.GetProperty("errorCode").GetString());
        Assert.Equal("Request details", data.GetProperty("detail").GetString());
        Assert.Equal("/api/test", data.GetProperty("instance").GetString());
    }

    [Fact]
    public async Task ValidationErrorsAreGroupedByFieldAndBlankCodesUseTheFallback()
    {
        using var services = new ServiceCollection().BuildServiceProvider();
        using var body = new MemoryStream();
        var http = Context(services, body);
        var failure = new ValidationException(
        [
            new ValidationFailure("Name", "missing") { ErrorCode = "REQUIRED" },
            new ValidationFailure("Name", "format") { ErrorCode = "FORMAT" },
            new ValidationFailure("Users[0]", "bad") { ErrorCode = " " }
        ]);

        Assert.True(await new KoalaExceptionHandler().TryHandleAsync(http, failure, default));

        Assert.Equal(StatusCodes.Status400BadRequest, http.Response.StatusCode);
        body.Position = 0;
        using var json = await JsonDocument.ParseAsync(body);
        Assert.Equal(KoalaErrorCodes.Validation, json.RootElement.GetProperty("errorCode").GetString());
        var errors = json.RootElement.GetProperty("errors");
        Assert.Equal(new[] { "REQUIRED", "FORMAT" }, errors.GetProperty("Name").EnumerateArray().Select(e => e.GetString()));
        Assert.Equal(KoalaValidationErrorCodes.InvalidValue, errors.GetProperty("Users[0]")[0].GetString());
    }

    [Fact]
    public async Task UnknownExceptionIsLeftToTheNextHandler()
    {
        using var services = new ServiceCollection().BuildServiceProvider();
        using var body = new MemoryStream();
        var http = Context(services, body);

        Assert.False(await new KoalaExceptionHandler().TryHandleAsync(http, new InvalidOperationException("Unexpected"), default));

        Assert.Equal(0, body.Length);
        Assert.Equal(StatusCodes.Status200OK, http.Response.StatusCode);
    }

    private static DefaultHttpContext Context(IServiceProvider services, Stream response)
    {
        var http = new DefaultHttpContext { RequestServices = services };
        http.Response.Body = response;
        http.Request.Path = "/api/test";
        return http;
    }
}
