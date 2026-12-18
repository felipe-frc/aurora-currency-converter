using Aurora.Domain.Common;

namespace Aurora.Domain.ValueObjects;

public sealed record CurrencyMetadata(
    CurrencyCode Code,
    string NumericCode,
    int MinorUnits,
    string NamePtBr,
    string NameEnUs,
    bool IsFeatured);

public static class Iso4217Catalog
{
    private static readonly IReadOnlyDictionary<string, CurrencyMetadata> Currencies =
        new Dictionary<string, CurrencyMetadata>(StringComparer.Ordinal)
        {
            ["ARS"] = new(new("ARS"), "032", 2, "Peso Argentino", "Argentine Peso", true),
            ["AUD"] = new(new("AUD"), "036", 2, "Dólar Australiano", "Australian Dollar", true),
            ["BRL"] = new(new("BRL"), "986", 2, "Real Brasileiro", "Brazilian Real", true),
            ["CAD"] = new(new("CAD"), "124", 2, "Dólar Canadense", "Canadian Dollar", true),
            ["CHF"] = new(new("CHF"), "756", 2, "Franco Suíço", "Swiss Franc", true),
            ["CNY"] = new(new("CNY"), "156", 2, "Yuan Chinês", "Chinese Yuan", true),
            ["EUR"] = new(new("EUR"), "978", 2, "Euro", "Euro", true),
            ["GBP"] = new(new("GBP"), "826", 2, "Libra Esterlina", "British Pound", true),
            ["JPY"] = new(new("JPY"), "392", 0, "Iene Japonês", "Japanese Yen", true),
            ["USD"] = new(new("USD"), "840", 2, "Dólar Americano", "US Dollar", true),
            ["DKK"] = new(new("DKK"), "208", 2, "Coroa Dinamarquesa", "Danish Krone", false),
            ["HKD"] = new(new("HKD"), "344", 2, "Dólar de Hong Kong", "Hong Kong Dollar", false),
            ["INR"] = new(new("INR"), "356", 2, "Rupia Indiana", "Indian Rupee", false),
            ["KRW"] = new(new("KRW"), "410", 0, "Won Sul-Coreano", "South Korean Won", false),
            ["MXN"] = new(new("MXN"), "484", 2, "Peso Mexicano", "Mexican Peso", false),
            ["NOK"] = new(new("NOK"), "578", 2, "Coroa Norueguesa", "Norwegian Krone", false),
            ["NZD"] = new(new("NZD"), "554", 2, "Dólar Neozelandês", "New Zealand Dollar", false),
            ["PLN"] = new(new("PLN"), "985", 2, "Zloty Polonês", "Polish Zloty", false),
            ["SEK"] = new(new("SEK"), "752", 2, "Coroa Sueca", "Swedish Krona", false),
            ["SGD"] = new(new("SGD"), "702", 2, "Dólar de Singapura", "Singapore Dollar", false),
            ["TRY"] = new(new("TRY"), "949", 2, "Lira Turca", "Turkish Lira", false),
            ["ZAR"] = new(new("ZAR"), "710", 2, "Rand Sul-Africano", "South African Rand", false),
            ["CZK"] = new(new("CZK"), "203", 2, "Coroa Tcheca", "Czech Koruna", false),
            ["HUF"] = new(new("HUF"), "348", 2, "Forint Húngaro", "Forint", false),
            ["ISK"] = new(new("ISK"), "352", 0, "Coroa Islandesa", "Iceland Krona", false),
            ["IDR"] = new(new("IDR"), "360", 2, "Rupia Indonésia", "Rupiah", false),
            ["ILS"] = new(new("ILS"), "376", 2, "Novo Shekel Israelense", "New Israeli Sheqel", false),
            ["MYR"] = new(new("MYR"), "458", 2, "Ringgit Malaio", "Malaysian Ringgit", false),
            ["PHP"] = new(new("PHP"), "608", 2, "Peso Filipino", "Philippine Peso", false),
            ["RON"] = new(new("RON"), "946", 2, "Leu Romeno", "Romanian Leu", false),
            ["THB"] = new(new("THB"), "764", 2, "Baht Tailandês", "Baht", false),
            ["BHD"] = new(new("BHD"), "048", 3, "Dinar Bareinita", "Bahraini Dinar", false),
            ["KWD"] = new(new("KWD"), "414", 3, "Dinar Kuwaitiano", "Kuwaiti Dinar", false),
        };

    public static IReadOnlyCollection<CurrencyMetadata> All => Currencies.Values.ToArray();

    public static IReadOnlyCollection<CurrencyMetadata> Featured =>
        Currencies.Values.Where(c => c.IsFeatured).OrderBy(c => c.Code.Value).ToArray();

    public static bool IsSupported(CurrencyCode code) =>
        !string.IsNullOrEmpty(code.Value) && Currencies.ContainsKey(code.Value);

    public static CurrencyMetadata GetRequired(CurrencyCode code)
    {
        if (!string.IsNullOrEmpty(code.Value) && Currencies.TryGetValue(code.Value, out var metadata))
        {
            return metadata;
        }

        throw new DomainException("unsupported_currency", $"Currency '{code.Value}' is not supported in the ISO 4217 catalog.");
    }

    public static int GetMinorUnits(CurrencyCode code) => GetRequired(code).MinorUnits;
}
