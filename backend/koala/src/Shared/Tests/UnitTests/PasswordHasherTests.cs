using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;
using Xunit;

namespace koala.src.Shared.Tests.UnitTests;

public class PasswordHasherTests
{
    [Theory]
    [InlineData("a", "A")]
    [InlineData("Literał🎵", "Literał")]
    [InlineData(" spaces ", "spaces")]
    [InlineData("e\u0301", "\u00E9")]
    public void CurrentHashMatchesOnlyTheExactPassword(string password, string differentPassword)
    {
        var hash = PasswordHasher.Hash(password);

        Assert.NotEqual(password, hash);
        Assert.Equal((true, false, (string?)null), PasswordHasher.VerifyAndMaybeRehash(hash, password));
        Assert.Equal((false, false, (string?)null), PasswordHasher.VerifyAndMaybeRehash(hash, differentPassword));
    }

    [Fact]
    public void HashingTwiceUsesDifferentSalts()
    {
        const string password = "same password";
        var first = PasswordHasher.Hash(password);
        var second = PasswordHasher.Hash(password);

        Assert.NotEqual(first, second);
        Assert.True(PasswordHasher.VerifyAndMaybeRehash(first, password).Verified);
        Assert.True(PasswordHasher.VerifyAndMaybeRehash(second, password).Verified);
    }

    [Theory]
    [InlineData("")]
    [InlineData("AA==")]
    [InlineData("/w==")]
    public void RejectsEmptyTruncatedAndUnknownVersionHashes(string hash) =>
        Assert.Equal((false, false, (string?)null), PasswordHasher.VerifyAndMaybeRehash(hash, "password"));

    [Fact]
    public void CorrectLegacyPasswordReturnsAnUpgradedHash()
    {
        const string password = "legacy password";
        var legacyHasher = new PasswordHasher<object>(
            Options.Create(new PasswordHasherOptions { CompatibilityMode = PasswordHasherCompatibilityMode.IdentityV2 }));
        var legacyHash = legacyHasher.HashPassword(new object(), password);

        var (verified, needsRehash, newHash) = PasswordHasher.VerifyAndMaybeRehash(legacyHash, password);

        Assert.True(verified);
        Assert.True(needsRehash);
        Assert.NotNull(newHash);
        Assert.NotEqual(legacyHash, newHash);
        Assert.Equal((true, false, (string?)null), PasswordHasher.VerifyAndMaybeRehash(newHash, password));
        Assert.Equal((false, false, (string?)null), PasswordHasher.VerifyAndMaybeRehash(legacyHash, "wrong password"));
    }
}
