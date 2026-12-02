using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Aurora.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class NormalizeFinancialUnitsAndScales : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // 1. Idempotently normalize BCB IC-Br reference index rows to INDEX / pts (never BRL currency)
            migrationBuilder.Sql(
                """
                UPDATE commodity_observations
                SET currency = 'INDEX',
                    unit = 'pts (Base Dez/2005=100, cesta em BRL)'
                WHERE commodity_code IN ('ICBR_TOTAL', 'ICBR_AGRO', 'ICBR_METAL', 'ICBR_ENERGY')
                  AND (currency <> 'INDEX' OR unit <> 'pts (Base Dez/2005=100, cesta em BRL)');
                """);

            // 2. Idempotently normalize BEA NIPA US Nominal & Real GDP rows stored in raw millions (UNIT_MULT=6) into USD billions
            migrationBuilder.Sql(
                """
                UPDATE economic_indicators
                SET value = ROUND(value / 1000.0, 6),
                    unit = 'USD bilhões'
                WHERE indicator_code IN ('US_BEA_GDP_NOMINAL', 'US_BEA_GDP_REAL')
                  AND value > 1000000;
                """);

            // 3. Enforce CoinGecko Demo non-persistence licensing compliance: keep CoinGecko strictly ephemeral in Redis cache
            migrationBuilder.Sql(
                """
                DELETE FROM market_asset_snapshots
                WHERE provider = 'CoinGecko';
                """);

            // 4. Remove non-macroeconomic IBGE statistical survey entries previously bucketed as generic Macroeconomic
            migrationBuilder.Sql(
                """
                DELETE FROM economic_calendar_events
                WHERE source_name = 'IBGE Serviço de Dados'
                  AND category = 'Macroeconomic';
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Data normalization migration is intentionally non-destructive on rollback.
        }
    }
}
