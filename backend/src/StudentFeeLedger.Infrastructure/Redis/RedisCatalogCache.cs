using System.Text.Json;
using Microsoft.Extensions.Logging;
using StackExchange.Redis;
using StudentFeeLedger.Application.Abstractions;

namespace StudentFeeLedger.Infrastructure.Redis;

/// <summary>
/// Versioned cache-aside. A write bumps the version, so a slow reader that loaded old data
/// can only store it under the old version, which nobody reads any more.
/// If Redis is down the application keeps working straight from PostgreSQL.
/// </summary>
public sealed class RedisCatalogCache(IConnectionMultiplexer redis, ILogger<RedisCatalogCache> logger) : ICatalogCache
{
    private static readonly TimeSpan Lifetime = TimeSpan.FromSeconds(60);
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public async Task<T> GetOrLoadAsync<T>(string name, Func<Task<T>> load, CancellationToken ct)
    {
        string? key = null;
        try
        {
            var db = redis.GetDatabase();
            var version = await db.StringGetAsync(VersionKey(name));
            key = $"ledger:{name}:v{(version.HasValue ? version.ToString() : "0")}";
            var cached = await db.StringGetAsync(key);
            if (cached.HasValue)
                return JsonSerializer.Deserialize<T>(cached.ToString(), Json)!;
        }
        catch (Exception e) when (e is RedisException or TimeoutException or JsonException)
        {
            logger.LogWarning("Cache read failed, using the database: {Message}", e.Message);
        }

        var value = await load();

        if (key is not null)
        {
            try
            {
                await redis.GetDatabase().StringSetAsync(key, JsonSerializer.Serialize(value, Json), Lifetime);
            }
            catch (Exception e) when (e is RedisException or TimeoutException)
            {
                logger.LogWarning("Cache write failed: {Message}", e.Message);
            }
        }
        return value;
    }

    public async Task InvalidateAsync(string name)
    {
        try
        {
            await redis.GetDatabase().StringIncrementAsync(VersionKey(name));
        }
        catch (Exception e) when (e is RedisException or TimeoutException)
        {
            // The database change is already committed; the short lifetime bounds the staleness.
            logger.LogWarning("Cache invalidation failed for {Name}: {Message}", name, e.Message);
        }
    }

    private static string VersionKey(string name) => $"ledger:{name}:version";
}
