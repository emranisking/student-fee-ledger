using System.Data.Common;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using StackExchange.Redis;
using StudentFeeLedger.Application.Abstractions;
using StudentFeeLedger.Infrastructure.Persistence;
using StudentFeeLedger.Infrastructure.Redis;

namespace StudentFeeLedger.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services)
    {
        services.AddSingleton<DbDataSource>(_ => NpgsqlDataSource.Create(PostgresConnectionString()));
        services.AddSingleton<IConnectionMultiplexer>(_ => ConnectionMultiplexer.Connect(RedisOptions()));
        services.AddSingleton<ILedgerStore, LedgerStore>();
        services.AddSingleton<ICatalogCache, RedisCatalogCache>();
        services.AddSingleton<SchemaMigrator>();
        return services;
    }

    private static string Env(string name, string fallback) =>
        Environment.GetEnvironmentVariable(name) is { Length: > 0 } value ? value : fallback;

    private static string PostgresConnectionString()
    {
        var full = Env("POSTGRES_CONNECTION_STRING", "");
        if (full.Length > 0) return full;

        return new NpgsqlConnectionStringBuilder
        {
            Host = Env("POSTGRES_HOST", "localhost"),
            Port = int.Parse(Env("POSTGRES_PORT", "5432")),
            Database = Env("POSTGRES_DB", "fee_ledger"),
            Username = Env("POSTGRES_USER", "ledger"),
            Password = Env("POSTGRES_PASSWORD", "ledger"),
            // Keep (instances x pool size) below PostgreSQL's max_connections (100 by default).
            MaxPoolSize = int.Parse(Env("POSTGRES_POOL_SIZE", "40")),
            Timeout = 15,
            CommandTimeout = 30,
        }.ConnectionString;
    }

    private static ConfigurationOptions RedisOptions()
    {
        var full = Env("REDIS_CONNECTION_STRING", "");
        var options = full.Length > 0
            ? ConfigurationOptions.Parse(full)
            : new ConfigurationOptions
            {
                EndPoints = { { Env("REDIS_HOST", "localhost"), int.Parse(Env("REDIS_PORT", "6379")) } },
                Password = Environment.GetEnvironmentVariable("REDIS_PASSWORD"),
            };

        // A missing cache must never stop the application or make requests slow.
        options.AbortOnConnectFail = false;
        options.ConnectTimeout = 2000;
        options.AsyncTimeout = 1000;
        options.BacklogPolicy = BacklogPolicy.FailFast;
        return options;
    }
}
