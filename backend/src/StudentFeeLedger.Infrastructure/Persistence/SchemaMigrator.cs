using System.Data.Common;
using Microsoft.Extensions.Logging;

namespace StudentFeeLedger.Infrastructure.Persistence;

/// <summary>Creates the schema on startup. Safe when several instances start at the same moment.</summary>
public sealed class SchemaMigrator(DbDataSource db, ILogger<SchemaMigrator> logger)
{
    public async Task MigrateAsync(CancellationToken ct = default)
    {
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                await ApplyAsync(ct);
                return;
            }
            catch (DbException e) when (e.IsTransient && attempt < 15)
            {
                logger.LogWarning("PostgreSQL is not ready yet ({Message}). Retrying in 2 seconds.", e.Message);
                await Task.Delay(TimeSpan.FromSeconds(2), ct);
            }
        }
    }

    private async Task ApplyAsync(CancellationToken ct)
    {
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);

        await connection.ExecuteAsync("SELECT pg_advisory_xact_lock(7310000)", tx, ct);
        await connection.ExecuteAsync(
            "CREATE TABLE IF NOT EXISTS schema_version (version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
            tx, ct);
        var applied = await connection.QueryAsync("SELECT version FROM schema_version", tx, r => r.GetInt32(0), ct);

        if (!applied.Contains(1))
        {
            await connection.ExecuteAsync(ReadScript("Schema.sql"), tx, ct);
            await connection.ExecuteAsync("INSERT INTO schema_version (version) VALUES (1)", tx, ct);
            logger.LogInformation("Database schema created.");
        }
        await tx.CommitAsync(ct);
    }

    private static string ReadScript(string name)
    {
        using var stream = typeof(SchemaMigrator).Assembly.GetManifestResourceStream(name)
            ?? throw new InvalidOperationException($"Embedded script {name} is missing.");
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd();
    }
}
