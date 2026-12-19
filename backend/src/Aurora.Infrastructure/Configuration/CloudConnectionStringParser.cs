using Npgsql;
using StackExchange.Redis;

namespace Aurora.Infrastructure.Configuration;

public static class CloudConnectionStringParser
{
    public static string BuildPostgresConnectionString(string rawConnectionString)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(rawConnectionString);
        var trimmed = rawConnectionString.Trim();

        NpgsqlConnectionStringBuilder builder;
        if (trimmed.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase) ||
            trimmed.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase))
        {
            var uri = new Uri(trimmed, UriKind.Absolute);
            builder = new NpgsqlConnectionStringBuilder
            {
                Host = uri.Host,
                Port = uri.Port > 0 ? uri.Port : 5432,
                Database = Uri.UnescapeDataString(uri.AbsolutePath.TrimStart('/')),
            };

            if (!string.IsNullOrEmpty(uri.UserInfo))
            {
                var parts = uri.UserInfo.Split(':', 2);
                builder.Username = Uri.UnescapeDataString(parts[0]);
                if (parts.Length > 1)
                {
                    builder.Password = Uri.UnescapeDataString(parts[1]);
                }
            }

            ApplyPostgresQueryParameters(builder, uri.Query);
        }
        else
        {
            builder = new NpgsqlConnectionStringBuilder(trimmed);
        }

        if (!string.IsNullOrWhiteSpace(builder.Host) &&
            builder.Host.EndsWith(".neon.tech", StringComparison.OrdinalIgnoreCase))
        {
            if (builder.SslMode is SslMode.Disable or SslMode.Allow or SslMode.Prefer)
            {
                builder.SslMode = SslMode.Require;
            }

            // Use sensible defaults for serverless PostgreSQL cold starts.
            if (builder.Timeout == 15 || builder.Timeout <= 0)
            {
                builder.Timeout = 15;
            }

            if (builder.CommandTimeout == 30 || builder.CommandTimeout <= 0)
            {
                builder.CommandTimeout = 30;
            }

            if (builder.Host.Contains("-pooler.", StringComparison.OrdinalIgnoreCase))
            {
                builder.NoResetOnClose = true;
                builder.MaxAutoPrepare = 0;
                if (builder.MaxPoolSize > 10)
                {
                    builder.MaxPoolSize = 10;
                }
            }
        }

        return builder.ConnectionString;
    }

    public static ConfigurationOptions BuildRedisConfigurationOptions(string rawConnectionString)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(rawConnectionString);
        var trimmed = rawConnectionString.Trim();

        ConfigurationOptions options;
        if (trimmed.StartsWith("redis://", StringComparison.OrdinalIgnoreCase) ||
            trimmed.StartsWith("rediss://", StringComparison.OrdinalIgnoreCase))
        {
            var uri = new Uri(trimmed, UriKind.Absolute);
            options = new ConfigurationOptions();
            options.EndPoints.Add(uri.Host, uri.Port > 0 ? uri.Port : 6379);
            options.Ssl = uri.Scheme.Equals("rediss", StringComparison.OrdinalIgnoreCase);

            var dbSegment = uri.AbsolutePath.Trim('/');
            if (!string.IsNullOrEmpty(dbSegment))
            {
                if (!int.TryParse(dbSegment, out var dbIndex) || dbIndex < 0)
                {
                    throw new FormatException("Redis URI database index must be a non-negative integer.");
                }

                options.DefaultDatabase = dbIndex;
            }

            if (!string.IsNullOrEmpty(uri.UserInfo))
            {
                var parts = uri.UserInfo.Split(':', 2);
                if (parts.Length == 2)
                {
                    if (!string.IsNullOrEmpty(parts[0]))
                    {
                        options.User = Uri.UnescapeDataString(parts[0]);
                    }

                    options.Password = Uri.UnescapeDataString(parts[1]);
                }
                else
                {
                    options.Password = Uri.UnescapeDataString(parts[0]);
                }
            }
        }
        else
        {
            options = ConfigurationOptions.Parse(trimmed);
        }

        options.AbortOnConnectFail = false;
        if (options.ConnectTimeout <= 3000)
        {
            options.ConnectTimeout = 5000;
        }

        if (options.SyncTimeout <= 2000)
        {
            options.SyncTimeout = 3000;
        }

        if (options.AsyncTimeout <= 2000)
        {
            options.AsyncTimeout = 3000;
        }

        // Reduce idle keep-alive PING traffic on serverless TLS Redis tiers (e.g., Upstash Free).
        if (options.Ssl && options.KeepAlive is <= 0 or 60)
        {
            options.KeepAlive = 120;
        }

        return options;
    }

    private static void ApplyPostgresQueryParameters(NpgsqlConnectionStringBuilder builder, string query)
    {
        if (string.IsNullOrWhiteSpace(query))
        {
            return;
        }

        var trimmedQuery = query.TrimStart('?');
        foreach (var pair in trimmedQuery.Split('&', StringSplitOptions.RemoveEmptyEntries))
        {
            var kv = pair.Split('=', 2);
            var key = Uri.UnescapeDataString(kv[0]).Trim().ToLowerInvariant();
            var value = kv.Length > 1 ? Uri.UnescapeDataString(kv[1]).Trim() : string.Empty;

            switch (key)
            {
                case "sslmode":
                    builder.SslMode = value.ToLowerInvariant() switch
                    {
                        "disable" => SslMode.Disable,
                        "allow" => SslMode.Allow,
                        "prefer" => SslMode.Prefer,
                        "require" => SslMode.Require,
                        "verify-ca" => SslMode.VerifyCA,
                        "verify-full" => SslMode.VerifyFull,
                        _ => builder.SslMode,
                    };
                    break;
                case "channel_binding":
                    builder.ChannelBinding = value.ToLowerInvariant() switch
                    {
                        "disable" => ChannelBinding.Disable,
                        "prefer" => ChannelBinding.Prefer,
                        "require" => ChannelBinding.Require,
                        _ => builder.ChannelBinding,
                    };
                    break;
                case "timeout":
                case "connect_timeout":
                    if (int.TryParse(value, out var timeout) && timeout > 0)
                    {
                        builder.Timeout = timeout;
                    }

                    break;
                case "command_timeout":
                    if (int.TryParse(value, out var commandTimeout) && commandTimeout > 0)
                    {
                        builder.CommandTimeout = commandTimeout;
                    }

                    break;
                case "maximum pool size":
                case "max_pool_size":
                    if (int.TryParse(value, out var maxPool) && maxPool > 0)
                    {
                        builder.MaxPoolSize = maxPool;
                    }

                    break;
            }
        }
    }
}
