using FluentValidation;
using koala.src.Shared.Validation;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Abstractions;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace koala.src.Shared.Tests.UnitTests;

public class FluentValidationFilterTests
{
    [Theory]
    [InlineData(false, false)]
    [InlineData(false, true)]
    [InlineData(true, false)]
    [InlineData(true, true)]
    public async Task ValidOrUnregisteredArgumentsLetTheActionRunOnce(bool registerValidator, bool includeValidDto)
    {
        var services = new ServiceCollection();
        if (registerValidator)
            services.AddSingleton<IValidator<Request>>(new RequestValidator());
        using var provider = services.BuildServiceProvider();
        var context = Context(provider, includeValidDto ? new Request("Valid") : null);
        int calls = 0;

        await new FluentValidationFilter().OnActionExecutionAsync(context, () =>
        {
            calls++;
            return Task.FromResult(new ActionExecutedContext(context, [], context.Controller));
        });

        Assert.Equal(1, calls);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData(" \t")]
    public async Task InvalidArgumentReturnsTheValidationErrorBeforeRunningAction(string? name)
    {
        using var provider = new ServiceCollection()
            .AddSingleton<IValidator<Request>>(new RequestValidator()).BuildServiceProvider();
        var context = Context(provider, new Request(name));

        var error = await Assert.ThrowsAsync<ValidationException>(() =>
            new FluentValidationFilter().OnActionExecutionAsync(context, ActionMustNotRun));

        var failure = Assert.Single(error.Errors);
        Assert.Equal(nameof(Request.Name), failure.PropertyName);
        Assert.Equal("REQUIRED_NAME", failure.ErrorCode);
    }

    [Fact]
    public async Task PassesTheRequestCancellationTokenToAsyncValidation()
    {
        using var requestCancellation = new CancellationTokenSource();
        var validator = new InlineValidator<Request>();
        CancellationToken observedToken = default;
        validator.RuleFor(request => request.Name).MustAsync((_, token) =>
        {
            observedToken = token;
            return Task.FromResult(false);
        });
        using var provider = new ServiceCollection().AddSingleton<IValidator<Request>>(validator).BuildServiceProvider();
        var context = Context(provider, new Request("name"));
        context.HttpContext.RequestAborted = requestCancellation.Token;

        await Assert.ThrowsAsync<ValidationException>(() =>
            new FluentValidationFilter().OnActionExecutionAsync(context, ActionMustNotRun));

        Assert.Equal(requestCancellation.Token, observedToken);
    }

    private static Task<ActionExecutedContext> ActionMustNotRun() =>
        throw new InvalidOperationException("The action ran after a validation failure.");

    private static ActionExecutingContext Context(IServiceProvider provider, Request? request)
    {
        var http = new DefaultHttpContext { RequestServices = provider };
        var action = new ActionContext(http, new RouteData(), new ActionDescriptor());
        return new ActionExecutingContext(action, [], new Dictionary<string, object?>
        {
            ["unregistered"] = Guid.Empty,
            ["empty"] = null,
            ["request"] = request
        }, new object());
    }

    private sealed record Request(string? Name);

    private sealed class RequestValidator : AbstractValidator<Request>
    {
        public RequestValidator() => RuleFor(request => request.Name).NotEmpty().WithErrorCode("REQUIRED_NAME");
    }
}
