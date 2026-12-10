using System.Security.Claims;
using koala.src.Modules.Cms.Data;
using koala.src.Modules.Cms.Dtos;
using koala.src.Modules.Cms.Entities;
using koala.src.Shared;
using koala.src.Shared.Account;
using Microsoft.AspNetCore.Mvc.RazorPages;
using Microsoft.EntityFrameworkCore;

namespace koala.src.Modules.Cms.Services
{
    public class KoalicjantService
    {
        private readonly CmsDbContext _db;
        private readonly IAccountModule _accountModule;
        public KoalicjantService(CmsDbContext db, IAccountModule accountModule)
        {
            _db = db;
            _accountModule = accountModule;
        }

        public async Task<KoalicjantDto> AddKoalicjantAsync(ClaimsPrincipal? claimsPrincipal, UpsertKoalicjantRequestDto requestDto)
        {
            bool isAuthenticated = ClaimsHelper.IsAuthenticated(claimsPrincipal);
            if (!isAuthenticated)
            {
                throw new KoalaException(KoalaErrorCodes.Unauthenticated, "User is not logged in.");
            }
            bool isOrganizationAdmin = ClaimsHelper.IsRoleOrganizationAdmin(claimsPrincipal);
            bool isOrganizationEditor = ClaimsHelper.IsRoleOrganizationEditor(claimsPrincipal);

            if (!isOrganizationAdmin && !isOrganizationEditor)
            {
                throw new KoalaException(KoalaErrorCodes.Forbidden, "User does not have permission.");
            }

            DateTime timeNow = DateTime.UtcNow;

            var koalicjant = new Koalicjant
            {
                Id = Guid.CreateVersion7(),
                NameFirst = requestDto.NameFirst,
                NameLast = requestDto.NameLast,
                CreatedAt = timeNow,
                UpdatedAt = timeNow,
                IsVisible = requestDto.IsVisible,
                ContentJson = requestDto.ContentJson,
                Version = 1
            };

            await _db.Koalicjants.AddAsync(koalicjant);
            await _db.SaveChangesAsync();

            return new KoalicjantDto
            (
                koalicjant.Id,
                koalicjant.NameFirst,
                koalicjant.NameLast,
                koalicjant.ContentJson,
                koalicjant.IsVisible,
                koalicjant.CreatedAt,
                koalicjant.UpdatedAt
            );
        }
        public async Task<KoalicjantDto> UpdateKoalicjantAsync(ClaimsPrincipal? claimsPrincipal, Guid id, UpsertKoalicjantRequestDto requestDto)
        {
            bool isAuthenticated = ClaimsHelper.IsAuthenticated(claimsPrincipal);
            if (!isAuthenticated)
            {
                throw new KoalaException(KoalaErrorCodes.Unauthenticated, "User is not logged in.");
            }
            bool isOrganizationAdmin = ClaimsHelper.IsRoleOrganizationAdmin(claimsPrincipal);
            bool isOrganizationEditor = ClaimsHelper.IsRoleOrganizationEditor(claimsPrincipal);

            if (!isOrganizationAdmin && !isOrganizationEditor)
            {
                throw new KoalaException(KoalaErrorCodes.Forbidden, "User does not have permission.");
            }

            var koalicjant = await _db.Koalicjants.FirstOrDefaultAsync(x => x.Id == id);
            if (koalicjant == null)
            {
                throw new KoalaException(KoalaErrorCodes.KoalicjantNotFound, "Specified koalicjant does not exist");
            }

            koalicjant.NameFirst = requestDto.NameFirst;
            koalicjant.NameLast = requestDto.NameLast;
            koalicjant.ContentJson = requestDto.ContentJson;
            koalicjant.IsVisible = requestDto.IsVisible;
            koalicjant.UpdatedAt = DateTime.UtcNow;
            koalicjant.Version++;
            try
            {
                await _db.SaveChangesAsync();
            }
            catch (DbUpdateConcurrencyException)
            {
                throw new KoalaException(KoalaErrorCodes.ResourceVersionConflict, "The resource has been modified. Please refresh your data.");
            }

            return new KoalicjantDto
            (
                koalicjant.Id,
                koalicjant.NameFirst,
                koalicjant.NameLast,
                koalicjant.ContentJson,
                koalicjant.IsVisible,
                koalicjant.CreatedAt,
                koalicjant.UpdatedAt
            );

        }
        public async Task DeleteKoalicjantAsync(ClaimsPrincipal? claimsPrincipal, Guid id)
        {
            if (!ClaimsHelper.IsAuthenticated(claimsPrincipal))
            {
                throw new KoalaException(KoalaErrorCodes.Unauthenticated, "User is not logged in.");
            }
            if (!ClaimsHelper.IsRoleOrganizationAdmin(claimsPrincipal) && !ClaimsHelper.IsRoleOrganizationEditor(claimsPrincipal))
            {
                throw new KoalaException(KoalaErrorCodes.Forbidden, "User does not have permission.");
            }
            var koalicjant = await _db.Koalicjants.FirstOrDefaultAsync(k => k.Id == id);
            if (koalicjant == null)
            {
                throw new KoalaException(KoalaErrorCodes.KoalicjantNotFound, "Specified koalicjant does not exist");
            }
            _db.Koalicjants.Remove(koalicjant);
            await _db.SaveChangesAsync();
        }

        public async Task<(List<KoalicjantDto>, ApiPagination)> GetKoalicjantsAsync(ClaimsPrincipal? claimsPrincipal, PageQueryDto pageQueryDto)
        {
            bool isOrganizationAdmin = ClaimsHelper.IsRoleOrganizationAdmin(claimsPrincipal);
            bool isOrganizationEditor = ClaimsHelper.IsRoleOrganizationEditor(claimsPrincipal);

            var query = _db.Koalicjants.AsNoTracking().AsQueryable();

            if (!isOrganizationAdmin && !isOrganizationEditor)
            {
                query = query.Where(k => k.IsVisible == true);
            }

            var queryResults = await query.ToListAsync();
            var koalicjants = queryResults
                .Select
                (
                    k => new KoalicjantDto
                    (
                        k.Id,
                        k.NameFirst,
                        k.NameLast,
                        k.ContentJson,
                        k.IsVisible,
                        k.CreatedAt,
                        k.UpdatedAt
                    )
                ).Skip(pageQueryDto.PageSize * pageQueryDto.PageNumber).Take(pageQueryDto.PageSize).ToList();

            return (koalicjants, new ApiPagination(pageQueryDto.PageNumber, pageQueryDto.PageSize, queryResults.Count));
        }

        public async Task<KoalicjantDto> GetKoalicjantAsync(ClaimsPrincipal? claimsPrincipal, Guid id)
        {
            bool isOrganizationAdmin = ClaimsHelper.IsRoleOrganizationAdmin(claimsPrincipal);
            bool isOrganizationEditor = ClaimsHelper.IsRoleOrganizationEditor(claimsPrincipal);

            var query = _db.Koalicjants.AsNoTracking().AsQueryable();

            if (!isOrganizationAdmin && !isOrganizationEditor)
            {
                query = query.Where(k => k.IsVisible == true);
            }

            var queryResult = await query.FirstOrDefaultAsync(k => k.Id == id);
            if (queryResult == null)
            {
                throw new KoalaException(KoalaErrorCodes.KoalicjantNotFound, "Koalicjant does not exist");
            }
            var koalicjant = new KoalicjantDto
                (
                    queryResult.Id,
                    queryResult.NameFirst,
                    queryResult.NameLast,
                    queryResult.ContentJson,
                    queryResult.IsVisible,
                    queryResult.CreatedAt,
                    queryResult.UpdatedAt
                );

            return koalicjant;
        }
    }
}
