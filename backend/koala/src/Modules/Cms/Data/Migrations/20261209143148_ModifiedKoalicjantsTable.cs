using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace koala.src.Modules.Cms.Data.Migrations
{
    /// <inheritdoc />
    public partial class ModifiedKoalicjantsTable : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "email",
                schema: "cms",
                table: "koalicjants");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "email",
                schema: "cms",
                table: "koalicjants",
                type: "text",
                nullable: false,
                defaultValue: "");
        }
    }
}
