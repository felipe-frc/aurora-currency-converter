using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace Aurora.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddFinancialIntelligenceModules : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "commodity_observations",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    commodity_code = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false),
                    canonical_id = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    name_pt_br = table.Column<string>(type: "character varying(160)", maxLength: 160, nullable: false),
                    name_en_us = table.Column<string>(type: "character varying(160)", maxLength: 160, nullable: false),
                    category = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    unit = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    currency = table.Column<string>(type: "character varying(8)", maxLength: 8, nullable: false),
                    price_type = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    frequency = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    value = table.Column<decimal>(type: "numeric(24,8)", precision: 24, scale: 8, nullable: false),
                    reference_date = table.Column<DateOnly>(type: "date", nullable: false),
                    ingested_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    provider = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    attribution = table.Column<string>(type: "character varying(250)", maxLength: 250, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_commodity_observations", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "economic_calendar_events",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    external_event_id = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    title = table.Column<string>(type: "character varying(280)", maxLength: 280, nullable: false),
                    country_code = table.Column<string>(type: "character varying(4)", maxLength: 4, nullable: false),
                    category = table.Column<string>(type: "character varying(48)", maxLength: 48, nullable: false),
                    scheduled_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    time_zone_id = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    actual_value = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: true),
                    previous_value = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: true),
                    forecast_value = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: true),
                    unit = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: true),
                    source_name = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    source_url = table.Column<string>(type: "character varying(280)", maxLength: 280, nullable: true),
                    ingested_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_economic_calendar_events", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "market_asset_snapshots",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    canonical_id = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    asset_class = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    market = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    symbol = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    name = table.Column<string>(type: "character varying(160)", maxLength: 160, nullable: false),
                    category = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    trading_currency = table.Column<string>(type: "character varying(8)", maxLength: 8, nullable: false),
                    price = table.Column<decimal>(type: "numeric(28,10)", precision: 28, scale: 10, nullable: false),
                    change = table.Column<decimal>(type: "numeric(28,10)", precision: 28, scale: 10, nullable: true),
                    change_percent = table.Column<decimal>(type: "numeric(16,6)", precision: 16, scale: 6, nullable: true),
                    volume = table.Column<decimal>(type: "numeric(28,4)", precision: 28, scale: 4, nullable: true),
                    market_cap = table.Column<decimal>(type: "numeric(28,4)", precision: 28, scale: 4, nullable: true),
                    open = table.Column<decimal>(type: "numeric(28,10)", precision: 28, scale: 10, nullable: true),
                    high = table.Column<decimal>(type: "numeric(28,10)", precision: 28, scale: 10, nullable: true),
                    low = table.Column<decimal>(type: "numeric(28,10)", precision: 28, scale: 10, nullable: true),
                    close = table.Column<decimal>(type: "numeric(28,10)", precision: 28, scale: 10, nullable: true),
                    quote_timestamp = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    ingested_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    granularity = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    validity_state = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    provider = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    attribution = table.Column<string>(type: "character varying(250)", maxLength: 250, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_market_asset_snapshots", x => x.id);
                });

            migrationBuilder.InsertData(
                table: "providers",
                columns: new[] { "id", "allows_public_display", "allows_redistribution", "attribution_text", "display_name", "license_type", "slug" },
                values: new object[,]
                {
                    { new Guid("11111111-1111-1111-1111-111111111104"), true, true, "Source: World Bank Open Data (CC BY 4.0)", "World Bank Open Data", "CC BY 4.0", "world-bank" },
                    { new Guid("11111111-1111-1111-1111-111111111105"), true, true, "Fonte: Banco Central do Brasil — Índice de Commodities Brasil (IC-Br)", "BCB/SGS IC-Br", "ODbL 1.0", "bcb-icbr" },
                    { new Guid("11111111-1111-1111-1111-111111111106"), true, true, "Fonte: IBGE — Serviço de Dados (Calendário Oficial)", "IBGE Serviço de Dados", "Dados Abertos Governo Federal", "ibge-calendar" }
                });

            migrationBuilder.CreateIndex(
                name: "ix_commodity_observations_code_date_desc",
                table: "commodity_observations",
                columns: new[] { "commodity_code", "reference_date" },
                descending: new[] { false, true });

            migrationBuilder.CreateIndex(
                name: "ux_commodity_observations_natural",
                table: "commodity_observations",
                columns: new[] { "commodity_code", "reference_date", "provider" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_economic_calendar_scheduled_country",
                table: "economic_calendar_events",
                columns: new[] { "scheduled_at_utc", "country_code" });

            migrationBuilder.CreateIndex(
                name: "ux_economic_calendar_external_id",
                table: "economic_calendar_events",
                column: "external_event_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_market_snapshots_category_ts",
                table: "market_asset_snapshots",
                columns: new[] { "category", "quote_timestamp" },
                descending: new[] { false, true });

            migrationBuilder.CreateIndex(
                name: "ux_market_snapshots_canonical_provider",
                table: "market_asset_snapshots",
                columns: new[] { "canonical_id", "provider" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "commodity_observations");

            migrationBuilder.DropTable(
                name: "economic_calendar_events");

            migrationBuilder.DropTable(
                name: "market_asset_snapshots");

            migrationBuilder.DeleteData(
                table: "providers",
                keyColumn: "id",
                keyValue: new Guid("11111111-1111-1111-1111-111111111104"));

            migrationBuilder.DeleteData(
                table: "providers",
                keyColumn: "id",
                keyValue: new Guid("11111111-1111-1111-1111-111111111105"));

            migrationBuilder.DeleteData(
                table: "providers",
                keyColumn: "id",
                keyValue: new Guid("11111111-1111-1111-1111-111111111106"));
        }
    }
}
