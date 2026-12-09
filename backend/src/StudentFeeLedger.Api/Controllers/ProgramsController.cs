using Microsoft.AspNetCore.Mvc;
using StudentFeeLedger.Application;
using StudentFeeLedger.Application.Features;

namespace StudentFeeLedger.Api.Controllers;

[ApiController]
public sealed class ProgramsController(CatalogService catalog) : ControllerBase
{
    [HttpPost("programs")]
    public async Task<ActionResult<ProgramDto>> Create(CreateProgramRequest request, CancellationToken ct) =>
        StatusCode(StatusCodes.Status201Created, await catalog.CreateProgramAsync(request, ct));

    [HttpGet("programs")]
    public Task<IReadOnlyList<ProgramDto>> GetAll(CancellationToken ct) => catalog.GetProgramsAsync(ct);

    [HttpPatch("courses/{courseId:guid}")]
    public Task<CourseDto> UpdateFee(Guid courseId, UpdateCourseFeeRequest request, CancellationToken ct) =>
        catalog.UpdateCourseFeeAsync(courseId, request, ct);
}
