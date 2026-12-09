namespace StudentFeeLedger.Application.Abstractions;

/// <summary>Cache for the read-heavy catalog only. Balances and receipts are never cached.</summary>
public interface ICatalogCache
{
    Task<T> GetOrLoadAsync<T>(string name, Func<Task<T>> load, CancellationToken ct);
    Task InvalidateAsync(string name);
}
