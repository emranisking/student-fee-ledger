using StudentFeeLedger.Application.Abstractions;
using StudentFeeLedger.Domain;

namespace StudentFeeLedger.Application.Features;

public sealed class CatalogService(ILedgerStore store, ICatalogCache cache)
{
    private const string Branches = "branches";
    private const string Programs = "programs";
    private const int MaxCourses = 50;

    public Task<IReadOnlyList<BranchDto>> GetBranchesAsync(CancellationToken ct) =>
        cache.GetOrLoadAsync(Branches, () => store.GetBranchesAsync(ct), ct);

    public async Task<BranchDto> CreateBranchAsync(CreateBranchRequest request, CancellationToken ct)
    {
        var name = Text.Require(request.Name, "name", "Branch name", 100);
        var branch = await store.CreateBranchAsync(Guid.NewGuid(), name, ct);
        await cache.InvalidateAsync(Branches);
        return branch;
    }

    public Task<IReadOnlyList<ProgramDto>> GetProgramsAsync(CancellationToken ct) =>
        cache.GetOrLoadAsync(Programs, () => store.GetProgramsAsync(ct), ct);

    public async Task<ProgramDto> CreateProgramAsync(CreateProgramRequest request, CancellationToken ct)
    {
        var name = Text.Require(request.Name, "name", "Program name", 200);
        var description = string.IsNullOrWhiteSpace(request.Description)
            ? null
            : Text.Require(request.Description, "description", "Description", 1000);

        if (request.Courses is null || request.Courses.Count == 0)
            throw new ValidationException("Add at least one course to the program.", "courses");
        if (request.Courses.Count > MaxCourses)
            throw new ValidationException($"A program can have at most {MaxCourses} courses.", "courses");

        var programId = Guid.NewGuid();
        var courses = request.Courses.Select(c =>
        {
            var courseName = Text.Require(c?.Name, "courses", "Course name", 200);
            var fee = Money.RequireWhole(c?.Fee, "courses", $"Fee of {courseName}", 0, Money.MaxCourseFee);
            return new CourseDto(Guid.NewGuid(), programId, courseName, fee);
        }).ToList();

        if (courses.Select(c => c.Name).Distinct(StringComparer.OrdinalIgnoreCase).Count() != courses.Count)
            throw new ValidationException("Two courses in the same program cannot have the same name.", "courses");

        var program = new ProgramDto(programId, name, description, courses);
        await store.CreateProgramAsync(program, ct);
        await cache.InvalidateAsync(Programs);
        return program;
    }

    public async Task<CourseDto> UpdateCourseFeeAsync(Guid courseId, UpdateCourseFeeRequest request, CancellationToken ct)
    {
        var fee = Money.RequireWhole(request.Fee, "fee", "Course fee", 0, Money.MaxCourseFee);
        var course = await store.UpdateCourseFeeAsync(courseId, fee, ct)
            ?? throw new NotFoundException("This course was not found.");
        await cache.InvalidateAsync(Programs);
        return course;
    }
}
