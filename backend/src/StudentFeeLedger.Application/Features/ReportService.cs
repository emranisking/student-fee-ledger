using StudentFeeLedger.Application.Abstractions;
using StudentFeeLedger.Domain;

namespace StudentFeeLedger.Application.Features;

public sealed class ReportService(ILedgerStore store)
{
    public async Task<CollectionReportDto> GetCollectionsAsync(Guid branchId, string? date, CancellationToken ct)
    {
        var day = DhakaTime.ParseDate(date);
        var branch = await RequireBranchAsync(branchId, ct);
        var (from, to) = DhakaTime.DayRange(day);
        return await store.GetCollectionsAsync(branch, day, from, to, ct);
    }

    public async Task<BranchDueReportDto> GetBranchDuesAsync(Guid branchId, CancellationToken ct) =>
        await store.GetBranchDuesAsync(await RequireBranchAsync(branchId, ct), ct);

    private async Task<BranchRef> RequireBranchAsync(Guid branchId, CancellationToken ct) =>
        await store.FindBranchAsync(branchId, ct) ?? throw new NotFoundException("This branch was not found.");
}
