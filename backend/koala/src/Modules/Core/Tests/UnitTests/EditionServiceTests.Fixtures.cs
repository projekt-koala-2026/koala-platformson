using koala.src.Modules.Core.Data;
using koala.src.Modules.Core.Entities;
using koala.src.Modules.Core.Services;
using koala.src.Shared;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class EditionServiceTests
{
    private static EditionService CreateService(CoreDbContext db) => new(db, null!, string.Empty);

    private static Etap1Series NewSubedition(Edition edition, string name, int version = 1)
    {
        var open = DateTime.UtcNow.AddDays(1);
        return new Etap1Series
        {
            Id = Guid.NewGuid(), EditionId = edition.Id, Edition = edition, Name = name,
            State = LifecycleStates.STATE_INACTIVE, AnswerOpen = open, AnswerClose = open.AddDays(2),
            CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, Version = version,
            Tier1Ranking = CoreTestDatabase.Ranking(name + " primary"),
            Tier2Ranking = CoreTestDatabase.Ranking(name + " secondary")
        };
    }
}
