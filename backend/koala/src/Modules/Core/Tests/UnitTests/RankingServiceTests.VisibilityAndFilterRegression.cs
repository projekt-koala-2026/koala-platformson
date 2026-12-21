using System.Security.Claims;
using koala.src.Modules.Core.Dtos;
using koala.src.Modules.Core.Services;
using koala.src.Shared;
using Moq;
using Xunit;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class RankingServiceTests
{
    public static IEnumerable<object?[]> RankingReaderCases()
    {
        foreach (var total in new[] { false, true })
        foreach (var published in new[] { false, true })
        foreach (var role in new[] { null, RoleNames.NAME_TEAM_CAPTAIN, RoleNames.NAME_ORGANIZATION_REVIEWER, RoleNames.NAME_ORGANIZATION_ADMIN })
            yield return [total, published, role];
    }

    [Theory]
    [MemberData(nameof(RankingReaderCases))]
    public async Task RankingReads_KeepCensoredTeamsInPointsOrderAndRevealIdentityOnlyToTheirCaptain(bool total,
        bool published, string? role)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var series = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED);
        edition.AreRankingsPublic = published;
        series.AreRankingsPublic = published;
        var ranking = total ? edition.Tier1RankingTotal : series.Tier1Ranking;
        var ownerId = total ? edition.Id : series.Id;
        var team = Team(edition.Id, CompetitionTiers.TIER_1, "Current team name");
        var leader = Row(ranking, "Censored leader", 9, 10);
        leader.IsPointsCensored = true;
        leader.SourceTeamId = Guid.NewGuid();
        var competitor = Row(ranking, team.Name, 6, 10);
        competitor.SourceTeamId = Guid.NewGuid();
        var own = Row(ranking, "Old team name", 0, 10);
        own.IsPointsCensored = true;
        own.SourceTeamId = team.TeamId;
        db.Etap1Series.Add(series);
        db.RankingDatas.AddRange(competitor, own, leader);
        await db.SaveChangesAsync();
        var account = Accounts(edition.Id, team);
        account.Setup(a => a.Internal_GetTeamForCaptainAsync(team.CaptainId)).ReturnsAsync(team);
        var service = new RankingService(db, account.Object);
        var caller = role == null ? null : RankingCaller(role, team.CaptainId);
        bool admin = role == RoleNames.NAME_ORGANIZATION_ADMIN;
        var query = new RankingDataQueryDto(PageSize: 1);

        if (!published && !admin)
        {
            var error = await Assert.ThrowsAsync<KoalaException>(() => ReadRankingPageAsync(service, caller, total, ownerId, ranking.RankingId, query));
            Assert.Equal(KoalaErrorCodes.RankingNotFound, error.ErrorCode);
            account.Verify(a => a.Internal_GetTeamForCaptainAsync(It.IsAny<Guid>()), Times.Never);
            return;
        }

        var expected = caller == null ? new[] { leader, competitor } : new[] { leader, competitor, own };
        for (int page = 0; page < expected.Length; page++)
        {
            var (rows, pagination) = await ReadRankingPageAsync(service, caller, total, ownerId, ranking.RankingId,
                query with { PageNumber = page });
            var item = Assert.Single(rows);
            var original = expected[page];
            Assert.Equal(original.Id, item.Id);
            Assert.Equal(original.PointsMax, item.PointsMax);
            Assert.Equal(original.IsPointsCensored, item.IsPointsCensored);
            Assert.Equal(original.IsPointsCensored && !admin ? (int?)null : original.PointsAchived, item.PointsAchived);
            Assert.Equal(role == RoleNames.NAME_TEAM_CAPTAIN && original.Id == own.Id ? team.TeamId : (Guid?)null, item.TeamId);
            Assert.Equal(new ApiPagination(page, 1, expected.Length), pagination);
        }
        var (pastEnd, pastEndPage) = await ReadRankingPageAsync(service, caller, total, ownerId, ranking.RankingId,
            query with { PageNumber = expected.Length });
        Assert.Empty(pastEnd);
        Assert.Equal(new ApiPagination(expected.Length, 1, expected.Length), pastEndPage);
    }

    public enum AdminSchoolSearch { Name, City, Both, Disjoint, Whitespace, Underscore, PercentSign, ZeroScore }

    public static IEnumerable<object[]> AdminSchoolSearchCases()
    {
        foreach (var total in new[] { false, true })
        foreach (var search in Enum.GetValues<AdminSchoolSearch>())
            yield return [total, search];
    }

    [Theory]
    [MemberData(nameof(AdminSchoolSearchCases))]
    public async Task RankingSchoolFilters_CombineLiteralSearchesAndCountMatchesBeforePaging(bool total, AdminSchoolSearch search)
    {
        await using var db = CoreTestDatabase.CreateRelational();
        var edition = CoreTestDatabase.Edition();
        var series = CoreTestDatabase.Series(edition, LifecycleStates.STATE_CLOSED);
        var ranking = total ? edition.Tier1RankingTotal : series.Tier1Ranking;
        var otherTier = total ? edition.Tier2RankingTotal : series.Tier2Ranking;
        var ownerId = total ? edition.Id : series.Id;
        var alpha = Row(ranking, "Alpha", 5, 10);
        alpha.SchoolName = "Alpha Academy";
        alpha.SchoolCity = "Warsaw";
        var beta = Row(ranking, "Beta", 7, 10);
        beta.SchoolName = "Alpha Academy";
        beta.SchoolCity = "Gdansk";
        var gamma = Row(ranking, "Gamma", 2, 10);
        gamma.SchoolName = "Technical_100%";
        gamma.SchoolCity = "Warsaw";
        var delta = Row(ranking, "Delta", 0, 10);
        delta.SchoolName = "Zulu TechnicalX1000";
        var unknown = Row(ranking, "Unknown", 4, 10);
        unknown.SchoolCity = "Warsaw";
        var foreign = Row(otherTier, "Foreign tier", 8, 10);
        foreign.SchoolName = "Alpha Academy";
        foreign.SchoolCity = "Gdansk";
        db.Etap1Series.Add(series);
        db.RankingDatas.AddRange(beta, gamma, unknown, delta, alpha, foreign);
        await db.SaveChangesAsync();
        var service = new RankingService(db, null!);
        var admin = CoreTestDatabase.Admin();
        (string? Name, string? City, Guid[] MatchingIds) filters = search switch
        {
            AdminSchoolSearch.Name => ("  aCaDeMy  ", null, [alpha.Id, beta.Id]),
            AdminSchoolSearch.City => (null, " wARSaW ", [alpha.Id, gamma.Id, unknown.Id]),
            AdminSchoolSearch.Both => ("Alpha", "gdansk", [beta.Id]),
            AdminSchoolSearch.Disjoint => ("technical", "gdansk", []),
            AdminSchoolSearch.Whitespace => (" ", "\t", [alpha.Id, beta.Id, gamma.Id, delta.Id, unknown.Id]),
            AdminSchoolSearch.Underscore => ("_100", null, [gamma.Id]),
            AdminSchoolSearch.PercentSign => ("100%", null, [gamma.Id]),
            AdminSchoolSearch.ZeroScore => ("zulu", null, [delta.Id]),
            _ => throw new ArgumentOutOfRangeException(nameof(search))
        };
        const int pageSize = 2;
        var (name, city, matchingIds) = filters;
        var query = new RankingDataQueryDto(PageSize: pageSize, SortBy: RankingDataSortBy.SchoolName, SchoolName: name, SchoolCity: city);

        for (int page = 0; page <= (matchingIds.Length + pageSize - 1) / pageSize; page++)
        {
            var (rows, pagination) = await ReadRankingPageAsync(service, admin, total, ownerId, ranking.RankingId,
                query with { PageNumber = page });
            Assert.Equal(matchingIds.Skip(page * pageSize).Take(pageSize), rows.Select(row => row.Id));
            Assert.Equal(new ApiPagination(page, pageSize, matchingIds.Length), pagination);
            Assert.All(rows, row => Assert.Equal(ranking.RankingId, row.RankingId));
        }
    }

    private static ClaimsPrincipal RankingCaller(string role, Guid userId) => new(
        new ClaimsIdentity([new(ClaimTypes.Role, role), new(ClaimTypes.NameIdentifier, userId.ToString())], "CoreTest"));
}
