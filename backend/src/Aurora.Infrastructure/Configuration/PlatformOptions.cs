using System.ComponentModel.DataAnnotations;

namespace Aurora.Infrastructure.Configuration;

public sealed class GatedProviderSettings
{
    public bool Enabled { get; set; }
    public string? ApiKey { get; set; }
    public string? BaseUrl { get; set; }
}

public sealed class ProviderOptions : IValidatableObject
{
    public const string SectionName = "Providers";

    [Required]
    public string FrankfurterBaseUrl { get; set; } = "https://api.frankfurter.dev/v2";

    [Required]
    public string BcbSgsBaseUrl { get; set; } = "https://api.bcb.gov.br";

    [Required]
    public string BcbPtaxBaseUrl { get; set; } = "https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata";

    [Required]
    public string WorldBankBaseUrl { get; set; } = "https://api.worldbank.org/v2";

    [Required]
    public string IbgeCalendarBaseUrl { get; set; } = "https://servicodados.ibge.gov.br/api/v3";

    public GatedProviderSettings CoinGecko { get; set; } = new()
    {
        Enabled = false,
        BaseUrl = "https://api.coingecko.com/api/v3",
    };

    public GatedProviderSettings Brapi { get; set; } = new()
    {
        Enabled = false,
        BaseUrl = "https://brapi.dev/api",
    };

    public GatedProviderSettings AlphaVantage { get; set; } = new()
    {
        Enabled = false,
        BaseUrl = "https://www.alphavantage.co",
    };

    public GatedProviderSettings Eia { get; set; } = new()
    {
        Enabled = false,
        BaseUrl = "https://api.eia.gov/v2",
    };

    [Range(1, 60)]
    public int AttemptTimeoutSeconds { get; set; } = 6;

    [Range(2, 120)]
    public int TotalTimeoutSeconds { get; set; } = 15;

    [Range(1, 32)]
    public int MaxConcurrentRequestsPerProvider { get; set; } = 8;

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        var urlsToValidate = new List<(string Name, string? Url)>
        {
            (nameof(FrankfurterBaseUrl), FrankfurterBaseUrl),
            (nameof(BcbSgsBaseUrl), BcbSgsBaseUrl),
            (nameof(BcbPtaxBaseUrl), BcbPtaxBaseUrl),
            (nameof(WorldBankBaseUrl), WorldBankBaseUrl),
            (nameof(IbgeCalendarBaseUrl), IbgeCalendarBaseUrl),
            ("CoinGecko.BaseUrl", CoinGecko.BaseUrl),
            ("Brapi.BaseUrl", Brapi.BaseUrl),
            ("AlphaVantage.BaseUrl", AlphaVantage.BaseUrl),
            ("Eia.BaseUrl", Eia.BaseUrl),
        };

        foreach (var (name, rawUrl) in urlsToValidate)
        {
            if (string.IsNullOrWhiteSpace(rawUrl))
            {
                continue;
            }

            if (!Uri.TryCreate(rawUrl, UriKind.Absolute, out var uri))
            {
                yield return new ValidationResult($"{name} must be a valid absolute URI.", [name]);
                continue;
            }

            var isAllowedLocal = uri.Scheme == Uri.UriSchemeHttp &&
                                 (uri.Host.Equals("localhost", StringComparison.OrdinalIgnoreCase) ||
                                  uri.Host.Equals("127.0.0.1", StringComparison.OrdinalIgnoreCase));

            if (uri.Scheme != Uri.UriSchemeHttps && !isAllowedLocal)
            {
                yield return new ValidationResult($"{name} must use HTTPS (or localhost HTTP in tests).", [name]);
            }
        }
    }
}

public sealed class IngestionOptions
{
    public const string SectionName = "Ingestion";

    public bool Enabled { get; set; } = true;

    [Range(1, 1440)]
    public int IntervalMinutes { get; set; } = 30;

    [Range(0, 300)]
    public int InitialDelaySeconds { get; set; } = 5;
}
