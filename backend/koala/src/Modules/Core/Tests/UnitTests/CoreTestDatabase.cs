using System.Security.Claims;
using koala.src.Modules.Core.Data;
using koala.src.Modules.Core.Entities;
using koala.src.Shared;
using Microsoft.EntityFrameworkCore;

namespace koala.src.Modules.Core.Tests.UnitTests;

internal static class CoreTestDatabase
{
    public static CoreDbContext Create()
    {
        var options = new DbContextOptionsBuilder<CoreDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        return new CoreDbContext(options);
    }

    public static CoreDbContext CreateRelational()
    {
        var options = new DbContextOptionsBuilder<CoreDbContext>()
            .UseSqlite("Data Source=:memory:")
            .Options;
        var context = new CoreDbContext(options);
        context.Database.OpenConnection();
        context.Database.EnsureCreated();
        return context;
    }

    public static ClaimsPrincipal Admin() => Principal(RoleNames.NAME_ORGANIZATION_ADMIN);

    public static ClaimsPrincipal Principal(params string[] roles) => new(
        new ClaimsIdentity(roles.Select(role => new Claim(ClaimTypes.Role, role)), "CoreTest"));

    public static Edition Edition(Guid? id = null, string state = LifecycleStates.STATE_INACTIVE, string name = "Test edition", int version = 1)
    {
        var now = DateTime.UtcNow;
        return new Edition
        {
            Id = id ?? Guid.NewGuid(), Name = name, State = state,
            TeamRegisterOpen = now.AddDays(1), TeamRegisterClose = now.AddDays(2),
            CreatedAt = now, UpdatedAt = now, Version = version,
            Tier1RankingTotal = Ranking(name + " primary total"),
            Tier2RankingTotal = Ranking(name + " secondary total")
        };
    }

    public static Ranking Ranking(string name = "Test ranking") => new()
    {
        RankingId = Guid.NewGuid(), Name = name, CreatedAt = DateTime.UtcNow,
        UpdatedAt = DateTime.UtcNow, Version = 1
    };

    public static Etap1Series Series(Edition edition, string state = LifecycleStates.STATE_ACTIVE,
        bool expired = false, string name = "Test series") => new()
    {
        Id = Guid.NewGuid(), EditionId = edition.Id, Edition = edition, Name = name, State = state,
        AnswerOpen = DateTime.UtcNow.AddDays(-2),
        AnswerClose = DateTime.UtcNow.AddDays(expired ? -1 : 1),
        CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1,
        Tier1Ranking = Ranking(name + " primary"), Tier2Ranking = Ranking(name + " secondary")
    };

    public static TaskItem Task(Etap1Series series, bool primary = true, bool secondary = true,
        string name = "Test task") => new()
    {
        Id = Guid.NewGuid(), Etap1SeriesId = series.Id, Etap1Series = series, Name = name,
        IsPrimarySchoolTask = primary, IsSecondarySchoolTask = secondary,
        CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
    };

    public static TaskPart Part(TaskItem task, string name = "Answer", int maximum = 100) => new()
    {
        Id = Guid.NewGuid(), TaskItemId = task.Id, TaskItem = task, Name = name, Description = "Test field",
        MaxSubmissionLength = maximum, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = 1
    };
}
