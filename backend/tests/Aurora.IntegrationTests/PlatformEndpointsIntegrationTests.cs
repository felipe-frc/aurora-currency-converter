using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Xunit;

namespace Aurora.IntegrationTests;

public sealed class PlatformEndpointsIntegrationTests : IClassFixture<AuroraPlatformFixture>
{
    private readonly AuroraPlatformFixture _fixture;

    public PlatformEndpointsIntegrationTests(AuroraPlatformFixture fixture)
    {
        _fixture = fixture;
    }

    [Fact]
    public async Task ProvidersGovernance_ReturnsActiveAndGatedProvidersWithExplicitMetadata()
    {
        using var client = _fixture.Factory.CreateClient();
        var response = await client.GetAsync("/api/v1/providers");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var items = doc.RootElement.GetProperty("items");
        Assert.True(items.GetArrayLength() >= 8);

        var slugs = items.EnumerateArray().Select(e => e.GetProperty("slug").GetString()).ToHashSet();
        Assert.Contains("frankfurter-ecb", slugs);
        Assert.Contains("bcb-sgs", slugs);
        Assert.Contains("bcb-icbr", slugs);
        Assert.Contains("ibge-calendar", slugs);
        Assert.Contains("coingecko", slugs);
        Assert.Contains("brapi", slugs);
    }

    [Fact]
    public async Task GatedMarketCategories_ReturnExplicitUnavailabilityWithoutFabricatingData()
    {
        using var client = _fixture.Factory.CreateClient();
        foreach (var category in new[] { "br-equities", "global-equities", "indices", "crypto" })
        {
            var response = await client.GetAsync($"/api/v1/markets/{category}");
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);

            using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
            Assert.False(doc.RootElement.GetProperty("isAvailable").GetBoolean());
            Assert.False(string.IsNullOrWhiteSpace(doc.RootElement.GetProperty("unavailabilityReason").GetString()));
            Assert.Equal(0, doc.RootElement.GetProperty("items").GetArrayLength());
        }
    }

    [Fact]
    public async Task AssetSearch_FindsCurrenciesIndicatorsAndCommoditiesByCanonicalIdOrName()
    {
        using var client = _fixture.Factory.CreateClient();
        var response = await client.GetAsync("/api/v1/assets/search?q=USD");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var items = doc.RootElement.GetProperty("items");
        Assert.True(items.GetArrayLength() >= 1);
        Assert.Contains(items.EnumerateArray(), e => e.GetProperty("canonicalId").GetString() == "FX:GLOBAL:USD");
    }

    [Fact]
    public async Task Calculators_CompoundFixedIncomeRealReturnInternationalPurchase_WorkEndToEnd()
    {
        using var client = _fixture.Factory.CreateClient();

        // 1. Compound Interest
        var compResp = await client.PostAsJsonAsync("/api/v1/calculators/compound-interest", new
        {
            initialPrincipal = "10000",
            monthlyContribution = "500",
            currency = "BRL",
            ratePercent = "12",
            ratePeriodicity = "Annual",
            months = 12,
        });
        Assert.Equal(HttpStatusCode.OK, compResp.StatusCode);
        using (var doc = JsonDocument.Parse(await compResp.Content.ReadAsStringAsync()))
        {
            Assert.Equal("16000.00", doc.RootElement.GetProperty("totalContributed").GetString());
            Assert.Equal(13, doc.RootElement.GetProperty("evolution").GetArrayLength());
        }

        // 2. Real Return (Fisher)
        var realResp = await client.PostAsJsonAsync("/api/v1/calculators/real-return", new
        {
            nominalReturnPercent = "10",
            inflationPercent = "5",
        });
        Assert.Equal(HttpStatusCode.OK, realResp.StatusCode);
        using (var doc = JsonDocument.Parse(await realResp.Content.ReadAsStringAsync()))
        {
            Assert.Equal("4.7619", doc.RootElement.GetProperty("realReturnPercent").GetString());
        }

        // 3. International Purchase (using authoritative FX engine from fixture)
        var intlResp = await client.PostAsJsonAsync("/api/v1/calculators/international-purchase", new
        {
            foreignAmount = "100",
            foreignCurrency = "USD",
            targetCurrency = "BRL",
            spreadPercent = "4",
            fixedFee = "0",
            percentageFeePercent = "0",
            taxPercent = "3.38",
        });
        Assert.Equal(HttpStatusCode.OK, intlResp.StatusCode);
        using (var doc = JsonDocument.Parse(await intlResp.Content.ReadAsStringAsync()))
        {
            Assert.Equal("USD", doc.RootElement.GetProperty("foreignCurrency").GetString());
            Assert.Equal("BRL", doc.RootElement.GetProperty("targetCurrency").GetString());
            Assert.True(decimal.Parse(doc.RootElement.GetProperty("totalCost").GetString()!, System.Globalization.CultureInfo.InvariantCulture) > 550m);
        }

        // 4. Compare Investments
        var cmpResp = await client.PostAsJsonAsync("/api/v1/calculators/compare-investments", new
        {
            scenarios = new object[]
            {
                new
                {
                    label = "CDB 100% CDI",
                    productType = "PostFixedCdi",
                    currency = "BRL",
                    initialPrincipal = "10000",
                    monthlyContribution = "0",
                    months = 12,
                    ratePercent = "100",
                    benchmarkAnnualRatePercent = 12.0,
                    taxRegime = "BrazilRegressiveIr",
                    annualFeePercent = "0",
                },
                new
                {
                    label = "LCI 92% CDI",
                    productType = "PostFixedCdi",
                    currency = "BRL",
                    initialPrincipal = "10000",
                    monthlyContribution = "0",
                    months = 12,
                    ratePercent = "92",
                    benchmarkAnnualRatePercent = 12.0,
                    taxRegime = "Exempt",
                    annualFeePercent = "0",
                },
            },
        });
        Assert.Equal(HttpStatusCode.OK, cmpResp.StatusCode);
        using (var doc = JsonDocument.Parse(await cmpResp.Content.ReadAsStringAsync()))
        {
            Assert.Equal("LCI 92% CDI", doc.RootElement.GetProperty("bestNetScenarioLabel").GetString());
        }
    }
}
