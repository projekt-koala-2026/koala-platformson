using koala.src.Shared;

namespace koala.src.Modules.Core.Dtos
{
    public enum RankingDataSortBy
    {
        Points,
        SchoolName,
        SchoolCity
    }

    public record RankingDataQueryDto(
        int PageNumber = 0,
        int PageSize = 16,
        RankingDataSortBy SortBy = RankingDataSortBy.Points,
        bool SortDescending = false,
        string? SchoolName = null,
        string? SchoolCity = null,
        bool OwnTeamOnly = false
    ) : PageQueryDto(PageNumber, PageSize);
}
