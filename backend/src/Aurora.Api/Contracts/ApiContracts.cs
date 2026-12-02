using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;
using Aurora.Domain.Common;

namespace Aurora.Api.Contracts;

public sealed class FlexibleDecimalJsonConverter : JsonConverter<decimal>
{
    public override decimal Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
    {
        if (reader.TokenType == JsonTokenType.String)
        {
            var raw = reader.GetString();
            if (!string.IsNullOrWhiteSpace(raw) &&
                decimal.TryParse(raw.Trim(), NumberStyles.AllowLeadingSign | NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out var parsed))
            {
                return parsed;
            }

            throw new DomainException("invalid_amount", "Decimal string value could not be parsed.");
        }

        if (reader.TokenType == JsonTokenType.Number)
        {
            if (reader.TryGetDecimal(out var dec))
            {
                return dec;
            }

            throw new DomainException("amount_overflow", "Numeric value exceeds decimal precision bounds.");
        }

        throw new DomainException("invalid_amount", "Expected a decimal string or numeric value.");
    }

    public override void Write(Utf8JsonWriter writer, decimal value, JsonSerializerOptions options) =>
        writer.WriteStringValue(value.ToString(CultureInfo.InvariantCulture));
}

public static class DecimalFormatting
{
    public static string FormatMonetary(decimal amount, int minorUnits) =>
        amount.ToString($"F{minorUnits}", CultureInfo.InvariantCulture);

    public static string FormatRate(decimal rate) =>
        rate.ToString("0.000000####", CultureInfo.InvariantCulture);

    public static string FormatIndicator(decimal value) =>
        value.ToString("0.########", CultureInfo.InvariantCulture);
}

public sealed record CurrencyDto(
    string Code,
    string NumericCode,
    int MinorUnits,
    IReadOnlyDictionary<string, string> Names);

public sealed record CurrenciesResponseDto(IReadOnlyList<CurrencyDto> Items);

public sealed record LatestRatesResponseDto(
    string Base,
    DateTimeOffset QuoteTimestamp,
    DateTimeOffset IngestedAtUtc,
    string Provider,
    string UpdateFrequency,
    bool IsStale,
    IReadOnlyDictionary<string, string> Rates);

public sealed record HistoricalPointResponseDto(string ReferenceDate, string Rate);

public sealed record HistoricalRatesResponseDto(
    string Base,
    string Quote,
    string Provider,
    string Granularity,
    int Page,
    int PageSize,
    int TotalItems,
    IReadOnlyList<HistoricalPointResponseDto> Points);

public sealed record ConvertRequestDto(
    string From,
    string To,
    [property: JsonConverter(typeof(FlexibleDecimalJsonConverter))] decimal Amount);

public sealed record ConvertResponseDto(
    string From,
    string To,
    string Amount,
    string ConvertedAmount,
    string Rate,
    int MinorUnits,
    string RoundingPolicy,
    DateTimeOffset QuoteTimestamp,
    string Provider,
    bool IsStale,
    string ResolutionMode);

public sealed record BatchConvertRequestDto(IReadOnlyList<ConvertRequestDto> Items);

public sealed record BatchConvertResponseDto(IReadOnlyList<ConvertResponseDto> Items);

public sealed record EconomicIndicatorSummaryDto(
    string Code,
    string SourceSeriesCode,
    string Country,
    IReadOnlyDictionary<string, string> Names,
    string Unit,
    string Frequency,
    string Value,
    string ReferenceDate,
    DateTimeOffset IngestedAtUtc,
    string Provider,
    string Attribution);

public sealed record EconomicIndicatorsListResponseDto(IReadOnlyList<EconomicIndicatorSummaryDto> Items);

public sealed record EconomicHistoryPointDto(string ReferenceDate, string Value);

public sealed record EconomicHistoryResponseDto(
    string IndicatorCode,
    IReadOnlyDictionary<string, string> Names,
    string Unit,
    string Frequency,
    string Provider,
    string Attribution,
    int Page,
    int PageSize,
    int TotalItems,
    IReadOnlyList<EconomicHistoryPointDto> Points);
