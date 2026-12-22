using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace koala.src.Modules.Core.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddSchoolSnapshotToRankingData : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "school_city",
                schema: "core",
                table: "ranking_datas",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "school_name",
                schema: "core",
                table: "ranking_datas",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "source_team_id",
                schema: "core",
                table: "ranking_datas",
                type: "uuid",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "school_city",
                schema: "core",
                table: "ranking_datas");

            migrationBuilder.DropColumn(
                name: "school_name",
                schema: "core",
                table: "ranking_datas");

            migrationBuilder.DropColumn(
                name: "source_team_id",
                schema: "core",
                table: "ranking_datas");
        }
    }
}
