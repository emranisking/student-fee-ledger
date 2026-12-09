namespace StudentFeeLedger.Application;

// Everything is nullable so that a missing field produces our own plain-language message.
// Money arrives as decimal so that 10.5 can be rejected with a clear explanation.

public sealed record CreateBranchRequest(string? Name);

public sealed record CreateCourseRequest(string? Name, decimal? Fee);

public sealed record CreateProgramRequest(string? Name, string? Description, IReadOnlyList<CreateCourseRequest?>? Courses);

public sealed record UpdateCourseFeeRequest(decimal? Fee);

public sealed record EnrollStudentRequest(
    string? Name, string? Mobile, Guid? ProgramId, Guid? BranchId, IReadOnlyList<Guid>? CourseIds, decimal? DiscountPercent);

public sealed record ReceivePaymentRequest(Guid? BranchId, decimal? Amount, string? ReceivedAt);

public sealed record ReversePaymentRequest(string? Reason);
