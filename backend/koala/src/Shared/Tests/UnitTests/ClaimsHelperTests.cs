using System.Security.Claims;
using Xunit;
using static koala.src.Shared.RoleNames;

namespace koala.src.Shared.Tests.UnitTests;

public class ClaimsHelperTests
{
    private static readonly (string Role, Func<ClaimsPrincipal?, bool> Check)[] RoleChecks =
    [
        (NAME_ORGANIZATION_ADMIN, ClaimsHelper.IsRoleOrganizationAdmin),
        (NAME_ORGANIZATION_RODO_MODERATOR, ClaimsHelper.IsRoleOrganizationRodoModerator),
        (NAME_ORGANIZATION_EDITOR, ClaimsHelper.IsRoleOrganizationEditor),
        (NAME_ORGANIZATION_REVIEWER, ClaimsHelper.IsRoleOrganizationReviewer),
        (NAME_TEAM_CAPTAIN, ClaimsHelper.IsRoleCaptain),
        (NAME_TEAM_GUARDIAN, ClaimsHelper.IsRoleGuardian)
    ];

    private static readonly (string ClaimType, Func<ClaimsPrincipal?, Guid> Read)[] GuidClaims =
    [
        (ClaimTypes.NameIdentifier, ClaimsHelper.GetUserGuid),
        ("SessionToken", ClaimsHelper.GetSessionTokenGuid),
        ("SessionId", ClaimsHelper.GetSessionIdGuid)
    ];

    private static readonly Guid Value = new("128fa22e-b598-44ac-a238-5827fb355c44");

    public static IEnumerable<object[]> RoleCases()
    {
        foreach (var (requested, _) in RoleChecks)
        {
            foreach (var (actual, _) in RoleChecks)
                yield return [requested, actual, "Test", requested == actual];

            yield return [requested, requested, null!, false];
            yield return [requested, requested.ToLowerInvariant(), "Test", false];
            yield return [requested, null!, "Test", false];
        }
    }

    [Theory]
    [MemberData(nameof(RoleCases))]
    public void RoleCheckRequiresMatchingRoleOnAuthenticatedPrincipal(string requested, string? actual,
        string? authenticationType, bool expected)
    {
        var check = RoleChecks.Single(entry => entry.Role == requested).Check;
        var principal = Principal(authenticationType, actual is null ? [] : [new Claim(ClaimTypes.Role, actual)]);
        Assert.Equal(expected, check(principal));
    }

    [Fact]
    public void EachRoleIsRecognizedWhenOneIdentityCarriesMultipleRoles()
    {
        var principal = Principal("Test", RoleChecks.Select(entry => new Claim(ClaimTypes.Role, entry.Role)).ToArray());
        Assert.All(RoleChecks, entry => Assert.True(entry.Check(principal)));
    }

    [Fact]
    public void RoleCheckUsesConfiguredRoleClaimType()
    {
        var claims = new[] { new Claim("custom-role", NAME_TEAM_GUARDIAN), new Claim(ClaimTypes.Role, NAME_TEAM_CAPTAIN) };
        var principal = new ClaimsPrincipal(new ClaimsIdentity(claims, "Test", ClaimTypes.Name, "custom-role"));

        Assert.True(ClaimsHelper.IsRoleGuardian(principal));
        Assert.False(ClaimsHelper.IsRoleCaptain(principal));
    }

    [Fact]
    public void APrincipalWithoutAnIdentityHasNoAuthenticationRolesOrIdentifiers()
    {
        foreach (var principal in new[] { null, new ClaimsPrincipal() })
        {
            Assert.False(ClaimsHelper.IsAuthenticated(principal));
            Assert.All(RoleChecks, entry => Assert.False(entry.Check(principal)));
            Assert.All(GuidClaims, entry => Assert.Equal(Guid.Empty, entry.Read(principal)));
        }
    }

    [Theory]
    [InlineData(null, false)]
    [InlineData("", false)]
    [InlineData("SessionCookie", true)]
    public void AuthenticationComesFromTheIdentity(string? authenticationType, bool expected) =>
        Assert.Equal(expected, ClaimsHelper.IsAuthenticated(Principal(authenticationType)));

    public static IEnumerable<object[]> GuidCases()
    {
        foreach (var (type, _) in GuidClaims)
        {
            yield return [type, null!, "Test", Guid.Empty];
            yield return [type, "", "Test", Guid.Empty];
            yield return [type, "not-a-guid", "Test", Guid.Empty];
            yield return [type, Guid.Empty.ToString(), "Test", Guid.Empty];
            yield return [type, Value.ToString("D"), null!, Guid.Empty];
            foreach (var format in new[] { "D", "N", "B", "P", "X" })
                yield return [type, Value.ToString(format), "Test", Value];
        }
    }

    [Theory]
    [MemberData(nameof(GuidCases))]
    public void GuidReaderRequiresItsOwnParseableClaimAndAuthentication(string type, string? value,
        string? authenticationType, Guid expected)
    {
        var read = GuidClaims.Single(entry => entry.ClaimType == type).Read;
        var claims = GuidClaims.Where(entry => entry.ClaimType != type)
            .Select(entry => new Claim(entry.ClaimType, Guid.NewGuid().ToString())).ToList();
        if (value is not null)
            claims.Add(new Claim(type, value));

        Assert.Equal(expected, read(Principal(authenticationType, claims.ToArray())));
    }

    [Theory]
    [InlineData(ClaimTypes.NameIdentifier)]
    [InlineData("SessionToken")]
    [InlineData("SessionId")]
    public void GuidReaderUsesTheFirstClaimWhenTheTypeAppearsTwice(string type)
    {
        var read = GuidClaims.Single(entry => entry.ClaimType == type).Read;
        var principal = Principal("Test", new Claim(type, "invalid"), new Claim(type, Value.ToString()));

        Assert.Equal(Guid.Empty, read(principal));
    }

    private static ClaimsPrincipal Principal(string? authenticationType, params Claim[] claims) =>
        new(new ClaimsIdentity(claims, authenticationType));
}
