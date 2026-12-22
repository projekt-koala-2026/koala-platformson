using System.Text.Json;
using koala.src.Modules.Account.Dtos;
using Xunit;

namespace koala.src.Modules.Account.Tests.ValidationTests;

public class TeamStateUpdateDtoValidationTests
{
    private static readonly JsonSerializerOptions WebJson = new(JsonSerializerDefaults.Web);

    [Theory]
    [InlineData("{\"isCensored\":true}", true)]
    [InlineData("{\"isCensored\":false}", false)]
    public void ExplicitStateIsDeserializedAndAccepted(string json, bool state)
    {
        var dto = Assert.IsType<TeamStateUpdateDto>(JsonSerializer.Deserialize<TeamStateUpdateDto>(json, WebJson));
        Assert.Equal(state, dto.IsCensored);
        ValidationAssertions.IsValid(new TeamStateUpdateDtoValidator(), dto);
    }

    [Theory]
    [InlineData("{}")]
    [InlineData("{\"unrelated\":false}")]
    [InlineData("{\"isCensored\":null}")]
    [InlineData("{\"isCensored\":0}")]
    [InlineData("{\"isCensored\":\"false\"}")]
    public void MissingOrNonBooleanStateIsRejectedDuringDeserialization(string json)
    {
        Assert.Throws<JsonException>(() => JsonSerializer.Deserialize<TeamStateUpdateDto>(json, WebJson));
    }
}
