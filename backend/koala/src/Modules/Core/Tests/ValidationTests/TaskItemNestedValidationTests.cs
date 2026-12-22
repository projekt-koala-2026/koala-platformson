using koala.src.Modules.Core.Dtos;
using koala.src.Shared;
using Xunit;

namespace koala.src.Modules.Core.Tests.ValidationTests;

public class TaskItemNestedValidationTests
{
    private static readonly TaskItemCreateDtoValidator Validator = new();

    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    [InlineData(3)]
    public void AcceptsValidNamesOnEveryPart(int count)
    {
        var parts = Enumerable.Range(0, count)
            .Select(index => Part(index == 0 ? new string('A', 100) : $"Część {index}"))
            .ToList();

        Assert.Empty(Validator.Validate(new TaskItemCreateDto("Task", true, false, parts)).Errors);
    }

    [Theory]
    [InlineData(0, null, KoalaValidationErrorCodes.NameEmpty)]
    [InlineData(1, "", KoalaValidationErrorCodes.NameEmpty)]
    [InlineData(2, " \t", KoalaValidationErrorCodes.NameEmpty)]
    [InlineData(0, "Część\n", KoalaValidationErrorCodes.NameInvalidCharacter)]
    [InlineData(1, "Część😀", KoalaValidationErrorCodes.NameInvalidCharacter)]
    [InlineData(2, "Część\u200B", KoalaValidationErrorCodes.NameInvalidCharacter)]
    public void ReportsOnlyTheInvalidPartIndex(int invalidIndex, string? name, string expectedCode)
    {
        var parts = new List<TaskPartCreateDto> { Part("First"), Part("Second"), Part("Third") };
        parts[invalidIndex] = Part(name!);

        var error = Assert.Single(Validator.Validate(new TaskItemCreateDto("Task", true, true, parts)).Errors);

        Assert.Equal($"TaskPartCreateDtos[{invalidIndex}].Name", error.PropertyName);
        Assert.Equal(expectedCode, error.ErrorCode);
    }

    [Fact]
    public void ReportsRootAndMultiplePartErrorsWithoutLosingTheirPaths()
    {
        var dto = new TaskItemCreateDto("", false, true, [Part(new string('A', 101) + "\n"), Part("Valid"), Part("Invalid\n")]);

        var result = Validator.Validate(dto);

        Assert.Collection(result.Errors,
            error => Assert.Equal(("Name", KoalaValidationErrorCodes.NameEmpty), (error.PropertyName, error.ErrorCode)),
            error => Assert.Equal(("TaskPartCreateDtos[0].Name", KoalaValidationErrorCodes.NameTooLong), (error.PropertyName, error.ErrorCode)),
            error => Assert.Equal(("TaskPartCreateDtos[2].Name", KoalaValidationErrorCodes.NameInvalidCharacter), (error.PropertyName, error.ErrorCode)));
    }

    private static TaskPartCreateDto Part(string name) => new(name, "Description", 100, []);
}
