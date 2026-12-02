using Aurora.Application.ExchangeRates;
using Aurora.Domain.FinancialEngine;
using Aurora.Infrastructure.Persistence;
using NetArchTest.Rules;
using Xunit;

namespace Aurora.ArchitectureTests;

public sealed class ArchitectureBoundaryTests
{
    [Fact]
    public void Domain_MustNotDependOnApplicationInfrastructureApiOrFrameworks()
    {
        var result = Types.InAssembly(typeof(FinancialConversionEngine).Assembly)
            .ShouldNot()
            .HaveDependencyOnAny(
                "Aurora.Application",
                "Aurora.Infrastructure",
                "Aurora.Api",
                "Microsoft.EntityFrameworkCore",
                "Npgsql",
                "StackExchange.Redis",
                "Microsoft.AspNetCore")
            .GetResult();

        Assert.True(result.IsSuccessful, FormatFailures(result));
    }

    [Fact]
    public void Application_MustNotDependOnInfrastructureApiOrDataFrameworks()
    {
        var result = Types.InAssembly(typeof(ExchangeRateService).Assembly)
            .ShouldNot()
            .HaveDependencyOnAny(
                "Aurora.Infrastructure",
                "Aurora.Api",
                "Microsoft.EntityFrameworkCore",
                "Npgsql",
                "StackExchange.Redis",
                "Microsoft.AspNetCore")
            .GetResult();

        Assert.True(result.IsSuccessful, FormatFailures(result));
    }

    [Fact]
    public void Infrastructure_MustNotDependOnApiLayer()
    {
        var result = Types.InAssembly(typeof(AuroraDbContext).Assembly)
            .ShouldNot()
            .HaveDependencyOn("Aurora.Api")
            .GetResult();

        Assert.True(result.IsSuccessful, FormatFailures(result));
    }

    private static string FormatFailures(TestResult result) =>
        result.FailingTypeNames is null
            ? string.Empty
            : "Architecture violation in types: " + string.Join(", ", result.FailingTypeNames);
}
