using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace Aurora.Infrastructure.Persistence;

public sealed class AuroraDbContextFactory : IDesignTimeDbContextFactory<AuroraDbContext>
{
    public AuroraDbContext CreateDbContext(string[] args)
    {
        var connectionString = Environment.GetEnvironmentVariable("AURORA_DESIGNTIME_PG")
            ?? "Host=127.0.0.1;Port=5432;Database=aurora_designtime;Username=aurora;Password=design_only_placeholder";

        var optionsBuilder = new DbContextOptionsBuilder<AuroraDbContext>();
        optionsBuilder.UseNpgsql(connectionString);
        return new AuroraDbContext(optionsBuilder.Options);
    }
}
