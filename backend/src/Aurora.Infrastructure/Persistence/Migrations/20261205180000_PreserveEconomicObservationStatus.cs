using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Aurora.Infrastructure.Persistence.Migrations;

[DbContext(typeof(AuroraDbContext))]
[Migration("20261205180000_PreserveEconomicObservationStatus")]
public sealed class PreserveEconomicObservationStatus : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
        name: "observation_status", table: "economic_indicators", type: "character varying(32)", maxLength: 32, nullable: true);
        migrationBuilder.InsertData(table: "currencies", columns: new[] { "code", "numeric_code", "minor_units", "name_pt_br", "name_en_us", "is_featured", "is_active" }, columnTypes: new[] { "character varying(3)", "character varying(3)", "smallint", "character varying(100)", "character varying(100)", "boolean", "boolean" }, values: new object[,]
        {
            { "CZK", "203", (short)2, "Coroa Tcheca", "Czech Koruna", false, true },
            { "HUF", "348", (short)2, "Forint Húngaro", "Forint", false, true },
            { "ISK", "352", (short)0, "Coroa Islandesa", "Iceland Krona", false, true },
            { "IDR", "360", (short)2, "Rupia Indonésia", "Rupiah", false, true },
            { "ILS", "376", (short)2, "Novo Shekel Israelense", "New Israeli Sheqel", false, true },
            { "MYR", "458", (short)2, "Ringgit Malaio", "Malaysian Ringgit", false, true },
            { "PHP", "608", (short)2, "Peso Filipino", "Philippine Peso", false, true },
            { "RON", "946", (short)2, "Leu Romeno", "Romanian Leu", false, true },
            { "THB", "764", (short)2, "Baht Tailandês", "Baht", false, true },
        });
    }
    // Reference currencies and observation metadata are retained on rollback to preserve history.
    protected override void Down(MigrationBuilder migrationBuilder) { }
}
