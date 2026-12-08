using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Fixora.Manager.Infrastructure.Persistence.Migrations.Workshop
{
    /// <inheritdoc />
    public partial class InvitationEmployeeCode : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "EmployeeCode",
                schema: "workshop",
                table: "Invitations",
                type: "nvarchar(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "EmployeeCode",
                schema: "workshop",
                table: "Invitations");
        }
    }
}
