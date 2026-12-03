using System.IO.Compression;
using System.Net;
using System.Text;
using System.Text.Json;
using Aurora.Application.Abstractions;
using Aurora.Domain.Assets;
using Aurora.Domain.FinancialCalculators;
using Aurora.Domain.MarketData;
using Aurora.Domain.ValueObjects;
using Aurora.Infrastructure.Configuration;
using Aurora.Infrastructure.Observability;
using Aurora.Infrastructure.Providers;
using Microsoft.Extensions.Options;
using Xunit;

namespace Aurora.UnitTests;

public sealed class FinancialIntegrityRegressionTests
{
    [Theory]
    [InlineData(33056203, 6, 9, 33056.203)]
    [InlineData(24665201, 6, 9, 24665.201)]
    [InlineData(33056.203, 9, 9, 33056.203)]
    [InlineData(33056203000, 3, 9, 33056.203)]
    [InlineData(4.3, 0, null, 4.3)]
    [InlineData(131.698, 0, null, 131.698)]
    public void BeaNormalization_ConvertsOfficialUnitMultWithoutScaleErrors(
        decimal rawValue,
        int sourceMult,
        int? targetMult,
        decimal expected)
    {
        var normalized = BeaEconomicIndicatorProvider.NormalizeBeaValue(rawValue, sourceMult, targetMult);
        Assert.Equal(expected, normalized);
    }

    [Fact]
    public async Task BeaProvider_NormalizesUnitMult6ToBillionsAndDetectsSemanticErrors()
    {
        const string gdpJson = """
        {
          "BEAAPI": {
            "Results": {
              "Data": [
                {
                  "TableName": "T10105",
                  "LineNumber": "1",
                  "TimePeriod": "2026Q3",
                  "UNIT_MULT": "6",
                  "METRIC_NAME": "Current Dollars",
                  "CL_UNIT": "Level",
                  "DataValue": "33,056,203"
                }
              ]
            }
          }
        }
        """;

        using var client = new HttpClient(new StubHandler(_ => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(gdpJson, Encoding.UTF8, "application/json"),
        }))
        {
            BaseAddress = new Uri("https://apps.bea.gov/api/"),
        };

        var opts = Options.Create(new ProviderOptions
        {
            Bea = new GatedProviderSettings { Enabled = true, ApiKey = new string('x', 12) },
        });
        using var metrics = new AuroraMetrics();
        var provider = new BeaEconomicIndicatorProvider(client, opts, metrics);

        var obs = await provider.FetchObservationsAsync("US_BEA_GDP_NOMINAL", new(2026, 1, 1), new(2026, 12, 1), CancellationToken.None);
        var point = Assert.Single(obs);
        // Must be ~33,056.203 USD billions ($33.06T), NEVER 33,056,203 billions (1,000x bug) or 33,056,203,000 (1,000,000x bug)
        Assert.Equal(33056.203m, point.Value);
        Assert.InRange(point.Value, 20_000m, 50_000m);
        Assert.Equal("USD bilhões", point.Unit);
        Assert.Equal(DataGranularity.Quarterly, point.Frequency);
    }

    [Fact]
    public void BcbIcBr_AllFourSeriesAreIndexPointsNeverBrlCurrency()
    {
        using var client = new HttpClient { BaseAddress = new Uri("https://api.bcb.gov.br/") };
        using var metrics = new AuroraMetrics();
        var provider = new BcbIcBrCommodityProvider(client, metrics);

        Assert.Equal(4, provider.SupportedSeries.Count);
        foreach (var series in provider.SupportedSeries)
        {
            Assert.Equal("INDEX", series.Currency);
            Assert.NotEqual("BRL", series.Currency);
            Assert.Contains("pts", series.Unit, StringComparison.OrdinalIgnoreCase);
            Assert.Equal("ReferenceIndex", series.PriceType);
        }
    }

    [Fact]
    public async Task EiaProvider_IsolatesStocksFailureFromWtiBrentAndHenryHub()
    {
        var factory = new StubHttpClientFactory(clientName =>
        {
            if (clientName == EiaCommodityProvider.PetroleumStocksClientName)
            {
                return new HttpClient(new StubHandler(_ => new HttpResponseMessage(HttpStatusCode.ServiceUnavailable)))
                {
                    BaseAddress = new Uri("https://api.eia.gov/v2/"),
                };
            }

            return new HttpClient(new StubHandler(req =>
            {
                var uri = req.RequestUri?.ToString() ?? "";
                var val = uri.Contains("RBRTE") ? "98.28" : uri.Contains("RNGWHHD") ? "3.30" : "82.24";
                var json = "{\"response\":{\"data\":[{\"period\":\"2026-12-01\",\"value\":\"" + val + "\"}]}}";
                return new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new StringContent(json, Encoding.UTF8, "application/json"),
                };
            }))
            {
                BaseAddress = new Uri("https://api.eia.gov/v2/"),
            };
        });

        var opts = Options.Create(new ProviderOptions
        {
            Eia = new GatedProviderSettings { Enabled = true, ApiKey = new string('x', 12) },
        });
        using var metrics = new AuroraMetrics();
        var provider = new EiaCommodityProvider(factory, opts, metrics);

        // Stocks endpoint fails with 503
        await Assert.ThrowsAsync<ExternalProviderException>(() =>
            provider.FetchObservationsAsync("EIA_US_CRUDE_STOCKS", new(2026, 11, 1), new(2026, 12, 1), CancellationToken.None));

        // WTI, Brent, and Henry Hub remain completely operational via isolated clients
        var wti = Assert.Single(await provider.FetchObservationsAsync("EIA_WTI_SPOT", new(2026, 11, 1), new(2026, 12, 1), CancellationToken.None));
        var brent = Assert.Single(await provider.FetchObservationsAsync("EIA_BRENT_SPOT", new(2026, 11, 1), new(2026, 12, 1), CancellationToken.None));
        var gas = Assert.Single(await provider.FetchObservationsAsync("EIA_HENRY_HUB_GAS", new(2026, 11, 1), new(2026, 12, 1), CancellationToken.None));

        Assert.Equal(82.24m, wti.Value);
        Assert.Equal("USD/barril", wti.Unit);
        Assert.Equal(98.28m, brent.Value);
        Assert.Equal(3.30m, gas.Value);
        Assert.Equal("USD/MMBtu", gas.Unit);
    }

    [Fact]
    public void CvmCatalog_DeduplicatesDualMarketIssuerWithoutMergingDistinctIssuers()
    {
        const string csv = """
        CNPJ_CIA;DENOM_SOCIAL;SIT;CD_CVM;CATEG_REG;SETOR_ATIV;TP_MERC
        33.000.167/0001-01;PETRÓLEO BRASILEIRO S.A. - PETROBRAS;ATIVO;9512;Categoria A;Petróleo e Gás;BALCÃO ORGANIZADO
        33.000.167/0001-01;PETRÓLEO BRASILEIRO S.A. - PETROBRAS;ATIVO;9512;Categoria A;Petróleo e Gás;BOLSA
        33.592.510/0001-54;VALE S.A.;ATIVO;4170;Categoria A;Mineração;BOLSA
        00.000.000/0001-91;EMPRESA CANCELADA S.A.;CANCELADA;99999;Categoria A;Outros;BOLSA
        """;

        var items = CvmFundamentalsProvider.ParseAndDeduplicateCatalog(csv);
        Assert.Equal(2, items.Count);

        var petro = Assert.Single(items, c => c.CvmCode == "9512");
        Assert.Equal("33.000.167/0001-01", petro.Cnpj);
        Assert.Equal("BOLSA, BALCÃO ORGANIZADO", petro.TradingMarkets);

        Assert.Contains(items, c => c.CvmCode == "4170");
    }

    [Fact]
    public void CvmDfpZip_ParsesAccountingScaleMilAndComputesExigibleLiabilitiesAndRatios()
    {
        using var ms = new MemoryStream();
        using (var zip = new ZipArchive(ms, ZipArchiveMode.Create, leaveOpen: true))
        {
            WriteZipEntry(zip, "dfp_cia_aberta_DRE_con_2025.csv",
                "CNPJ_CIA;DT_REFER;VERSAO;DENOM_CIA;CD_CVM;GRUPO_DFP;MOEDA;ESCALA_MOEDA;ORDEM_EXERC;DT_INI_EXERC;DT_FIM_EXERC;CD_CONTA;DS_CONTA;VL_CONTA\n" +
                "33.000.167/0001-01;2025-12-31;1;PETROBRAS;009512;DRE;REAL;MIL;ÚLTIMO;2025-01-01;2025-12-31;3.01;Receita;500000000\n" +
                "33.000.167/0001-01;2025-12-31;1;PETROBRAS;009512;DRE;REAL;MIL;ÚLTIMO;2025-01-01;2025-12-31;3.05;EBIT;150000000\n" +
                "33.000.167/0001-01;2025-12-31;1;PETROBRAS;009512;DRE;REAL;MIL;ÚLTIMO;2025-01-01;2025-12-31;3.11;Lucro;100000000\n");

            WriteZipEntry(zip, "dfp_cia_aberta_BPA_con_2025.csv",
                "CNPJ_CIA;DT_REFER;VERSAO;DENOM_CIA;CD_CVM;GRUPO_DFP;MOEDA;ESCALA_MOEDA;ORDEM_EXERC;DT_FIM_EXERC;CD_CONTA;DS_CONTA;VL_CONTA\n" +
                "33.000.167/0001-01;2025-12-31;1;PETROBRAS;009512;BPA;REAL;MIL;ÚLTIMO;2025-12-31;1;Ativo Total;1000000000\n");

            WriteZipEntry(zip, "dfp_cia_aberta_BPP_con_2025.csv",
                "CNPJ_CIA;DT_REFER;VERSAO;DENOM_CIA;CD_CVM;GRUPO_DFP;MOEDA;ESCALA_MOEDA;ORDEM_EXERC;DT_FIM_EXERC;CD_CONTA;DS_CONTA;VL_CONTA\n" +
                "33.000.167/0001-01;2025-12-31;1;PETROBRAS;009512;BPP;REAL;MIL;ÚLTIMO;2025-12-31;2;Passivo Total;1000000000\n" +
                "33.000.167/0001-01;2025-12-31;1;PETROBRAS;009512;BPP;REAL;MIL;ÚLTIMO;2025-12-31;2.01;Passivo Circulante;200000000\n" +
                "33.000.167/0001-01;2025-12-31;1;PETROBRAS;009512;BPP;REAL;MIL;ÚLTIMO;2025-12-31;2.02;Passivo Nao Circulante;400000000\n" +
                "33.000.167/0001-01;2025-12-31;1;PETROBRAS;009512;BPP;REAL;MIL;ÚLTIMO;2025-12-31;2.03;Patrimonio Liquido;400000000\n");
        }

        ms.Position = 0;
        var periods = CvmFundamentalsProvider.ParseCvmFinancialZip(ms, "dfp_cia_aberta", "DFP", 2025, "9512");
        var p = Assert.Single(periods);

        // Scaled from MIL -> BRL
        Assert.Equal(500_000_000_000m, p.Revenue);
        Assert.Equal(150_000_000_000m, p.OperatingIncome);
        Assert.Equal(100_000_000_000m, p.NetIncome);
        Assert.Equal(1_000_000_000_000m, p.TotalAssets);
        // Exigible liabilities MUST equal 2.01 + 2.02 = 600B (NOT account 2 = 1T)
        Assert.Equal(600_000_000_000m, p.TotalLiabilities);
        Assert.Equal(400_000_000_000m, p.ShareholdersEquity);
        Assert.Equal(20.00m, p.NetMarginPercent);
        Assert.Equal(25.00m, p.RoePercent);
        Assert.Equal(60.00m, p.DebtToAssetsPercent);
    }

    [Fact]
    public void InternationalCalendar_ParsesIcsWithTimeZoneAndDeduplicates()
    {
        const string ics = """
        BEGIN:VCALENDAR
        VERSION:2.0
        BEGIN:VEVENT
        UID:bls-cpi-2026-12
        SUMMARY:Consumer Price Index\, November 2026
        DTSTART;TZID=America/New_York:20261210T083000
        END:VEVENT
        BEGIN:VEVENT
        UID:bea-gdp-2026-12
        SUMMARY:Gross Domestic Product (Third Estimate)
        DTSTART:20261222T133000Z
        END:VEVENT
        END:VCALENDAR
        """;

        var events = InternationalCalendarProvider.ParseIcsEvents(
            ics,
            new DateOnly(2026, 12, 1),
            new DateOnly(2026, 12, 31),
            "us-test",
            "US",
            TimeZoneInfo.Utc,
            "America/New_York",
            "U.S. BLS",
            "https://www.bls.gov",
            _ => true);

        Assert.Equal(2, events.Count);
        var cpi = Assert.Single(events, e => e.ExternalEventId == "us-test:bls-cpi-2026-12");
        Assert.Equal("Inflation", cpi.Category);
        Assert.Equal("Consumer Price Index, November 2026", cpi.Title);
        // 08:30 EST (UTC-5 in December) == 13:30 UTC
        Assert.Equal(13, cpi.ScheduledAtUtc.Hour);
        Assert.Equal(30, cpi.ScheduledAtUtc.Minute);

        var gdp = Assert.Single(events, e => e.ExternalEventId == "us-test:bea-gdp-2026-12");
        Assert.Equal("GDP", gdp.Category);
        Assert.Equal(13, gdp.ScheduledAtUtc.Hour);
    }

    [Fact]
    public void ProviderHealthTracker_DifferentiatesConfigStateFromRealOperationalHealth()
    {
        var tracker = new ProviderHealthTracker();
        var baseline = new ProviderGovernanceInfo(
            "eia", "EIA Open Data v2", "commodities",
            ProviderOperationalState.Active, true, true, true,
            "Public Domain", "EIA", "https://www.eia.gov", "5000 rows", null);

        var initial = tracker.Enrich(baseline);
        Assert.Equal(ProviderConfigurationState.Enabled, initial.ConfigurationState);
        Assert.Equal(ProviderHealthStatus.NotYetValidated, initial.HealthStatus);

        tracker.RecordCall("eia", "ok");
        var healthy = tracker.Enrich(baseline);
        Assert.Equal(ProviderHealthStatus.Operational, healthy.HealthStatus);
        Assert.NotNull(healthy.LastSuccessAtUtc);

        tracker.RecordCall("eia", "http_503");
        var degraded = tracker.Enrich(baseline);
        Assert.Equal(ProviderHealthStatus.PartiallyOperational, degraded.HealthStatus);
        Assert.Equal(ProviderOperationalState.Degraded, degraded.OperationalState);

        tracker.RecordCall("eia", "http_429");
        var rateLimited = tracker.Enrich(baseline);
        Assert.Equal(ProviderHealthStatus.RateLimitReached, rateLimited.HealthStatus);
    }

    [Fact]
    public async Task CoinGecko_DemoBlocksPublicDataOperationsEvenWithConfiguredCredentials()
    {
        using var client = new HttpClient(new StubHandler(_ => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent("[]", Encoding.UTF8, "application/json"),
        }))
        {
            BaseAddress = new Uri("https://api.coingecko.com/api/v3/"),
        };

        var opts = Options.Create(new ProviderOptions
        {
            CoinGecko = new GatedProviderSettings { Enabled = true, ApiKey = "CG-DEMO-KEY-12345" },
        });
        using var metrics = new AuroraMetrics();
        var provider = new CoinGeckoCryptoProvider(opts);

        Assert.False(provider.IsEnabled);
        Assert.False(provider.GovernanceInfo.AllowsPublicDisplay);
        Assert.Equal(ProviderOperationalState.LicenseRestricted, provider.GovernanceInfo.OperationalState);
        Assert.Empty(await provider.FetchQuotesAsync(null, CancellationToken.None));
        Assert.Empty(await provider.FetchHistoryAsync("BTC", new(2026, 1, 1), new(2026, 2, 1), CancellationToken.None));
        Assert.False(provider.GovernanceInfo.AllowsRedistribution);
        Assert.Contains("https://www.coingecko.com/en/api", provider.GovernanceInfo.AttributionText);
    }

    [Fact]
    public void Calculators_IndependentVerificationMatchesExactMathematicalFormulas()
    {
        // 1. Homologated case: 10,000 + 500/m @ 12% a.a. x 24m (EndOfPeriod)
        var ciEnd = FinancialCalculatorsEngine.CalculateCompoundInterest(
            new Money(10_000m, CurrencyCode.Parse("BRL")),
            new Money(500m, CurrencyCode.Parse("BRL")),
            12m,
            RatePeriodicity.Annual,
            24,
            ContributionTiming.EndOfPeriod);
        Assert.Equal(22_000.00m, ciEnd.TotalContributed.Amount);
        Assert.Equal(3_949.29m, ciEnd.TotalInterest.Amount);
        Assert.Equal(25_949.29m, ciEnd.FinalBalance.Amount);

        // 1b. Beginning-of-period contribution yields strictly higher interest (1 extra month of compounding on contributions)
        var ciBegin = FinancialCalculatorsEngine.CalculateCompoundInterest(
            new Money(10_000m, CurrencyCode.Parse("BRL")),
            new Money(500m, CurrencyCode.Parse("BRL")),
            12m,
            RatePeriodicity.Annual,
            24,
            ContributionTiming.BeginningOfPeriod);
        Assert.Equal(22_000.00m, ciBegin.TotalContributed.Amount);
        Assert.Equal(26_076.49m, ciBegin.FinalBalance.Amount);
        Assert.True(ciBegin.TotalInterest.Amount > ciEnd.TotalInterest.Amount);

        // 6. International purchase with current statutory Brazil IOF 3.5% (Decreto 12.499/2025):
        // USD 250 @ 5.50 base + 4% spread = rate 5.72 -> converted w/ spread = 1430.00 (base 1375 + spread 55)
        // IOF 3.5% on 1430.00 = 50.05 -> total = 1480.05, all-in rate = 5.920200
        var ip = FinancialCalculatorsEngine.CalculateInternationalPurchase(
            new Money(250m, CurrencyCode.Parse("USD")),
            CurrencyCode.Parse("BRL"),
            baseExchangeRate: 5.50m,
            spreadPercent: 4.0m,
            fixedFeeInTargetCurrency: 0m,
            percentageFeePercent: 0m,
            taxPercent: 3.5m);
        Assert.Equal(1375.00m, ip.BaseConvertedAmount.Amount);
        Assert.Equal(55.00m, ip.SpreadCost.Amount);
        Assert.Equal(50.05m, ip.TaxCost.Amount);
        Assert.Equal(1480.05m, ip.TotalCost.Amount);
        Assert.Equal(5.920200m, ip.AllInEffectiveRate);
    }

    [Fact]
    public void EurostatAndSidraAndBisParsers_ExtractAccurateValues()
    {
        const string eurostatJson = """
        {
          "value": {"0": 2.8, "1": 3.7},
          "dimension": {
            "time": { "category": { "index": {"2026-09": 0, "2026-10": 1} } }
          }
        }
        """;
        using var euDoc = JsonDocument.Parse(eurostatJson);
        var euDesc = new EconomicSeriesDescriptor("EU_EUROSTAT_HICP_YOY", "prc_hicp_minr", "EU", "HICP", "HICP", "% a.a.", DataGranularity.Monthly, "Europe/Brussels", "Eurostat", "Eurostat");
        var euObs = EurostatEconomicIndicatorProvider.ParseJsonStat(euDoc.RootElement, euDesc, new(2026, 1, 1), new(2026, 12, 31));
        Assert.Equal(2, euObs.Count);
        Assert.Equal(3.7m, euObs[^1].Value);
        Assert.Equal(new DateOnly(2026, 10, 1), euObs[^1].ReferenceDate);

        const string sidraJson = """
        [
          {"V": "Valor", "D4C": "Trimestre (Código)"},
          {"V": "0.3", "D4C": "202602"},
          {"V": "-0.4", "D4C": "202603"}
        ]
        """;
        using var sidraDoc = JsonDocument.Parse(sidraJson);
        var sidraDesc = new EconomicSeriesDescriptor("BR_IBGE_GDP_QOQ", "SIDRA:5932:6564", "BR", "PIB", "GDP", "% trimestral", DataGranularity.Quarterly, "America/Sao_Paulo", "IBGE SIDRA", "IBGE");
        var sidraObs = IbgeSidraEconomicIndicatorProvider.ParseSidraPayload(sidraDoc.RootElement, sidraDesc);
        Assert.Equal(2, sidraObs.Count);
        Assert.Equal(-0.4m, sidraObs[^1].Value);
        Assert.Equal(new DateOnly(2026, 9, 30), sidraObs[^1].ReferenceDate);

        const string bisJson = """
        {
          "data": {
            "dataSets": [{"series": {"0:0": {"observations": {"0": ["3.875"]}}}}],
            "structure": {"dimensions": {"observation": [{"values": [{"id": "2026-11-24"}]}]}}
          }
        }
        """;
        using var bisDoc = JsonDocument.Parse(bisJson);
        var bisDesc = new EconomicSeriesDescriptor("US_BIS_POLICY_RATE", "WS_CBPOL:D.US", "US", "Fed", "Fed", "% a.a.", DataGranularity.Daily, "America/New_York", "BIS Data Portal", "BIS");
        var bisObs = BisEconomicIndicatorProvider.ParseBisSdmxJson(bisDoc.RootElement, bisDesc);
        var bisPoint = Assert.Single(bisObs);
        Assert.Equal(3.875m, bisPoint.Value);
        Assert.Equal(new DateOnly(2026, 11, 24), bisPoint.ReferenceDate);
    }

    [Fact]
    public void DomainValueStructs_PreserveAllFieldsAcrossRedisJsonRoundTrip()
    {
        var jsonOpts = new JsonSerializerOptions(JsonSerializerDefaults.Web);

        var snapshot = new MarketAssetSnapshot(
            new AssetIdentifier(AssetClass.Cryptocurrency, "GLOBAL", "BTC"),
            "Bitcoin",
            "crypto",
            "USD",
            59085.00m,
            -820.12m,
            -1.38m,
            24_530_000_000m,
            1_190_000_000_000m,
            null,
            60_751.05m,
            58_973.42m,
            59_085.00m,
            DateTimeOffset.UtcNow,
            DateTimeOffset.UtcNow,
            DataGranularity.Intraday,
            ValidityState.Delayed,
            "CoinGecko",
            CoinGeckoCryptoProvider.AttributionText);

        var json = JsonSerializer.Serialize(new[] { snapshot }, jsonOpts);
        var restored = Assert.Single(JsonSerializer.Deserialize<MarketAssetSnapshot[]>(json, jsonOpts)!);

        Assert.Equal(AssetClass.Cryptocurrency, restored.AssetId.AssetClass);
        Assert.Equal("GLOBAL", restored.AssetId.Market);
        Assert.Equal("BTC", restored.AssetId.Symbol);
        Assert.Equal("CRYPTO:GLOBAL:BTC", restored.AssetId.Canonical);

        var pair = new CurrencyPair(new CurrencyCode("USD"), new CurrencyCode("BRL"));
        var restoredPair = JsonSerializer.Deserialize<CurrencyPair>(JsonSerializer.Serialize(pair, jsonOpts), jsonOpts);
        Assert.Equal("USD", restoredPair.Base.Value);
        Assert.Equal("BRL", restoredPair.Quote.Value);

        var money = new Money(1234.56m, new CurrencyCode("BRL"));
        var restoredMoney = JsonSerializer.Deserialize<Money>(JsonSerializer.Serialize(money, jsonOpts), jsonOpts);
        Assert.Equal(1234.56m, restoredMoney.Amount);
        Assert.Equal("BRL", restoredMoney.Currency.Value);
    }

    [Fact]
    public void PinkSheet_IronOreIsCurrent62PercentSpotInDmtWithoutValueConversion()
    {
        using var client = new HttpClient();
        using var metrics = new AuroraMetrics();
        var provider = new WorldBankPinkSheetCommodityProvider(client,
            new Aurora.Infrastructure.Caching.RedisFinancialCache(metrics, Microsoft.Extensions.Logging.Abstractions.NullLogger<Aurora.Infrastructure.Caching.RedisFinancialCache>.Instance), metrics);
        var descriptor = Assert.Single(provider.SupportedSeries, s => s.CommodityCode == "WB_IRON_ORE");
        Assert.Equal("IRON_ORE", descriptor.SourceSeriesCode);
        Assert.Equal("USD/dmt", descriptor.Unit);
        Assert.NotEqual("USD/dmtu", descriptor.Unit);
        Assert.Contains("62% Fe", descriptor.NameEnUs);
        using var workbook = new MemoryStream();
        using (var zip = new ZipArchive(workbook, ZipArchiveMode.Create, true))
        {
            WriteZipEntry(zip, "xl/worksheets/sheet2.xml", """
                <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
                <row r="1"><c r="B1" t="inlineStr"><is><t>Gold</t></is></c><c r="C1" t="inlineStr"><is><t>Silver</t></is></c><c r="D1" t="inlineStr"><is><t>Copper</t></is></c><c r="E1" t="inlineStr"><is><t>Iron ore, cfr spot</t></is></c><c r="F1" t="inlineStr"><is><t>Soybeans</t></is></c></row>
                <row r="2"><c r="E2" t="inlineStr"><is><t>$/dmt</t></is></c></row>
                <row r="3"><c r="A3" t="inlineStr"><is><t>2026M11</t></is></c><c r="E3"><v>90.6</v></c></row>
                </sheetData></worksheet>
                """);
        }
        workbook.Position = 0;
        var point = Assert.Single(WorldBankPinkSheetCommodityProvider.ParseWorkbook(workbook)["WB_IRON_ORE"]);
        Assert.Equal(90.6m, point.Value);
        Assert.Equal(new DateOnly(2026, 11, 1), point.Date);
    }

    [Fact]
    public async Task CoinMetrics_FetchesBatchedQuotesWithConsecutiveDailyChangeAndNullMissingMetrics()
    {
        var requestedUris = new List<string>();
        var handler = new StubHandler(req =>
        {
            var uri = req.RequestUri!.ToString();
            requestedUris.Add(uri);

            if (uri.Contains("metrics=PriceUSD", StringComparison.Ordinal))
            {
                const string json = """
                {
                  "data": [
                    { "asset": "btc", "time": "2026-12-01T00:00:00.000000000Z", "PriceUSD": "60000.00", "volume_reported_spot_usd_1d": "7000000000.50" },
                    { "asset": "btc", "time": "2026-12-02T00:00:00.000000000Z", "PriceUSD": "61500.00", "volume_reported_spot_usd_1d": "7200000000.25" },
                    { "asset": "sol", "time": "2026-11-29T00:00:00.000000000Z", "PriceUSD": "70.00" },
                    { "asset": "sol", "time": "2026-12-02T00:00:00.000000000Z", "PriceUSD": "73.50", "volume_reported_spot_usd_1d": "790000000.10" }
                  ]
                }
                """;
                return new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new StringContent(json, Encoding.UTF8, "application/json"),
                };
            }

            if (uri.Contains("metrics=CapMrktCurUSD", StringComparison.Ordinal))
            {
                // Verify SOL is never requested in CapMrktCurUSD batch (Community 403)
                Assert.DoesNotContain("sol", uri, StringComparison.OrdinalIgnoreCase);
                const string json = """
                {
                  "data": [
                    { "asset": "btc", "time": "2026-12-02T00:00:00.000000000Z", "CapMrktCurUSD": "1185353925551.207674916" }
                  ]
                }
                """;
                return new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new StringContent(json, Encoding.UTF8, "application/json"),
                };
            }

            return new HttpResponseMessage(HttpStatusCode.NotFound);
        });

        using var client = new HttpClient(handler) { BaseAddress = new Uri("https://community-api.coinmetrics.io/v4/") };
        using var metrics = new AuroraMetrics();
        var provider = new CoinMetricsCryptoProvider(client, metrics);

        Assert.True(provider.IsEnabled);
        Assert.True(provider.GovernanceInfo.AllowsPublicDisplay);
        Assert.True(provider.GovernanceInfo.AllowsRedistribution);
        Assert.Contains("CC BY-NC 4.0", provider.GovernanceInfo.LicenseSummary);

        var quotes = await provider.FetchQuotesAsync(["BTC", "SOL", "UNKNOWN_TICKER"], CancellationToken.None);
        Assert.Equal(2, quotes.Count);

        var btc = Assert.Single(quotes, q => q.AssetId.Symbol == "BTC");
        Assert.Equal("CRYPTO:GLOBAL:BTC", btc.AssetId.Canonical);
        Assert.Equal(61500m, btc.Price);
        Assert.Equal(1500m, btc.Change);
        Assert.Equal(2.5m, btc.ChangePercent); // ((61500/60000)-1)*100 = 2.5%
        Assert.Equal(7200000000.25m, btc.Volume);
        Assert.Equal(1185353925551.2077m, btc.MarketCap);
        Assert.Equal(DataGranularity.Daily, btc.Granularity);

        var sol = Assert.Single(quotes, q => q.AssetId.Symbol == "SOL");
        Assert.Equal("CRYPTO:GLOBAL:SOL", sol.AssetId.Canonical);
        Assert.Equal(73.5m, sol.Price);
        // Non-consecutive gap (Nov 29 -> Dec 2) must NOT produce a fabricated daily change
        Assert.Null(sol.Change);
        Assert.Null(sol.ChangePercent);
        // Missing CapMrktCurUSD must remain null, NEVER zero
        Assert.Null(sol.MarketCap);
        Assert.Equal(790000000.1m, sol.Volume);
    }

    [Fact]
    public async Task CoinMetrics_HandlesPaginationDeduplicationAndRejectsMaliciousTokensAndSsrfHosts()
    {
        var callCount = 0;
        var handler = new StubHandler(req =>
        {
            callCount++;
            var uri = req.RequestUri!.ToString();
            if (callCount == 1)
            {
                const string page1 = """
                {
                  "data": [
                    { "asset": "btc", "time": "2026-11-30T00:00:00Z", "PriceUSD": "58000.0" },
                    { "asset": "btc", "time": "2026-12-01T00:00:00Z", "PriceUSD": "59000.0" }
                  ],
                  "next_page_token": "tok_page_2.abc-123",
                  "next_page_url": "https://evil.example/steal"
                }
                """;
                return new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new StringContent(page1, Encoding.UTF8, "application/json"),
                };
            }

            // Must NEVER follow next_page_url; must reconstruct authorized route with token
            Assert.StartsWith("https://community-api.coinmetrics.io/v4/timeseries/asset-metrics", uri);
            Assert.Contains("next_page_token=tok_page_2.abc-123", uri);

            const string page2 = """
            {
              "data": [
                { "asset": "btc", "time": "2026-12-01T00:00:00Z", "PriceUSD": "59100.0" },
                { "asset": "btc", "time": "2026-12-02T00:00:00Z", "PriceUSD": "60000.0" }
              ]
            }
            """;
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(page2, Encoding.UTF8, "application/json"),
            };
        });

        using var client = new HttpClient(handler) { BaseAddress = new Uri("https://community-api.coinmetrics.io/v4/") };
        using var metrics = new AuroraMetrics();
        var provider = new CoinMetricsCryptoProvider(client, metrics);

        var history = await provider.FetchHistoryAsync("BTC", new DateOnly(2026, 11, 30), new DateOnly(2026, 12, 2), CancellationToken.None);
        Assert.Equal(2, callCount);
        Assert.Equal(3, history.Count); // Deduplicated 2026-12-01
        Assert.Equal(58000m, history[0].Close);
        Assert.Equal(59100m, history[1].Close);
        Assert.Equal(60000m, history[2].Close);

        // SSRF & token validation checks
        Assert.True(CoinMetricsCryptoProvider.IsValidNextPageToken("0.MjAyNi0xMi0wMg=="));
        Assert.False(CoinMetricsCryptoProvider.IsValidNextPageToken("https://evil.com/x"));
        Assert.False(CoinMetricsCryptoProvider.IsValidNextPageToken("tok&assets=evil"));
        Assert.False(CoinMetricsCryptoProvider.IsValidNextPageToken("tok\r\nX-Injected: 1"));

        Assert.Throws<ExternalProviderException>(() =>
            CoinMetricsCryptoProvider.EnsureAuthorizedBaseAddress(new Uri("http://community-api.coinmetrics.io/v4/")));
        Assert.Throws<ExternalProviderException>(() =>
            CoinMetricsCryptoProvider.EnsureAuthorizedBaseAddress(new Uri("https://169.254.169.254/latest/meta-data/")));
    }

    [Fact]
    public async Task CoinMetrics_MapsHttp429ToRateLimitedAndCoinGeckoRemainsDisabled()
    {
        var handler = new StubHandler(_ => new HttpResponseMessage(HttpStatusCode.TooManyRequests));
        using var client = new HttpClient(handler) { BaseAddress = new Uri("https://community-api.coinmetrics.io/v4/") };
        using var metrics = new AuroraMetrics();
        var cm = new CoinMetricsCryptoProvider(client, metrics);

        var ex = await Assert.ThrowsAsync<ExternalProviderException>(() =>
            cm.FetchQuotesAsync(["BTC"], CancellationToken.None));
        Assert.Equal(ExternalProviderErrorCode.RateLimited, ex.ErrorCode);
        Assert.Contains("429", ex.Message);

        // Verify CoinGecko remains strictly disabled even if credential exists
        var cg = new CoinGeckoCryptoProvider(Options.Create(new ProviderOptions
        {
            CoinGecko = new GatedProviderSettings { Enabled = true, ApiKey = new string('x', 12) },
        }));
        Assert.False(cg.IsEnabled);
        Assert.Equal(ProviderConfigurationState.LicenseRestricted, cg.GovernanceInfo.ConfigurationState);
        Assert.Empty(await cg.FetchQuotesAsync(["BTC"], CancellationToken.None));
    }

    private static void WriteZipEntry(ZipArchive zip, string name, string content)
    {
        var entry = zip.CreateEntry(name);
        using var writer = new StreamWriter(entry.Open(), Encoding.Latin1);
        writer.Write(content);
    }

    private sealed class StubHandler(Func<HttpRequestMessage, HttpResponseMessage> responder) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromResult(responder(request));
    }

    private sealed class StubHttpClientFactory(Func<string, HttpClient> resolver) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => resolver(name);
    }
}
