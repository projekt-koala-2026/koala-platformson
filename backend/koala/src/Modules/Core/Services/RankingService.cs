using System.Data;
using System.Security.Claims;
using koala.src.Modules.Account.Services;
using koala.src.Modules.Core.Data;
using koala.src.Modules.Core.Dtos;
using koala.src.Modules.Core.Entities;
using koala.src.Shared;
using koala.src.Shared.Account;
using Microsoft.AspNetCore.Mvc.RazorPages;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Org.BouncyCastle.Crypto.Engines;

namespace koala.src.Modules.Core.Services
{
    public class RankingService
    {
        private readonly CoreDbContext _db;
        private readonly IAccountModule _accountModule;

        public RankingService(CoreDbContext db, IAccountModule accountModule)
        {
            _db = db;
            _accountModule = accountModule;
        }

        public async Task CreateRankingsFromEtap1SeriesAsync(ClaimsPrincipal claimsPrincipal, Guid edition_id, Guid Etap1Series_id)
        {
            bool isAuthenticated = ClaimsHelper.IsAuthenticated(claimsPrincipal);
            bool isOrganizationAdmin = ClaimsHelper.IsRoleOrganizationAdmin(claimsPrincipal);

            if (!isAuthenticated)
            {
                throw new KoalaException(KoalaErrorCodes.Unauthenticated, "User not logged in");
            }

            if (!isOrganizationAdmin)
            {
                throw new KoalaException(KoalaErrorCodes.Forbidden, "User does not have permission to perform this operation on resource");
            }

            var Etap1Series = await _db.Etap1Series.Include(se => se.Edition).Include(se=> se.Tier1Ranking).Include(se => se.Tier2Ranking).FirstOrDefaultAsync(se => se.Id == Etap1Series_id && se.EditionId == edition_id);
            if (Etap1Series == null)
            {
                throw new KoalaException(KoalaErrorCodes.Etap1SeriesNotFound, "Provided Etap1Series does not exist or is not a part of this edition");
            }
            DateTime timeNow = DateTime.UtcNow;
            if (Etap1Series.State != LifecycleStates.STATE_CLOSED)
            {
                throw new KoalaException(KoalaErrorCodes.Conflict, "Rankings can only be generated for a closed Etap1Series");
            }

            await using var transaction = await _db.Database.BeginTransactionAsync(IsolationLevel.Serializable);
            if (await _db.TaskSubmissions.Include(ts=> ts.TaskPart).ThenInclude(tp => tp.TaskItem).AnyAsync(ts => ts.TaskPart.TaskItem.Etap1SeriesId == Etap1Series_id &&
                (ts.Reviewer1Id == null || ts.Reviewer2Id == null || ts.Reviewer1Id == ts.Reviewer2Id ||
                ts.Review1Score == null || ts.Review2Score == null || ts.Review1Score != ts.Review2Score)))
            {
                throw new KoalaException(KoalaErrorCodes.Conflict, "Not all task submissions have a final score");
            }

            var eligibleTasks = await _db.TaskItems
                .Include(t => t.TaskParts)
                .Where(t => t.Etap1SeriesId == Etap1Series_id &&
                    (t.IsPrimarySchoolTask == true || t.IsSecondarySchoolTask == true))
                .ToListAsync();
            var tier1Tasks = eligibleTasks.Where(t => t.IsPrimarySchoolTask == true).ToList();
            var tier2Tasks = eligibleTasks.Where(t => t.IsSecondarySchoolTask == true).ToList();

            if (tier1Tasks.Count == 0 || tier2Tasks.Count == 0)
            {
                throw new KoalaException(KoalaErrorCodes.TaskNotFound, "No tasks have been found for primary school or secondary school in this edition");
            }
            if (eligibleTasks.Any(t => !t.TaskParts.Any()))
                throw new KoalaException(KoalaErrorCodes.Conflict, "Every task used for ranking must have at least one task part");

            var submissions = await _db.TaskSubmissions
                .Include(ts => ts.TaskPart)
                .ThenInclude(tp => tp.TaskItem)
                .Where(ts => ts.TaskPart.TaskItem.Etap1SeriesId == Etap1Series_id)
                .ToListAsync();
            var teams = await _accountModule.Internal_GetTeamsForEditionAsync(Etap1Series.EditionId);
            if (teams.Count == 0)
            {
                throw new KoalaException(KoalaErrorCodes.Conflict, "No teams are registered for this edition");
            }

            var schoolIds = teams.Select(team => team.SchoolId).Distinct().ToArray();
            var schools = await _db.Schools.AsNoTracking()
                .Where(school => schoolIds.Contains(school.Id))
                .ToDictionaryAsync(school => school.Id);

            if (!await _db.Editions.AnyAsync(e => e.Id == edition_id && e.State != LifecycleStates.STATE_CLOSED))
            {
                throw new KoalaException(KoalaErrorCodes.Conflict, "The edition is closed");
            }

            var tier1RankingData = await _db.RankingDatas.Where(rd => rd.RankingId == Etap1Series.Tier1RankingId).ToListAsync();
            var tier2RankingData = await _db.RankingDatas.Where(rd => rd.RankingId == Etap1Series.Tier2RankingId).ToListAsync();

            
            Etap1Series.Tier1Ranking.Name = Etap1Series.Name + "- szkoły podstawowe";
            Etap1Series.Tier1Ranking.UpdatedAt = timeNow;
            Etap1Series.Tier1Ranking.Version++;

            Etap1Series.Tier2Ranking.Name = Etap1Series.Name + "- szkoły ponad podstawowe";
            Etap1Series.Tier2Ranking.UpdatedAt = timeNow;
            Etap1Series.Tier2Ranking.Version++;

            var submissionsByTeamAndPart = submissions.ToLookup(ts => (ts.TeamId, ts.TaskPartId));

            List<RankingData> RankingDataTier1 = new List<RankingData>();
            List<RankingData> RankingDataTier2 = new List<RankingData>();

            foreach (var teamInfo in teams)
            {
                if (teamInfo.Tier != CompetitionTiers.TIER_1 && teamInfo.Tier != CompetitionTiers.TIER_2)
                {
                    throw new KoalaException(KoalaErrorCodes.Conflict, "A team has an invalid tier");
                }

                var school = teamInfo.SchoolId is Guid schoolId ? schools.GetValueOrDefault(schoolId) : null;
                bool isTier1 = teamInfo.Tier == CompetitionTiers.TIER_1;
                var tasks = isTier1 ? tier1Tasks : tier2Tasks;
                var rankingRows = isTier1 ? RankingDataTier1 : RankingDataTier2;
                rankingRows.Add(new RankingData
                {
                    Id = Guid.CreateVersion7(),
                    RankingId = isTier1 ? Etap1Series.Tier1RankingId : Etap1Series.Tier2RankingId,
                    SourceTeamId = teamInfo.TeamId,
                    TeamName = teamInfo.Name,
                    SchoolName = school?.NameFull,
                    SchoolCity = school?.City,
                    HasQualifiedToNextEtap = false,
                    PointsAchived = ScoreTasks(teamInfo.TeamId, tasks, submissionsByTeamAndPart),
                    IsPointsCensored = RequiresAutomaticPointsCensorship(teamInfo),
                    PointsMax = tasks.Count,
                    CreatedAt = timeNow,
                    UpdatedAt = timeNow,
                    Version = 1
                });
            }

            PreserveCensorship(tier1RankingData.Concat(tier2RankingData), RankingDataTier1.Concat(RankingDataTier2));
            _db.RankingDatas.RemoveRange(tier1RankingData);
            _db.RankingDatas.RemoveRange(tier2RankingData);
            await _db.RankingDatas.AddRangeAsync(RankingDataTier1);
            await _db.RankingDatas.AddRangeAsync(RankingDataTier2);

            await _db.SaveChangesAsync();
            await transaction.CommitAsync();
        }

        private static int ScoreTasks(Guid teamId, IEnumerable<TaskItem> tasks, ILookup<(Guid TeamId, Guid TaskPartId), TaskPartSubmission> submissions)
        {
            return tasks.Count(task => task.TaskParts.All(part =>
                submissions[(teamId, part.Id)].Any(s => s.Review1Score == true && s.Review2Score == true)));
        }

        private static bool RequiresAutomaticPointsCensorship(_TeamResponseDto team) =>
            team.MemberCount <= 2 || team.GuardianId == null;

        public async Task GenereteEditionTotalRanking(ClaimsPrincipal claimsPrincipal, Guid edition_id)
        {
            bool isAuthenticated = ClaimsHelper.IsAuthenticated(claimsPrincipal);
            bool isOrganizationAdmin = ClaimsHelper.IsRoleOrganizationAdmin(claimsPrincipal);

            if (!isAuthenticated)
            {
                throw new KoalaException(KoalaErrorCodes.Unauthenticated, "User not logged in");
            }

            if (!isOrganizationAdmin)
            {
                throw new KoalaException(KoalaErrorCodes.Forbidden, "User does not have permission to perform this operation on resource");
            }

            var edition = await _db.Editions
                .Include(e => e.Tier1RankingTotal)
                .Include(e => e.Tier2RankingTotal)

                .Include(e => e.Etap1Series)
                .ThenInclude(e1s => e1s.Tier1Ranking)
                
                .Include(e => e.Etap1Series)
                .ThenInclude(e1s => e1s.Tier2Ranking)
                
                .FirstOrDefaultAsync(e => e.Id == edition_id);

            if (edition == null)
            {
                throw new KoalaException(KoalaErrorCodes.EditionNotFound, "Edition not found");
            }

            if(!edition.Etap1Series.Any())
            {
                throw new KoalaException(KoalaErrorCodes.Etap1SeriesNotFound, "Etap1Series not found for this edition");
            }

            if (edition.Etap1Series.Any(s => s.State != LifecycleStates.STATE_CLOSED))
            {
                throw new KoalaException(KoalaErrorCodes.Conflict, "Close all first-stage series before generating the total ranking");
            }

            await using var transaction = await _db.Database.BeginTransactionAsync(IsolationLevel.Serializable);
            bool keepSourceTeamIds = await _db.Editions.AnyAsync(e => e.Id == edition_id && e.State != LifecycleStates.STATE_CLOSED);
            var teams = keepSourceTeamIds ? await _accountModule.Internal_GetTeamsForEditionAsync(edition_id) : [];
            var teamsRequiringCensorship = teams.Where(RequiresAutomaticPointsCensorship).Select(team => team.TeamId).ToHashSet();
            DateTime timeNow = DateTime.UtcNow;
            var tier1SeriesRankingIds = edition.Etap1Series.Select(series => series.Tier1RankingId).ToHashSet();
            var tier2SeriesRankingIds = edition.Etap1Series.Select(series => series.Tier2RankingId).ToHashSet();
            var seriesRankingIds = tier1SeriesRankingIds.Concat(tier2SeriesRankingIds).ToArray();
            var seriesRows = await _db.RankingDatas.AsNoTracking()
                .Where(row => seriesRankingIds.Contains(row.RankingId))
                .ToListAsync();

            var previousTotalRows = await _db.RankingDatas
                .Where(row => row.RankingId == edition.Tier1RankingTotalId || row.RankingId == edition.Tier2RankingTotalId)
                .ToListAsync();
            var totalRows = CreateTotalRows(edition.Tier1RankingTotalId,
                seriesRows.Where(row => tier1SeriesRankingIds.Contains(row.RankingId)).ToList(), timeNow, keepSourceTeamIds, teamsRequiringCensorship)
                .Concat(CreateTotalRows(edition.Tier2RankingTotalId,
                    seriesRows.Where(row => tier2SeriesRankingIds.Contains(row.RankingId)).ToList(), timeNow, keepSourceTeamIds, teamsRequiringCensorship))
                .ToList();
            PreserveCensorship(previousTotalRows, totalRows);
            _db.RankingDatas.RemoveRange(previousTotalRows);
            await _db.RankingDatas.AddRangeAsync(totalRows);

            await _db.SaveChangesAsync();
            await transaction.CommitAsync();
        }

        private static void PreserveCensorship(IEnumerable<RankingData> previousRows, IEnumerable<RankingData> newRows)
        {
            static (Guid RankingId, Guid? TeamId, string? LegacyName) Identity(RankingData row) =>
                (row.RankingId, row.SourceTeamId, row.SourceTeamId.HasValue ? null : row.TeamName);

            var censoredRows = previousRows.Where(row => row.IsPointsCensored).Select(Identity).ToHashSet();
            foreach (var row in newRows)
                row.IsPointsCensored |= censoredRows.Contains(Identity(row));
        }

        private static IEnumerable<RankingData> CreateTotalRows(Guid rankingId, List<RankingData> seriesRows,
            DateTime timeNow, bool keepSourceTeamIds, IReadOnlySet<Guid> teamsRequiringCensorship)
        {
            // Older and manually added rows can be matched by name only when it identifies a single team.
            var teamIdsByName = seriesRows.Where(row => row.SourceTeamId.HasValue)
                .GroupBy(row => row.TeamName)
                .Select(rows => new { Name = rows.Key, Ids = rows.Select(row => row.SourceTeamId).Distinct().Take(2).ToArray() })
                .Where(team => team.Ids.Length == 1)
                .ToDictionary(team => team.Name, team => team.Ids[0]);

            var rowsByTeam = seriesRows.GroupBy(row =>
            {
                var teamId = row.SourceTeamId ?? teamIdsByName.GetValueOrDefault(row.TeamName);
                return (TeamId: teamId, LegacyTeamName: teamId.HasValue ? null : row.TeamName);
            });

            foreach (var rows in rowsByTeam)
            {
                var latestRows = rows.OrderByDescending(row => row.UpdatedAt).ThenByDescending(row => row.Id).ToList();
                var school = latestRows.FirstOrDefault(row => row.SchoolName != null || row.SchoolCity != null);
                yield return new RankingData
                {
                    Id = Guid.CreateVersion7(),
                    RankingId = rankingId,
                    SourceTeamId = keepSourceTeamIds ? rows.Key.TeamId : null,
                    TeamName = latestRows[0].TeamName,
                    SchoolName = school?.SchoolName,
                    SchoolCity = school?.SchoolCity,
                    PointsAchived = rows.Sum(row => row.PointsAchived),
                    IsPointsCensored = rows.Any(row => row.IsPointsCensored) ||
                        (rows.Key.TeamId is Guid teamId && teamsRequiringCensorship.Contains(teamId)),
                    PointsMax = rows.Sum(row => row.PointsMax),
                    CreatedAt = timeNow,
                    UpdatedAt = timeNow,
                    Version = 1
                };
            }
        }

        public async Task<RankingDataDto> UpsertRankingDataAsync(ClaimsPrincipal claimsPrincipal, Guid ranking_id, Guid ranking_data_id, RankingDataUpsertDto requestDto)
        {
            bool isAuthenticated = ClaimsHelper.IsAuthenticated(claimsPrincipal);
            bool isOrganizationAdmin = ClaimsHelper.IsRoleOrganizationAdmin(claimsPrincipal);

            if (!isAuthenticated)
            {
                throw new KoalaException(KoalaErrorCodes.Unauthenticated, "User not logged in");
            }

            if (!isOrganizationAdmin)
            {
                throw new KoalaException(KoalaErrorCodes.Forbidden, "User does not have permission to perform this operation on resource");
            }

            var ranking = await _db.Rankings.FirstOrDefaultAsync(r => r.RankingId == ranking_id);
            if (ranking == null)
            {
                throw new KoalaException(KoalaErrorCodes.RankingNotFound, "Ranking not found");
            }

            DateTime timeNow = DateTime.UtcNow;
            var rankingData = await _db.RankingDatas.FirstOrDefaultAsync(rd => rd.RankingId == ranking_id && rd.Id == ranking_data_id);
            if (rankingData != null)
            {
                if (requestDto.Version == null)
                {
                    throw new KoalaException(KoalaErrorCodes.BadRequest, "Version field is missing or is null");
                }
                if (rankingData.Version != requestDto.Version) throw new KoalaException(KoalaErrorCodes.ResourceVersionConflict, "The ranking row changed; refresh before saving.");
                rankingData.TeamName = requestDto.TeamName;
                rankingData.SchoolName = requestDto.SchoolName ?? rankingData.SchoolName;
                rankingData.SchoolCity = requestDto.SchoolCity ?? rankingData.SchoolCity;
                rankingData.HasQualifiedToNextEtap = requestDto.HasQualifiedToNextEtap;
                rankingData.PointsAchived = requestDto.PointsAchived;
                rankingData.PointsMax = requestDto.PointsMax;
                rankingData.IsPointsCensored = requestDto.IsPointsCensored ?? rankingData.IsPointsCensored;
                rankingData.UpdatedAt = timeNow;
                rankingData.Version++;

                try
                {
                    await _db.SaveChangesAsync();
                }
                catch (DbUpdateConcurrencyException)
                {
                    throw new KoalaException(KoalaErrorCodes.ResourceVersionConflict, "The resource changed while trying to update");
                }
            }
            else
            {
                rankingData = new RankingData
                {
                    Id = Guid.CreateVersion7(),
                    RankingId = ranking_id,
                    TeamName = requestDto.TeamName,
                    SchoolName = requestDto.SchoolName,
                    SchoolCity = requestDto.SchoolCity,
                    HasQualifiedToNextEtap = requestDto.HasQualifiedToNextEtap,
                    PointsAchived = requestDto.PointsAchived,
                    PointsMax = requestDto.PointsMax,
                    IsPointsCensored = requestDto.IsPointsCensored ?? false,
                    CreatedAt = timeNow,
                    UpdatedAt = timeNow,
                    Version = 1
                };
                await _db.RankingDatas.AddAsync(rankingData);
                await _db.SaveChangesAsync();
            }

            return new RankingDataDto
            (
                rankingData.Id,
                rankingData.RankingId,
                rankingData.TeamName,
                rankingData.HasQualifiedToNextEtap,
                rankingData.PointsAchived,
                rankingData.PointsMax,
                rankingData.CreatedAt,
                rankingData.UpdatedAt,
                rankingData.Version,
                rankingData.SchoolName,
                rankingData.SchoolCity,
                rankingData.IsPointsCensored,
                null
            );
        }

        public async Task DeleteRankingDataAsync(ClaimsPrincipal claimsPrincipal, Guid ranking_id, Guid ranking_data_id)
        {
            bool isAuthenticated = ClaimsHelper.IsAuthenticated(claimsPrincipal);
            bool isOrganizationAdmin = ClaimsHelper.IsRoleOrganizationAdmin(claimsPrincipal);

            if (!isAuthenticated)
            {
                throw new KoalaException(KoalaErrorCodes.Unauthenticated, "User not logged in");
            }

            if (!isOrganizationAdmin)
            {
                throw new KoalaException(KoalaErrorCodes.Forbidden, "User does not have permission to perform this operation on resource");
            }

            var ranking = await _db.Rankings.FirstOrDefaultAsync(r => r.RankingId == ranking_id);
            if (ranking == null)
            {
                throw new KoalaException(KoalaErrorCodes.RankingNotFound, "Ranking not found");
            }

            DateTime timeNow = DateTime.UtcNow;
            var rankingData = await _db.RankingDatas.FirstOrDefaultAsync(rd => rd.RankingId == ranking_id && rd.Id == ranking_data_id);

            if(rankingData == null)
            {
                throw new KoalaException(KoalaErrorCodes.RankingDataNotFound, "Could not found this ranking data");
            }

            _db.RankingDatas.Remove(rankingData);
            await _db.SaveChangesAsync();
        }
        public async Task MakeTotalRankingPublicAsync(ClaimsPrincipal claimsPrincipal, Guid edition_id)
        {
            bool isAuthenticated = ClaimsHelper.IsAuthenticated(claimsPrincipal);
            bool isOrganizationAdmin = ClaimsHelper.IsRoleOrganizationAdmin(claimsPrincipal);

            if (!isAuthenticated)
            {
                throw new KoalaException(KoalaErrorCodes.Unauthenticated, "User not logged in");
            }

            if (!isOrganizationAdmin)
            {
                throw new KoalaException(KoalaErrorCodes.Forbidden, "User does not have permission to perform this operation on resource");
            }

            var edition = await _db.Editions.FirstOrDefaultAsync(e => e.Id == edition_id);
            if (edition == null)
            {
                throw new KoalaException(KoalaErrorCodes.EditionNotFound, "Edition not found");
            }

            edition.AreRankingsPublic = true;
            await _db.SaveChangesAsync();
        }

        public async Task MakeTotalRankingNotPublicAsync(ClaimsPrincipal claimsPrincipal, Guid edition_id)
        {
            bool isAuthenticated = ClaimsHelper.IsAuthenticated(claimsPrincipal);
            bool isOrganizationAdmin = ClaimsHelper.IsRoleOrganizationAdmin(claimsPrincipal);

            if (!isAuthenticated)
            {
                throw new KoalaException(KoalaErrorCodes.Unauthenticated, "User not logged in");
            }

            if (!isOrganizationAdmin)
            {
                throw new KoalaException(KoalaErrorCodes.Forbidden, "User does not have permission to perform this operation on resource");
            }

            var edition = await _db.Editions.FirstOrDefaultAsync(e => e.Id == edition_id);
            if (edition == null)
            {
                throw new KoalaException(KoalaErrorCodes.EditionNotFound, "Edition not found");
            }

            edition.AreRankingsPublic = false;
            await _db.SaveChangesAsync();
        }

        public async Task MakeSeriesRankingPublicAsync(ClaimsPrincipal claimsPrincipal, Guid etap1series_id)
        {
            bool isAuthenticated = ClaimsHelper.IsAuthenticated(claimsPrincipal);
            bool isOrganizationAdmin = ClaimsHelper.IsRoleOrganizationAdmin(claimsPrincipal);

            if (!isAuthenticated)
            {
                throw new KoalaException(KoalaErrorCodes.Unauthenticated, "User not logged in");
            }

            if (!isOrganizationAdmin)
            {
                throw new KoalaException(KoalaErrorCodes.Forbidden, "User does not have permission to perform this operation on resource");
            }

            var series = await _db.Etap1Series.FirstOrDefaultAsync(e1s => e1s.Id == etap1series_id);
            if (series == null)
            {
                throw new KoalaException(KoalaErrorCodes.Etap1SeriesNotFound, "Etap1Series not found");
            }

            series.AreRankingsPublic = true;
            await _db.SaveChangesAsync();
        }

        public async Task MakeSeriesRankingNotPublicAsync(ClaimsPrincipal claimsPrincipal, Guid etap1series_id)
        {
            bool isAuthenticated = ClaimsHelper.IsAuthenticated(claimsPrincipal);
            bool isOrganizationAdmin = ClaimsHelper.IsRoleOrganizationAdmin(claimsPrincipal);

            if (!isAuthenticated)
            {
                throw new KoalaException(KoalaErrorCodes.Unauthenticated, "User not logged in");
            }

            if (!isOrganizationAdmin)
            {
                throw new KoalaException(KoalaErrorCodes.Forbidden, "User does not have permission to perform this operation on resource");
            }

            var series = await _db.Etap1Series.FirstOrDefaultAsync(e1s => e1s.Id == etap1series_id);
            if (series == null)
            {
                throw new KoalaException(KoalaErrorCodes.Etap1SeriesNotFound, "Etap1Series not found");
            }

            series.AreRankingsPublic = false;
            await _db.SaveChangesAsync();
        }

        public async Task<List<RankingDto>> GetEditionRankingsAsync(ClaimsPrincipal claimsPrincipal, Guid editionId)
        {
            var edition = await _db.Editions
                .Include(e => e.Tier1RankingTotal)
                .Include(e => e.Tier2RankingTotal)
                .Include(e => e.Etap1Series)
                .ThenInclude(e1s => e1s.Tier1Ranking)
                .Include(e => e.Etap1Series)
                .ThenInclude(e1s => e1s.Tier2Ranking)
                .FirstOrDefaultAsync(e => e.Id == editionId);

            if(edition == null)
            {
                throw new KoalaException(KoalaErrorCodes.EditionNotFound, "Edition was not found");
            }

            List<RankingDto> rankingDtos = new List<RankingDto>();

            bool isOrganizationAdmin = ClaimsHelper.IsRoleOrganizationAdmin(claimsPrincipal);
            if(isOrganizationAdmin || edition.AreRankingsPublic == true)
            {
                var tier1Total = new RankingDto
                (
                    edition.Tier1RankingTotal.RankingId,
                    edition.Id,
                    null,
                    edition.AreRankingsPublic,
                    edition.Tier1RankingTotal.Name,
                    CompetitionTiers.TIER_1,
                    edition.Tier1RankingTotal.CreatedAt,
                    edition.Tier1RankingTotal.UpdatedAt,
                    edition.Tier1RankingTotal.Version
                );
                var tier2Total = new RankingDto
                (
                    edition.Tier2RankingTotal.RankingId,
                    edition.Id,
                    null,
                    edition.AreRankingsPublic,
                    edition.Tier2RankingTotal.Name,
                    CompetitionTiers.TIER_2,
                    edition.Tier2RankingTotal.CreatedAt,
                    edition.Tier2RankingTotal.UpdatedAt,
                    edition.Tier2RankingTotal.Version
                );
                rankingDtos.AddRange([tier1Total, tier2Total]);
            }

            foreach(var series in edition.Etap1Series)
            {
                if(isOrganizationAdmin || series.AreRankingsPublic == true)
                {
                    var tier1 = new RankingDto
                    (
                        series.Tier1Ranking.RankingId,
                        null,
                        series.Id,
                        series.AreRankingsPublic,
                        series.Tier1Ranking.Name,
                        CompetitionTiers.TIER_1,
                        series.Tier1Ranking.CreatedAt,
                        series.Tier1Ranking.UpdatedAt,
                        series.Tier1Ranking.Version
                    );
                    var tier2 = new RankingDto
                    (
                        series.Tier2Ranking.RankingId,
                        null,
                        series.Id,
                        series.AreRankingsPublic,
                        series.Tier2Ranking.Name,
                        CompetitionTiers.TIER_2,
                        series.Tier2Ranking.CreatedAt,
                        series.Tier2Ranking.UpdatedAt,
                        series.Tier2Ranking.Version
                    );
                    rankingDtos.AddRange([tier1, tier2]);
                }
            }

            return rankingDtos;
        }

        public async Task<(List<RankingDataDto>, ApiPagination)> GetEtap1SeriesRankingDataAsync(ClaimsPrincipal? claimsPrincipal, Guid rankingId, Guid etap1series_id, RankingDataQueryDto queryDto)
        {
            var query = _db.Etap1Series.AsNoTracking().AsQueryable();

            bool isOrganizationAdmin = ClaimsHelper.IsRoleOrganizationAdmin(claimsPrincipal);

            if(!isOrganizationAdmin)
            {
                query = query.Where(s => s.AreRankingsPublic);
            }

            var series = await query.FirstOrDefaultAsync(s => s.Id == etap1series_id &&
                (s.Tier1RankingId == rankingId || s.Tier2RankingId == rankingId));
            if (series == null)
            {
                throw new KoalaException(KoalaErrorCodes.RankingNotFound, "Ranking not found");
            }

            return await ReadRankingPageAsync(claimsPrincipal, rankingId, series.EditionId, isOrganizationAdmin, queryDto);
        }

        public async Task<(List<RankingDataDto>, ApiPagination)> GetEditionRankingDataAsync(ClaimsPrincipal? claimsPrincipal, Guid rankingId, Guid edition_id, RankingDataQueryDto queryDto)
        {
            var query = _db.Editions.AsNoTracking().AsQueryable();

            bool isOrganizationAdmin = ClaimsHelper.IsRoleOrganizationAdmin(claimsPrincipal);

            if(!isOrganizationAdmin)
            {
                query = query.Where(e => e.AreRankingsPublic);
            }

            var edition = await query.FirstOrDefaultAsync(e => e.Id == edition_id &&
                (e.Tier1RankingTotalId == rankingId || e.Tier2RankingTotalId == rankingId));
            if (edition == null)
            {
                throw new KoalaException(KoalaErrorCodes.RankingNotFound, "Ranking not found");
            }

            return await ReadRankingPageAsync(claimsPrincipal, rankingId, edition.Id, isOrganizationAdmin, queryDto);
        }

        private async Task<(List<RankingDataDto>, ApiPagination)> ReadRankingPageAsync(ClaimsPrincipal? caller,
            Guid rankingId, Guid editionId, bool isAdmin, RankingDataQueryDto request)
        {
            bool signedIn = ClaimsHelper.IsAuthenticated(caller);
            var rows = _db.RankingDatas.AsNoTracking().Where(row => row.RankingId == rankingId);
            if (!signedIn)
                rows = rows.Where(row => row.PointsAchived > 0);

            Guid? captainTeamId = null;
            var userId = ClaimsHelper.GetUserGuid(caller);
            if (userId != Guid.Empty && ClaimsHelper.IsRoleCaptain(caller))
            {
                var team = await _accountModule.Internal_GetTeamForCaptainAsync(userId);
                if (team?.EditionId == editionId)
                    captainTeamId = team.TeamId;
            }

            if (request.OwnTeamOnly)
                rows = rows.Where(row => captainTeamId != null && row.SourceTeamId == captainTeamId);

            var sortBy = isAdmin ? request.SortBy : RankingDataSortBy.Points;
            if (isAdmin && !string.IsNullOrWhiteSpace(request.SchoolName))
            {
                var schoolName = request.SchoolName.Trim().ToLowerInvariant();
                rows = rows.Where(row => row.SchoolName != null && row.SchoolName.ToLower().Contains(schoolName));
            }
            if (isAdmin && !string.IsNullOrWhiteSpace(request.SchoolCity))
            {
                var schoolCity = request.SchoolCity.Trim().ToLowerInvariant();
                rows = rows.Where(row => row.SchoolCity != null && row.SchoolCity.ToLower().Contains(schoolCity));
            }

            var orderedRows = sortBy switch
            {
                RankingDataSortBy.SchoolName when request.SortDescending =>
                    rows.OrderBy(row => row.SchoolName == null).ThenByDescending(row => row.SchoolName),
                RankingDataSortBy.SchoolName =>
                    rows.OrderBy(row => row.SchoolName == null).ThenBy(row => row.SchoolName),
                RankingDataSortBy.SchoolCity when request.SortDescending =>
                    rows.OrderBy(row => row.SchoolCity == null).ThenByDescending(row => row.SchoolCity),
                RankingDataSortBy.SchoolCity =>
                    rows.OrderBy(row => row.SchoolCity == null).ThenBy(row => row.SchoolCity),
                _ => rows.OrderByDescending(row => row.PointsAchived)
            };

            var totalCount = await rows.CountAsync();
            var page = await orderedRows.ThenBy(row => row.TeamName).ThenBy(row => row.Id)
                .Skip(request.PageSize * request.PageNumber).Take(request.PageSize)
                .Select(row => new RankingDataDto(
                    row.Id, row.RankingId, row.TeamName, row.HasQualifiedToNextEtap,
                    isAdmin || !row.IsPointsCensored ? row.PointsAchived : (int?)null,
                    row.PointsMax, row.CreatedAt, row.UpdatedAt, row.Version, row.SchoolName, row.SchoolCity,
                    row.IsPointsCensored, row.SourceTeamId == captainTeamId ? captainTeamId : null))
                .ToListAsync();

            return (page, new ApiPagination(request.PageNumber, request.PageSize, totalCount));
        }

    }
}
