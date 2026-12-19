using Aurora.Infrastructure.Configuration;
using Npgsql;
using Xunit;

namespace Aurora.UnitTests;

public sealed class CloudConnectionStringParserTests
{
    [Fact]
    public void BuildPostgresConnectionString_ParsesNeonDirectUriWithTls()
    {
        var raw = "postgresql://demo_user:p%40ss%3Aw0rd@ep-demo.sa-east-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require";

        var result = CloudConnectionStringParser.BuildPostgresConnectionString(raw);
        var builder = new NpgsqlConnectionStringBuilder(result);

        Assert.Equal("ep-demo.sa-east-1.aws.neon.tech", builder.Host);
        Assert.Equal(5432, builder.Port);
        Assert.Equal("neondb", builder.Database);
        Assert.Equal("demo_user", builder.Username);
        Assert.Equal("p@ss:w0rd", builder.Password);
        Assert.Equal(SslMode.Require, builder.SslMode);
        Assert.Equal(ChannelBinding.Require, builder.ChannelBinding);
        Assert.False(builder.NoResetOnClose);
    }

    [Fact]
    public void BuildPostgresConnectionString_ConfiguresNeonPoolerSafely()
    {
        var raw = "postgresql://demo_user:secret@ep-demo-pooler.sa-east-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require";

        var result = CloudConnectionStringParser.BuildPostgresConnectionString(raw);
        var builder = new NpgsqlConnectionStringBuilder(result);

        Assert.Equal("ep-demo-pooler.sa-east-1.aws.neon.tech", builder.Host);
        Assert.Equal(SslMode.Require, builder.SslMode);
        Assert.Equal(ChannelBinding.Require, builder.ChannelBinding);
        Assert.True(builder.NoResetOnClose);
        Assert.Equal(0, builder.MaxAutoPrepare);
        Assert.InRange(builder.MaxPoolSize, 1, 10);
    }

    [Fact]
    public void BuildPostgresConnectionString_PreservesLocalAdoNetConnectionString()
    {
        var raw = "Host=postgres;Port=5432;Database=aurora_fx;Username=aurora;Password=secret;Maximum Pool Size=30";

        var result = CloudConnectionStringParser.BuildPostgresConnectionString(raw);
        var builder = new NpgsqlConnectionStringBuilder(result);

        Assert.Equal("postgres", builder.Host);
        Assert.Equal(5432, builder.Port);
        Assert.Equal("aurora_fx", builder.Database);
        Assert.Equal("aurora", builder.Username);
        Assert.Equal("secret", builder.Password);
        Assert.Equal(30, builder.MaxPoolSize);
    }

    [Fact]
    public void BuildRedisConfigurationOptions_ParsesUpstashRedissUri()
    {
        var raw = "rediss://default:tok%2Bsec%3D@demo.upstash.io:6379";

        var options = CloudConnectionStringParser.BuildRedisConfigurationOptions(raw);

        Assert.True(options.Ssl);
        Assert.Equal("default", options.User);
        Assert.Equal("tok+sec=", options.Password);
        Assert.False(options.AbortOnConnectFail);
        Assert.Equal(120, options.KeepAlive);
        Assert.Contains(options.EndPoints, ep => ep.ToString()!.Contains("demo.upstash.io:6379", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public void BuildRedisConfigurationOptions_PreservesDatabaseIndexFromUriPath()
    {
        var options = CloudConnectionStringParser.BuildRedisConfigurationOptions("redis://:secret@redis.internal:6379/2");

        Assert.False(options.Ssl);
        Assert.Equal("secret", options.Password);
        Assert.Equal(2, options.DefaultDatabase);
        Assert.Throws<FormatException>(() =>
            CloudConnectionStringParser.BuildRedisConfigurationOptions("redis://:secret@redis.internal:6379/invalid"));
    }

    [Fact]
    public void BuildRedisConfigurationOptions_PreservesLocalStackExchangeFormat()
    {
        var options = CloudConnectionStringParser.BuildRedisConfigurationOptions("redis:6379,abortConnect=false");

        Assert.False(options.Ssl);
        Assert.False(options.AbortOnConnectFail);
        Assert.True(options.ConnectTimeout >= 5000);
    }
}
