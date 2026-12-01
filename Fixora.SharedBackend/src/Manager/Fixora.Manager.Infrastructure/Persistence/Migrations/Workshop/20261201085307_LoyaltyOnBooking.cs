using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Fixora.Manager.Infrastructure.Persistence.Migrations.Workshop
{
    /// <inheritdoc />
    public partial class LoyaltyOnBooking : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "UseLoyaltyPoints",
                schema: "workshop",
                table: "Appointments",
                type: "bit",
                nullable: false,
                defaultValue: false);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "UseLoyaltyPoints",
                schema: "workshop",
                table: "Appointments");
        }
    }
}
