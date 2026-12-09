using StudentFeeLedger.Application.Abstractions;
using StudentFeeLedger.Domain;

namespace StudentFeeLedger.Application.Features;

public sealed class StudentService(ILedgerStore store)
{
    public async Task<StudentAccountDto> EnrollAsync(EnrollStudentRequest request, CancellationToken ct)
    {
        var name = Text.Require(request.Name, "name", "Student name", 200);
        var mobile = Text.RequireMobile(request.Mobile);
        var percent = Discount.RequireValidPercent(request.DiscountPercent);
        var programId = request.ProgramId ?? throw new ValidationException("Select a program.", "programId");
        var branchId = request.BranchId ?? throw new ValidationException("Select your branch first.", "branchId");

        if (request.CourseIds is null || request.CourseIds.Count == 0)
            throw new ValidationException("Select at least one course.", "courseIds");
        if (request.CourseIds.Distinct().Count() != request.CourseIds.Count)
            throw new ValidationException("The same course was selected more than once.", "courseIds");

        if (await store.FindBranchAsync(branchId, ct) is null)
            throw new ValidationException("The selected branch does not exist.", "branchId");

        var programCourses = await store.GetProgramCoursesAsync(programId, ct);
        if (programCourses.Count == 0)
            throw new ValidationException("The selected program does not exist.", "programId");

        var selected = programCourses.Where(c => request.CourseIds.Contains(c.Id)).ToList();
        if (selected.Count != request.CourseIds.Count)
            throw new ValidationException("Every selected course must belong to the selected program.", "courseIds");

        var breakdown = Discount.Calculate(selected.Select(c => c.Fee).ToList(), percent);
        var student = new NewStudent(
            Guid.NewGuid(), name, mobile, programId, branchId, percent,
            breakdown.TotalFee, breakdown.TotalDiscount, breakdown.TotalPayable,
            selected.Select((c, i) => new NewStudentCourse(
                c.Id, c.Name, c.Fee, breakdown.Courses[i].Discount, breakdown.Courses[i].Payable)).ToList());

        await store.CreateStudentAsync(student, ct);
        return await GetAccountAsync(student.Id, ct);
    }

    public Task<IReadOnlyList<StudentSummaryDto>> GetAllAsync(string? search, CancellationToken ct) =>
        store.GetStudentsAsync(search, ct);

    public async Task<StudentAccountDto> GetAccountAsync(Guid studentId, CancellationToken ct) =>
        await store.GetStudentAccountAsync(studentId, ct)
            ?? throw new NotFoundException("This student was not found.");
}
