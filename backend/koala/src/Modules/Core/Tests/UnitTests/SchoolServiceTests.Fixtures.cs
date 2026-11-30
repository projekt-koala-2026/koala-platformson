using koala.src.Modules.Core.Dtos;
using koala.src.Shared;

namespace koala.src.Modules.Core.Tests.UnitTests;

public partial class SchoolServiceTests
{
    private static SchoolCreateRequestDto Request(string rspo, string? type = null) => new(
        "Example school", "ES", "State", "City", "Main Street", "1", rspo,
        type ?? SchoolTypes.TYPE_3_TIER_1, "school@example.test");

    private static SchoolUpdateRequestDto UpdateRequest(string rspo, int version) => new(
        "Updated school", "US", "State", "City", "New Street", "2", rspo,
        SchoolTypes.TYPE_3_TIER_2, "updated@example.test", version);
}
