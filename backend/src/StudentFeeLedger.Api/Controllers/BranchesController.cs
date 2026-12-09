using Microsoft.AspNetCore.Mvc;
using StudentFeeLedger.Application;
using StudentFeeLedger.Application.Features;

namespace StudentFeeLedger.Api.Controllers;

[ApiController]
[Route("branches")]
public sealed class BranchesController(CatalogService catalog, ReportService reports) : ControllerBase
{
    [HttpPost]
    public async Task<ActionResult<BranchDto>> Create(CreateBranchRequest request, CancellationToken ct) =>
        StatusCode(StatusCodes.Status201Created, await catalog.CreateBranchAsync(request, ct));

    [HttpGet]
    public Task<IReadOnlyList<BranchDto>> GetAll(CancellationToken ct) => catalog.GetBranchesAsync(ct);

    [HttpGet("{branchId:guid}/collections")]
    public Task<CollectionReportDto> Collections(Guid branchId, [FromQuery] string? date, CancellationToken ct) =>
        reports.GetCollectionsAsync(branchId, date, ct);

    [HttpGet("{branchId:guid}/dues")]
    public Task<BranchDueReportDto> Dues(Guid branchId, CancellationToken ct) => reports.GetBranchDuesAsync(branchId, ct);
}
