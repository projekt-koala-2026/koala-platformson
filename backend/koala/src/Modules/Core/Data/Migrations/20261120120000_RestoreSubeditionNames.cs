using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace koala.src.Modules.Core.Data.Migrations
{
    /// <summary>
    /// Restores the historical schema names required by the following migrations.
    /// The table and data stay intact; only identifiers and foreign keys are changed.
    /// </summary>
    public partial class RestoreSubeditionNames : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                DO $migration$
                BEGIN
                    IF to_regclass('core."Etap1Series"') IS NOT NULL
                       AND to_regclass('core.subeditions') IS NULL
                       AND to_regclass('core.etap1series') IS NULL
                       AND EXISTS (
                           SELECT 1 FROM information_schema.columns
                           WHERE table_schema = 'core'
                             AND table_name = 'rankings'
                             AND column_name = 'Etap1Series_id'
                       )
                       AND EXISTS (
                           SELECT 1 FROM information_schema.columns
                           WHERE table_schema = 'core'
                             AND table_name = 'tasks'
                             AND column_name = 'Etap1Series_id'
                       ) THEN
                        ALTER TABLE core.rankings DROP CONSTRAINT "FK_rankings_Etap1Series_Etap1Series_id";
                        ALTER TABLE core.tasks DROP CONSTRAINT "FK_tasks_Etap1Series_Etap1Series_id";
                        ALTER TABLE core."Etap1Series" DROP CONSTRAINT "FK_Etap1Series_editions_edition_id";
                        ALTER TABLE core."Etap1Series" DROP CONSTRAINT "PK_Etap1Series";

                        ALTER TABLE core.rankings RENAME COLUMN "Etap1Series_id" TO subedition_id;
                        ALTER TABLE core.tasks RENAME COLUMN "Etap1Series_id" TO subedition_id;
                        ALTER TABLE core."Etap1Series" RENAME TO subeditions;

                        ALTER INDEX core."IX_Etap1Series_edition_id" RENAME TO "IX_subeditions_edition_id";
                        ALTER INDEX core."IX_rankings_Etap1Series_id" RENAME TO "IX_rankings_subedition_id";
                        ALTER INDEX core."IX_tasks_Etap1Series_id" RENAME TO "IX_tasks_subedition_id";

                        ALTER TABLE core.subeditions ADD CONSTRAINT "PK_subeditions" PRIMARY KEY (id);
                        ALTER TABLE core.subeditions
                            ADD CONSTRAINT "FK_subeditions_editions_edition_id"
                            FOREIGN KEY (edition_id) REFERENCES core.editions(id) ON DELETE CASCADE;
                        ALTER TABLE core.rankings
                            ADD CONSTRAINT "FK_rankings_subeditions_subedition_id"
                            FOREIGN KEY (subedition_id) REFERENCES core.subeditions(id) ON DELETE CASCADE;
                        ALTER TABLE core.tasks
                            ADD CONSTRAINT "FK_tasks_subeditions_subedition_id"
                            FOREIGN KEY (subedition_id) REFERENCES core.subeditions(id) ON DELETE CASCADE;
                    ELSIF to_regclass('core.subeditions') IS NOT NULL
                       OR to_regclass('core.etap1series') IS NOT NULL THEN
                        -- The schema is already in a compatible or final state.
                        NULL;
                    ELSE
                        RAISE EXCEPTION 'Unrecognized Core schema for RestoreSubeditionNames';
                    END IF;
                END
                $migration$;
                """);
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                DO $migration$
                BEGIN
                    IF to_regclass('core.subeditions') IS NOT NULL
                       AND to_regclass('core."Etap1Series"') IS NULL
                       AND to_regclass('core.etap1series') IS NULL
                       AND EXISTS (
                           SELECT 1 FROM information_schema.columns
                           WHERE table_schema = 'core'
                             AND table_name = 'rankings'
                             AND column_name = 'subedition_id'
                       )
                       AND EXISTS (
                           SELECT 1 FROM information_schema.columns
                           WHERE table_schema = 'core'
                             AND table_name = 'tasks'
                             AND column_name = 'subedition_id'
                       ) THEN
                        ALTER TABLE core.rankings DROP CONSTRAINT "FK_rankings_subeditions_subedition_id";
                        ALTER TABLE core.tasks DROP CONSTRAINT "FK_tasks_subeditions_subedition_id";
                        ALTER TABLE core.subeditions DROP CONSTRAINT "FK_subeditions_editions_edition_id";
                        ALTER TABLE core.subeditions DROP CONSTRAINT "PK_subeditions";

                        ALTER TABLE core.rankings RENAME COLUMN subedition_id TO "Etap1Series_id";
                        ALTER TABLE core.tasks RENAME COLUMN subedition_id TO "Etap1Series_id";
                        ALTER TABLE core.subeditions RENAME TO "Etap1Series";

                        ALTER INDEX core."IX_subeditions_edition_id" RENAME TO "IX_Etap1Series_edition_id";
                        ALTER INDEX core."IX_rankings_subedition_id" RENAME TO "IX_rankings_Etap1Series_id";
                        ALTER INDEX core."IX_tasks_subedition_id" RENAME TO "IX_tasks_Etap1Series_id";

                        ALTER TABLE core."Etap1Series" ADD CONSTRAINT "PK_Etap1Series" PRIMARY KEY (id);
                        ALTER TABLE core."Etap1Series"
                            ADD CONSTRAINT "FK_Etap1Series_editions_edition_id"
                            FOREIGN KEY (edition_id) REFERENCES core.editions(id) ON DELETE CASCADE;
                        ALTER TABLE core.rankings
                            ADD CONSTRAINT "FK_rankings_Etap1Series_Etap1Series_id"
                            FOREIGN KEY ("Etap1Series_id") REFERENCES core."Etap1Series"(id) ON DELETE CASCADE;
                        ALTER TABLE core.tasks
                            ADD CONSTRAINT "FK_tasks_Etap1Series_Etap1Series_id"
                            FOREIGN KEY ("Etap1Series_id") REFERENCES core."Etap1Series"(id) ON DELETE CASCADE;
                    ELSIF to_regclass('core."Etap1Series"') IS NOT NULL
                       OR to_regclass('core.etap1series') IS NOT NULL THEN
                        -- Do not rename a pre-existing duplicate table on legacy databases.
                        NULL;
                    ELSE
                        RAISE EXCEPTION 'Unrecognized Core schema for reverting RestoreSubeditionNames';
                    END IF;
                END
                $migration$;
                """);
        }
    }
}
