using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace Aurora.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class InitialCreate : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "currencies",
                columns: table => new
                {
                    code = table.Column<string>(type: "character(3)", fixedLength: true, maxLength: 3, nullable: false),
                    numeric_code = table.Column<string>(type: "character(3)", fixedLength: true, maxLength: 3, nullable: false),
                    minor_units = table.Column<short>(type: "smallint", nullable: false),
                    name_pt_br = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    name_en_us = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    is_featured = table.Column<bool>(type: "boolean", nullable: false),
                    is_active = table.Column<bool>(type: "boolean", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_currencies", x => x.code);
                    table.CheckConstraint("ck_currencies_minor_units", "minor_units >= 0 AND minor_units <= 4");
                });

            migrationBuilder.CreateTable(
                name: "economic_indicators",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    indicator_code = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false),
                    source_series_code = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    country_code = table.Column<string>(type: "character(2)", fixedLength: true, maxLength: 2, nullable: false),
                    name_pt_br = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    name_en_us = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    unit = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    frequency = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    time_zone_id = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    value = table.Column<decimal>(type: "numeric(24,8)", precision: 24, scale: 8, nullable: false),
                    reference_date = table.Column<DateOnly>(type: "date", nullable: false),
                    ingested_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    provider = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    attribution = table.Column<string>(type: "character varying(250)", maxLength: 250, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_economic_indicators", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "ingestion_runs",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    job_key = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    provider_slug = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false),
                    started_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    completed_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    status = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    records_upserted = table.Column<int>(type: "integer", nullable: false),
                    error_code = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ingestion_runs", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "providers",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    slug = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false),
                    display_name = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    license_type = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    attribution_text = table.Column<string>(type: "character varying(250)", maxLength: 250, nullable: false),
                    allows_public_display = table.Column<bool>(type: "boolean", nullable: false),
                    allows_redistribution = table.Column<bool>(type: "boolean", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_providers", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "assets",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    canonical_id = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    asset_class = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    market_code = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    symbol = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    trading_currency_code = table.Column<string>(type: "character(3)", fixedLength: true, maxLength: 3, nullable: true),
                    is_active = table.Column<bool>(type: "boolean", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_assets", x => x.id);
                    table.ForeignKey(
                        name: "FK_assets_currencies_trading_currency_code",
                        column: x => x.trading_currency_code,
                        principalTable: "currencies",
                        principalColumn: "code",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "exchange_rates",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    base_currency = table.Column<string>(type: "character(3)", fixedLength: true, maxLength: 3, nullable: false),
                    quote_currency = table.Column<string>(type: "character(3)", fixedLength: true, maxLength: 3, nullable: false),
                    rate = table.Column<decimal>(type: "numeric(28,10)", precision: 28, scale: 10, nullable: false),
                    reference_timestamp = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    ingested_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    granularity = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    provider = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_exchange_rates", x => x.id);
                    table.CheckConstraint("ck_exchange_rates_positive", "rate > 0");
                    table.ForeignKey(
                        name: "FK_exchange_rates_currencies_base_currency",
                        column: x => x.base_currency,
                        principalTable: "currencies",
                        principalColumn: "code",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_exchange_rates_currencies_quote_currency",
                        column: x => x.quote_currency,
                        principalTable: "currencies",
                        principalColumn: "code",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.InsertData(
                table: "currencies",
                columns: new[] { "code", "is_active", "is_featured", "minor_units", "name_en_us", "name_pt_br", "numeric_code" },
                values: new object[,]
                {
                    { "ARS", true, true, (short)2, "Argentine Peso", "Peso Argentino", "032" },
                    { "AUD", true, true, (short)2, "Australian Dollar", "Dólar Australiano", "036" },
                    { "BHD", true, false, (short)3, "Bahraini Dinar", "Dinar Bareinita", "048" },
                    { "BRL", true, true, (short)2, "Brazilian Real", "Real Brasileiro", "986" },
                    { "CAD", true, true, (short)2, "Canadian Dollar", "Dólar Canadense", "124" },
                    { "CHF", true, true, (short)2, "Swiss Franc", "Franco Suíço", "756" },
                    { "CNY", true, true, (short)2, "Chinese Yuan", "Yuan Chinês", "156" },
                    { "DKK", true, false, (short)2, "Danish Krone", "Coroa Dinamarquesa", "208" },
                    { "EUR", true, true, (short)2, "Euro", "Euro", "978" },
                    { "GBP", true, true, (short)2, "British Pound", "Libra Esterlina", "826" },
                    { "HKD", true, false, (short)2, "Hong Kong Dollar", "Dólar de Hong Kong", "344" },
                    { "INR", true, false, (short)2, "Indian Rupee", "Rupia Indiana", "356" },
                    { "JPY", true, true, (short)0, "Japanese Yen", "Iene Japonês", "392" },
                    { "KRW", true, false, (short)0, "South Korean Won", "Won Sul-Coreano", "410" },
                    { "KWD", true, false, (short)3, "Kuwaiti Dinar", "Dinar Kuwaitiano", "414" },
                    { "MXN", true, false, (short)2, "Mexican Peso", "Peso Mexicano", "484" },
                    { "NOK", true, false, (short)2, "Norwegian Krone", "Coroa Norueguesa", "578" },
                    { "NZD", true, false, (short)2, "New Zealand Dollar", "Dólar Neozelandês", "554" },
                    { "PLN", true, false, (short)2, "Polish Zloty", "Zloty Polonês", "985" },
                    { "SEK", true, false, (short)2, "Swedish Krona", "Coroa Sueca", "752" },
                    { "SGD", true, false, (short)2, "Singapore Dollar", "Dólar de Singapura", "702" },
                    { "TRY", true, false, (short)2, "Turkish Lira", "Lira Turca", "949" },
                    { "USD", true, true, (short)2, "US Dollar", "Dólar Americano", "840" },
                    { "ZAR", true, false, (short)2, "South African Rand", "Rand Sul-Africano", "710" }
                });

            migrationBuilder.InsertData(
                table: "providers",
                columns: new[] { "id", "allows_public_display", "allows_redistribution", "attribution_text", "display_name", "license_type", "slug" },
                values: new object[,]
                {
                    { new Guid("11111111-1111-1111-1111-111111111101"), true, true, "Reference rates via Frankfurter / European Central Bank", "ECB/Frankfurter", "MIT / ECB Reference Rates", "frankfurter-ecb" },
                    { new Guid("11111111-1111-1111-1111-111111111102"), true, true, "Fonte: Banco Central do Brasil — PTAX (Dados Abertos)", "BCB/PTAX", "ODbL 1.0", "bcb-ptax" },
                    { new Guid("11111111-1111-1111-1111-111111111103"), true, true, "Fonte: Banco Central do Brasil — SGS (Dados Abertos)", "BCB/SGS", "ODbL 1.0", "bcb-sgs" }
                });

            migrationBuilder.CreateIndex(
                name: "IX_assets_canonical_id",
                table: "assets",
                column: "canonical_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_assets_trading_currency_code",
                table: "assets",
                column: "trading_currency_code");

            migrationBuilder.CreateIndex(
                name: "IX_currencies_numeric_code",
                table: "currencies",
                column: "numeric_code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_economic_indicators_code_date_desc",
                table: "economic_indicators",
                columns: new[] { "indicator_code", "reference_date" },
                descending: new[] { false, true });

            migrationBuilder.CreateIndex(
                name: "ux_economic_indicators_natural",
                table: "economic_indicators",
                columns: new[] { "indicator_code", "reference_date", "provider" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_exchange_rates_pair_ref_desc",
                table: "exchange_rates",
                columns: new[] { "base_currency", "quote_currency", "reference_timestamp" },
                descending: new[] { false, false, true });

            migrationBuilder.CreateIndex(
                name: "IX_exchange_rates_quote_currency",
                table: "exchange_rates",
                column: "quote_currency");

            migrationBuilder.CreateIndex(
                name: "ux_exchange_rates_natural",
                table: "exchange_rates",
                columns: new[] { "base_currency", "quote_currency", "reference_timestamp", "provider" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ingestion_runs_job_key_started_at_utc",
                table: "ingestion_runs",
                columns: new[] { "job_key", "started_at_utc" },
                descending: new[] { false, true });

            migrationBuilder.CreateIndex(
                name: "IX_providers_slug",
                table: "providers",
                column: "slug",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "assets");

            migrationBuilder.DropTable(
                name: "economic_indicators");

            migrationBuilder.DropTable(
                name: "exchange_rates");

            migrationBuilder.DropTable(
                name: "ingestion_runs");

            migrationBuilder.DropTable(
                name: "providers");

            migrationBuilder.DropTable(
                name: "currencies");
        }
    }
}
