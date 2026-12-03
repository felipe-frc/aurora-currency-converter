using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Aurora.Infrastructure.Persistence.Migrations;

[DbContext(typeof(AuroraDbContext))]
[Migration("20261203120000_CorrectIronOreSpotUnit")]
public sealed class CorrectIronOreSpotUnit : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql(
        """
        UPDATE commodity_observations
        SET unit = 'USD/dmt'
        WHERE commodity_code = 'WB_IRON_ORE'
          AND provider = 'World Bank Pink Sheet'
          AND reference_date >= DATE '2008-12-01'
          AND unit = 'USD/dmtu'
          AND currency = 'USD'
          AND price_type = 'MonthlyAverage';
        """);

    // Corrected metadata must not be reverted to a known incorrect unit.
    protected override void Down(MigrationBuilder migrationBuilder) { }

}
