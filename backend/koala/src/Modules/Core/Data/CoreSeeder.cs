using koala.src.Modules.Core.Entities;
using koala.src.Modules.Account.Data;
using koala.src.Modules.Account.Entities;
using koala.src.Shared;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Hosting;
using System.IO;
using System.Threading;
using System.Threading.Tasks;

namespace koala.src.Modules.Core.Data
{
    public class CoreSeederHostedService : IHostedService
    {
        private readonly IServiceProvider _serviceProvider;
        public CoreSeederHostedService(IServiceProvider serviceProvider)
        {
            _serviceProvider = serviceProvider;
        }
        public async Task StartAsync(CancellationToken cancellationToken)
        {
            using var scope = _serviceProvider.CreateScope();
            var dbContext = scope.ServiceProvider.GetRequiredService<CoreDbContext>();
            await dbContext.Database.ExecuteSqlRawAsync("CREATE SCHEMA IF NOT EXISTS core;");
            await dbContext.Database.MigrateAsync();

            var activeEdition = await dbContext.Editions
                .Where(edition => edition.State == LifecycleStates.STATE_ACTIVE)
                .OrderByDescending(edition => edition.CreatedAt)
                .FirstOrDefaultAsync(cancellationToken);

            if (activeEdition is null) return;

            var configuration = scope.ServiceProvider.GetRequiredService<IConfiguration>();
            var accountDb = scope.ServiceProvider.GetRequiredService<AccountDbContext>();
            var captainEmail = configuration["DefaultCaptain:Email"] ?? "captain@project.local";
            var captainPassword = configuration["DefaultCaptain:Password"] ?? "captain";
            var reviewerEmail = configuration["DefaultReviewer:Email"] ?? "reviewer@project.local";
            var reviewerPassword = configuration["DefaultReviewer:Password"] ?? "reviewer";
            var captain = await accountDb.Users
                .Include(user => user.UserRoles)
                .FirstOrDefaultAsync(user => user.Email == captainEmail, cancellationToken);

            if (captain is null)
            {
                captain = new User
                {
                    Id = Guid.NewGuid(),
                    EditionId = activeEdition.Id,
                    Email = captainEmail,
                    NameFirst = "Dummy",
                    NameLast = "Captain",
                    PasswordHash = PasswordHasher.Hash(captainPassword),
                    Verified = true,
                    AcceptedRodo = true,
                    AcceptedRules = true,
                    DeclaredAtLeast18 = true,
                    CreatedAt = DateTime.UtcNow,
                    UpdatedAt = DateTime.UtcNow,
                    Version = 1
                };
                accountDb.Users.Add(captain);
            }
            else
            {
                captain.EditionId = activeEdition.Id;
            }

            var captainRoleId = Guid.Parse(AccountDbContext.static_id_guid_role_team_player);
            if (!captain.UserRoles.Any(userRole => userRole.RoleId == captainRoleId))
            {
                accountDb.UserRoles.Add(new UserRole
                {
                    UserId = captain.Id,
                    RoleId = captainRoleId
                });
            }

            var reviewer = await accountDb.Users
                .Include(user => user.UserRoles)
                .FirstOrDefaultAsync(user => user.Email == reviewerEmail, cancellationToken);

            if (reviewer is null)
            {
                reviewer = new User
                {
                    Id = Guid.NewGuid(),
                    EditionId = activeEdition.Id,
                    Email = reviewerEmail,
                    NameFirst = "Dummy",
                    NameLast = "Reviewer",
                    PasswordHash = PasswordHasher.Hash(reviewerPassword),
                    Verified = true,
                    AcceptedRodo = true,
                    AcceptedRules = true,
                    DeclaredAtLeast18 = true,
                    CreatedAt = DateTime.UtcNow,
                    UpdatedAt = DateTime.UtcNow,
                    Version = 1
                };
                accountDb.Users.Add(reviewer);
            }
            else
            {
                reviewer.EditionId = activeEdition.Id;
            }

            var reviewerRoleId = Guid.Parse(AccountDbContext.static_id_guid_role_organization_reviewer);
            if (!reviewer.UserRoles.Any(userRole => userRole.RoleId == reviewerRoleId))
            {
                accountDb.UserRoles.Add(new UserRole
                {
                    UserId = reviewer.Id,
                    RoleId = reviewerRoleId
                });
            }

            await accountDb.SaveChangesAsync(cancellationToken);
        }

        public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
    }
}
