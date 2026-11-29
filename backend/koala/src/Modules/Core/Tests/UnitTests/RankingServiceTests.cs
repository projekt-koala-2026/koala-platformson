using koala.src.Modules.Core.Entities;
using koala.src.Modules.Core;
using koala.src.Modules.Core.Services;
using koala.src.Shared;
using Xunit;
using Moq;
using koala.src.Shared.Account;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class RankingServiceTests
{
    [Fact]
    public async Task PublishRanking_RejectsAnonymousCaller()
    {
        await using var db = CoreTestDatabase.Create();
        var error = await Assert.ThrowsAsync<KoalaException>(() => new RankingService(db, null!).PublishRankingAsync(null!, Guid.NewGuid()));
        Assert.Equal(KoalaErrorCodes.Unauthenticated, error.ErrorCode);
    }

    [Fact]
    public async Task PublishRanking_RejectsNonAdminCaller()
    {
        await using var db = CoreTestDatabase.Create();

        var error = await Assert.ThrowsAsync<KoalaException>(() => new RankingService(db, null!).PublishRankingAsync(
            CoreTestDatabase.Principal(RoleNames.NAME_ORGANIZATION_EDITOR), Guid.NewGuid()));

        Assert.Equal(KoalaErrorCodes.Forbidden, error.ErrorCode);
    }

    [Fact]
    public async Task PublishRanking_RejectsWhenNoRankingHasBeenGenerated()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        var subedition = new SubEdition
        {
            Id = Guid.NewGuid(), EditionId = edition.Id, Edition = edition, Name = "Round", State = LifecycleStates.STATE_CLOSED,
            AnswerOpen = DateTime.UtcNow.AddDays(-2), AnswerClose = DateTime.UtcNow.AddDays(-1),
            CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
        };
        db.SubEditions.Add(subedition);
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<KoalaException>(() => new RankingService(db, null!).PublishRankingAsync(CoreTestDatabase.Admin(), subedition.Id));
        Assert.Equal(KoalaErrorCodes.Conflict, error.ErrorCode);
        Assert.False(subedition.RankingPublished);
    }

    [Fact]
    public async Task PublishRanking_MarksExistingRankingAsPublished()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        var subedition = new SubEdition
        {
            Id = Guid.NewGuid(), EditionId = edition.Id, Edition = edition, Name = "Round", State = LifecycleStates.STATE_CLOSED,
            AnswerOpen = DateTime.UtcNow.AddDays(-2), AnswerClose = DateTime.UtcNow.AddDays(-1),
            CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
        };
        db.SubEditions.Add(subedition);
        db.Rankings.Add(new Ranking
        {
            Id = Guid.NewGuid(), SubeditionId = subedition.Id, SubEdition = subedition, TeamName = "Team",
            Tier = CompetitionTiers.TIER_1, Points = 1, PointsMax = 1,
            CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
        });
        await db.SaveChangesAsync();

        await new RankingService(db, null!).PublishRankingAsync(CoreTestDatabase.Admin(), subedition.Id);

        Assert.True(subedition.RankingPublished);
    }

    [Fact]
    public async Task PublishRanking_RejectsUnknownSubedition()
    {
        await using var db = CoreTestDatabase.Create();

        var error = await Assert.ThrowsAsync<KoalaException>(() => new RankingService(db, null!)
            .PublishRankingAsync(CoreTestDatabase.Admin(), Guid.NewGuid()));

        Assert.Equal(KoalaErrorCodes.SubEditionNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task PublishRanking_IsIdempotentForExistingRanking()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(edition);
        db.SubEditions.Add(subedition);
        db.Rankings.Add(new Ranking
        {
            Id = Guid.NewGuid(), SubeditionId = subedition.Id, SubEdition = subedition, TeamName = "Team",
            Tier = CompetitionTiers.TIER_1, Points = 2, PointsMax = 3,
            CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
        });
        await db.SaveChangesAsync();
        var service = new RankingService(db, null!);

        await service.PublishRankingAsync(CoreTestDatabase.Admin(), subedition.Id);
        await service.PublishRankingAsync(CoreTestDatabase.Admin(), subedition.Id);

        Assert.True(subedition.RankingPublished);
        Assert.Single(db.Rankings);
    }

    [Fact]
    public async Task PublishRanking_DoesNotChangePublicationStateOfOtherSubeditions()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        var target = NewSubedition(edition);
        var other = NewSubedition(edition);
        other.RankingPublished = false;
        db.SubEditions.AddRange(target, other);
        db.Rankings.Add(NewRanking(target, "Target team", CompetitionTiers.TIER_1, 1));
        db.Rankings.Add(NewRanking(other, "Other team", CompetitionTiers.TIER_1, 2));
        await db.SaveChangesAsync();

        await new RankingService(db, null!).PublishRankingAsync(CoreTestDatabase.Admin(), target.Id);

        Assert.True(target.RankingPublished);
        Assert.False(other.RankingPublished);
    }

    [Fact]
    public async Task GetRanking_HidesUnpublishedRowsUnlessExplicitlyIncluded()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        var subedition = new SubEdition
        {
            Id = Guid.NewGuid(), EditionId = edition.Id, Edition = edition, Name = "Round", State = LifecycleStates.STATE_CLOSED,
            AnswerOpen = DateTime.UtcNow.AddDays(-2), AnswerClose = DateTime.UtcNow.AddDays(-1),
            CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1, RankingPublished = false
        };
        db.SubEditions.Add(subedition);
        db.Rankings.Add(new Ranking
        {
            Id = Guid.NewGuid(), SubeditionId = subedition.Id, SubEdition = subedition, TeamName = "Team",
            Tier = CompetitionTiers.TIER_1, Points = 1, PointsMax = 1,
            CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
        });
        await db.SaveChangesAsync();
        var service = new RankingService(db, null!);

        var (publicRanking, publicPage) = await service.GetRankingAsync(subedition.Id, null, new PageQueryDto());
        var (internalRanking, internalPage) = await service.GetRankingAsync(subedition.Id, null, new PageQueryDto(), includeUnpublished: true);

        Assert.Empty(publicRanking);
        Assert.Equal(0, publicPage.TotalNumber);
        Assert.Single(internalRanking);
        Assert.Equal(1, internalPage.TotalNumber);
    }

    [Fact]
    public async Task GetRanking_SortsByPointsThenTeamName()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(edition);
        subedition.RankingPublished = true;
        foreach (var (name, points) in new[] { ("Zeta", 5), ("Beta", 5), ("Alpha", 2) })
        {
            db.Rankings.Add(new Ranking
            {
                Id = Guid.NewGuid(), SubeditionId = subedition.Id, SubEdition = subedition, TeamName = name,
                Tier = CompetitionTiers.TIER_1, Points = points, PointsMax = 5,
                CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
            });
        }
        db.SubEditions.Add(subedition);
        await db.SaveChangesAsync();

        var (ranking, _) = await new RankingService(db, null!).GetRankingAsync(subedition.Id, null, new PageQueryDto(0, 10));

        Assert.Equal(new[] { "Beta", "Zeta", "Alpha" }, ranking.Select(item => item.TeamName));
    }



    [Fact]
    public async Task GetRanking_FiltersByTierAndComputesPaginationFromFilteredRows()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(edition);
        subedition.RankingPublished = true;
        db.SubEditions.Add(subedition);
        db.Rankings.AddRange(
            NewRanking(subedition, "Tier one", CompetitionTiers.TIER_1, 7),
            NewRanking(subedition, "Tier two A", CompetitionTiers.TIER_2, 6),
            NewRanking(subedition, "Tier two B", CompetitionTiers.TIER_2, 5));
        await db.SaveChangesAsync();

        var (ranking, pagination) = await new RankingService(db, null!).GetRankingAsync(
            subedition.Id, CompetitionTiers.TIER_2, new PageQueryDto(0, 1));

        Assert.Single(ranking);
        Assert.Equal("Tier two A", ranking[0].TeamName);
        Assert.Equal(2, pagination.TotalNumber);
    }

    [Fact]
    public async Task GetRanking_EmptyTierFilterDoesNotRestrictResults()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(edition);
        subedition.RankingPublished = true;
        db.SubEditions.Add(subedition);
        db.Rankings.AddRange(
            NewRanking(subedition, "Tier one", CompetitionTiers.TIER_1, 1),
            NewRanking(subedition, "Tier two", CompetitionTiers.TIER_2, 1));
        await db.SaveChangesAsync();

        var (ranking, pagination) = await new RankingService(db, null!).GetRankingAsync(
            subedition.Id, "  ", new PageQueryDto(0, 10));

        Assert.Equal(2, ranking.Count);
        Assert.Equal(2, pagination.TotalNumber);
    }

    [Fact]
    public async Task GetRanking_ReturnsEmptyPageWhenOffsetExceedsFilteredResults()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        var subedition = NewSubedition(edition);
        subedition.RankingPublished = true;
        db.SubEditions.Add(subedition);
        db.Rankings.Add(NewRanking(subedition, "Team", CompetitionTiers.TIER_1, 1));
        await db.SaveChangesAsync();

        var (ranking, pagination) = await new RankingService(db, null!).GetRankingAsync(
            subedition.Id, null, new PageQueryDto(2, 5));

        Assert.Empty(ranking);
        Assert.Equal(1, pagination.TotalNumber);
        Assert.Equal(2, pagination.PageNumber);
        Assert.Equal(5, pagination.PageSize);
    }

    [Fact]
    public async Task GetRanking_OnlyReturnsRowsForRequestedSubedition()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition();
        var requested = NewSubedition(edition);
        requested.RankingPublished = true;
        var other = NewSubedition(edition);
        other.RankingPublished = true;
        db.SubEditions.AddRange(requested, other);
        db.Rankings.AddRange(
            NewRanking(requested, "Requested team", CompetitionTiers.TIER_1, 1),
            NewRanking(other, "Other team", CompetitionTiers.TIER_1, 100));
        await db.SaveChangesAsync();

        var (ranking, pagination) = await new RankingService(db, null!).GetRankingAsync(
            requested.Id, null, new PageQueryDto(0, 10));

        Assert.Single(ranking);
        Assert.Equal("Requested team", ranking[0].TeamName);
        Assert.Equal(1, pagination.TotalNumber);
    }

    [Fact]
    public async Task GenerateRanking_CalculatesPointsByTeamTierAndReplacesOldRows()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_CLOSED);
        var subedition = NewSubedition(edition);
        var tier1Task = NewTask(subedition, CompetitionTiers.TIER_1);
        var tier2Task = NewTask(subedition, CompetitionTiers.TIER_2);
        var tier1TeamId = Guid.NewGuid();
        var tier2TeamId = Guid.NewGuid();
        subedition.RankingPublished = true;
        var oldRanking = new Ranking
        {
            Id = Guid.NewGuid(), SubeditionId = subedition.Id, SubEdition = subedition, TeamName = "Old result",
            Tier = CompetitionTiers.TIER_1, Points = 0, PointsMax = 1,
            CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
        };
        var reviewer1 = Guid.NewGuid();
        var reviewer2 = Guid.NewGuid();
        var submission1 = CompletedSubmission(tier1Task, tier1TeamId, reviewer1, reviewer2, true);
        var submission2 = CompletedSubmission(tier1Task, tier2TeamId, reviewer1, reviewer2, true);
        var submission3 = CompletedSubmission(tier2Task, tier2TeamId, reviewer1, reviewer2, false);
        db.SubEditions.Add(subedition);
        db.TaskSubmissions.AddRange(submission1, submission2, submission3);
        db.Rankings.Add(oldRanking);
        await db.SaveChangesAsync();

        var teams = new Mock<IAccountModule>();
        teams.Setup(module => module.Internal_GetTeamsForEditionAsync(edition.Id)).ReturnsAsync(
        [
            new _TeamResponseDto(tier1TeamId, edition.Id, Guid.NewGuid(), null, CompetitionTiers.TIER_1, "Tier one team"),
            new _TeamResponseDto(tier2TeamId, edition.Id, Guid.NewGuid(), null, CompetitionTiers.TIER_2, "Tier two team")
        ]);

        await new RankingService(db, teams.Object).GenereteRankingFromSubEdtionAsync(CoreTestDatabase.Admin(), subedition.Id);

        var results = db.Rankings.Where(r => r.SubeditionId == subedition.Id).OrderBy(r => r.Tier).ToList();
        Assert.Equal(2, results.Count);
        Assert.DoesNotContain(results, result => result.TeamName == "Old result");
        Assert.Equal(1, Assert.Single(results, result => result.TeamName == "Tier one team").Points);
        var tier2Result = Assert.Single(results, result => result.TeamName == "Tier two team");
        Assert.Equal(1, tier2Result.Points);
        Assert.Equal(2, tier2Result.PointsMax);
        Assert.False(subedition.RankingPublished);
    }



    [Fact]
    public async Task GenerateRanking_RejectsUnknownSubedition()
    {
        await using var db = CoreTestDatabase.Create();

        var error = await Assert.ThrowsAsync<KoalaException>(() => new RankingService(db, null!)
            .GenereteRankingFromSubEdtionAsync(CoreTestDatabase.Admin(), Guid.NewGuid()));

        Assert.Equal(KoalaErrorCodes.SubEditionNotFound, error.ErrorCode);
    }

    [Fact]
    public async Task GenerateRanking_CountsTasksInMaximumAndOnlyAwardsTrueFinalScores()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_CLOSED);
        var subedition = NewSubedition(edition);
        var tier1Task = NewTask(subedition, CompetitionTiers.TIER_1);
        var anotherTier1Task = NewTask(subedition, CompetitionTiers.TIER_1);
        var tier2Task = NewTask(subedition, CompetitionTiers.TIER_2);
        var teamId = Guid.NewGuid();
        var reviewer1 = Guid.NewGuid();
        var reviewer2 = Guid.NewGuid();
        db.SubEditions.Add(subedition);
        db.TaskSubmissions.AddRange(
            CompletedSubmission(tier1Task, teamId, reviewer1, reviewer2, true),
            CompletedSubmission(anotherTier1Task, teamId, reviewer1, reviewer2, false),
            CompletedSubmission(tier2Task, teamId, reviewer1, reviewer2, true));
        await db.SaveChangesAsync();
        var account = new Mock<IAccountModule>();
        account.Setup(module => module.Internal_GetTeamsForEditionAsync(edition.Id)).ReturnsAsync(
            [new _TeamResponseDto(teamId, edition.Id, Guid.NewGuid(), null, CompetitionTiers.TIER_2, "Complete team")]);

        await new RankingService(db, account.Object).GenereteRankingFromSubEdtionAsync(CoreTestDatabase.Admin(), subedition.Id);

        var result = Assert.Single(db.Rankings);
        Assert.Equal(2, result.Points);
        Assert.Equal(3, result.PointsMax);
        Assert.Equal(CompetitionTiers.TIER_2, result.Tier);
    }

    [Fact]
    public async Task GenerateRanking_CreatesZeroPointRowsForTeamsWithoutSubmissions()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_CLOSED);
        var subedition = NewSubedition(edition);
        NewTask(subedition, CompetitionTiers.TIER_1);
        db.SubEditions.Add(subedition);
        await db.SaveChangesAsync();
        var teamId = Guid.NewGuid();
        var account = new Mock<IAccountModule>();
        account.Setup(module => module.Internal_GetTeamsForEditionAsync(edition.Id)).ReturnsAsync(
            [new _TeamResponseDto(teamId, edition.Id, Guid.NewGuid(), null, CompetitionTiers.TIER_1, "No submissions")]);

        await new RankingService(db, account.Object).GenereteRankingFromSubEdtionAsync(CoreTestDatabase.Admin(), subedition.Id);

        var result = Assert.Single(db.Rankings);
        Assert.Equal("No submissions", result.TeamName);
        Assert.Equal(0, result.Points);
        Assert.Equal(1, result.PointsMax);
    }

    [Fact]
    public async Task GenerateRanking_DoesNotDeleteRankingsForOtherSubeditions()
    {
        await using var db = CoreTestDatabase.Create();
        var edition = CoreTestDatabase.Edition(state: LifecycleStates.STATE_CLOSED);
        var target = NewSubedition(edition);
        var other = NewSubedition(edition);
        db.SubEditions.AddRange(target, other);
        var otherRanking = NewRanking(other, "Preserved team", CompetitionTiers.TIER_1, 4);
        db.Rankings.Add(otherRanking);
        await db.SaveChangesAsync();
        var account = new Mock<IAccountModule>();
        account.Setup(module => module.Internal_GetTeamsForEditionAsync(edition.Id)).ReturnsAsync(
            [new _TeamResponseDto(Guid.NewGuid(), edition.Id, Guid.NewGuid(), null, CompetitionTiers.TIER_1, "Target team")]);

        await new RankingService(db, account.Object).GenereteRankingFromSubEdtionAsync(CoreTestDatabase.Admin(), target.Id);

        Assert.Contains(db.Rankings, ranking => ranking.Id == otherRanking.Id && ranking.TeamName == "Preserved team");
        Assert.Contains(db.Rankings, ranking => ranking.SubeditionId == target.Id && ranking.TeamName == "Target team");
        Assert.Equal(2, db.Rankings.Count());
    }







    private static SubEdition NewSubedition(Edition edition)
    {
        var now = DateTime.UtcNow;
        return new SubEdition
        {
            Id = Guid.NewGuid(), EditionId = edition.Id, Edition = edition, Name = "Closed round",
            State = LifecycleStates.STATE_CLOSED, AnswerOpen = now.AddDays(-3), AnswerClose = now.AddDays(-2),
            CreatedAt = now, UpdatedAt = now, Version = 1
        };
    }

    private static TaskItem NewTask(SubEdition subedition, string tier)
    {
        var task = new TaskItem
        {
            Id = Guid.NewGuid(), SubEditionId = subedition.Id, SubEdition = subedition, Name = Guid.NewGuid().ToString(),
            Tier = tier, ContentJson = "{}", CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
        };
        subedition.TaskItems.Add(task);
        return task;
    }

    private static Ranking NewRanking(SubEdition subedition, string teamName, string tier, int points) => new()
    {
        Id = Guid.NewGuid(), SubeditionId = subedition.Id, SubEdition = subedition, TeamName = teamName,
        Tier = tier, Points = points, PointsMax = 10,
        CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
    };

    private static TaskSubmission CompletedSubmission(TaskItem task, Guid teamId, Guid reviewer1, Guid reviewer2, bool score) => new()
    {
        TaskId = task.Id, TaskItem = task, TeamId = teamId, Submission = "answer", State = "SUBMITTED",
        Reviewer1Id = reviewer1, Reviewer2Id = reviewer2, Review1Score = score, Review2Score = score,
        AutoReviewState = score, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
    };
}
