using System.Text.Json;
using Moq;
using StackExchange.Redis;
using Xunit;

namespace koala.src.Shared.Tests.UnitTests;

public class CacheServiceTests
{
    private const string Key = "koala:test:key";

    [Theory]
    [InlineData(null, null)]
    [InlineData("", null)]
    [InlineData("false", "false")]
    [InlineData("Zażółć", "Zażółć")]
    public async Task ReadRawReturnsNullForMissingAndEmptyValues(string? stored, string? expected)
    {
        var (service, cache) = Create();
        cache.Setup(db => db.StringGetAsync(Key, CommandFlags.None)).ReturnsAsync((RedisValue)stored);

        Assert.Equal(expected, await service.GetValueAtKeyAsync(Key));
        cache.Verify(db => db.StringGetAsync(Key, CommandFlags.None), Times.Once);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("null")]
    [InlineData("{\"Count\":0,\"Name\":null}")]
    [InlineData("{\"Count\":2,\"Name\":\"section\"}")]
    public async Task ReadTypedDeserializesThePayloadOrReturnsDefault(string? stored)
    {
        var (service, cache) = Create();
        cache.Setup(db => db.StringGetAsync(Key, CommandFlags.None)).ReturnsAsync((RedisValue)stored);
        var expected = stored switch
        {
            "{\"Count\":0,\"Name\":null}" => new Payload(0, null),
            "{\"Count\":2,\"Name\":\"section\"}" => new Payload(2, "section"),
            _ => null
        };

        Assert.Equal(expected, await service.GetAsync<Payload>(Key));
    }

    [Fact]
    public async Task ReadTypedPropagatesInvalidJson()
    {
        var (service, cache) = Create();
        cache.Setup(db => db.StringGetAsync(Key, CommandFlags.None)).ReturnsAsync((RedisValue)"{broken");

        await Assert.ThrowsAsync<JsonException>(() => service.GetAsync<Payload>(Key));
    }

    [Theory]
    [InlineData(false, 1)]
    [InlineData(false, 600)]
    [InlineData(true, 1)]
    [InlineData(true, 600)]
    public async Task WriteUsesTheGivenExpiryForBothRawAndSerializedValues(bool typed, int seconds)
    {
        var (service, cache) = Create();
        Expiration expiry = TimeSpan.FromSeconds(seconds);
        RedisValue expected = typed ? "{\"Count\":2,\"Name\":\"section\"}" : "unmodified text";
        cache.Setup(db => db.StringSetAsync(Key, expected, expiry, It.IsAny<ValueCondition>(), CommandFlags.None))
            .ReturnsAsync(true);

        if (typed)
            await service.SetAsync(Key, new Payload(2, "section"), expiry);
        else
            await service.SetValueAtKeyAsync(Key, "unmodified text", expiry);

        cache.Verify(db => db.StringSetAsync(Key, expected, expiry, It.IsAny<ValueCondition>(), CommandFlags.None), Times.Once);
        cache.VerifyNoOtherCalls();
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task DeleteSendsTheSpecifiedKeyWhetherOrNotItExists(bool existed)
    {
        var (service, cache) = Create();
        cache.Setup(db => db.KeyDeleteAsync(Key, CommandFlags.None)).ReturnsAsync(existed);

        await service.RemoveKeyAsync(Key);

        cache.Verify(db => db.KeyDeleteAsync(Key, CommandFlags.None), Times.Once);
        cache.VerifyNoOtherCalls();
    }

    private static (CacheService Service, Mock<IDatabase> Database) Create()
    {
        var cache = new Mock<IDatabase>(MockBehavior.Strict);
        var connection = new Mock<IConnectionMultiplexer>(MockBehavior.Strict);
        connection.Setup(c => c.GetDatabase(-1, null)).Returns(cache.Object);
        return (new CacheService(connection.Object), cache);
    }

    public sealed record Payload(int Count, string? Name);
}
