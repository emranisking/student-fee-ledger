namespace StudentFeeLedger.Application;

public sealed record BranchDto(Guid Id, string Name, string ReceiptCode, DateTimeOffset CreatedAt);

public sealed record CourseDto(Guid Id, Guid ProgramId, string Name, long Fee);

public sealed record ProgramDto(Guid Id, string Name, string? Description, IReadOnlyList<CourseDto> Courses);

public sealed record StudentSummaryDto(
    Guid Id, string Name, string Mobile, Guid ProgramId, string ProgramName, Guid BranchId, string BranchName,
    long TotalPayable, long TotalPaid, long Due);

public sealed record StudentCourseDto(Guid CourseId, string CourseName, long Fee, long Discount, long Payable);

public sealed record ReversalDto(
    Guid Id, Guid PaymentId, string ReceiptNumber, long Amount, string Reason, DateTimeOffset ReversedAt,
    Guid BranchId, string BranchName, Guid StudentId, string StudentName);

public sealed record PaymentDto(
    Guid Id, Guid StudentId, string StudentName, string ReceiptNumber, Guid BranchId, string BranchName,
    long Amount, DateTimeOffset ReceivedAt, DateTimeOffset CreatedAt, ReversalDto? Reversal)
{
    public bool Reversed => Reversal is not null;
}

public sealed record StudentAccountDto(
    Guid Id, string Name, string Mobile, Guid ProgramId, string ProgramName, Guid BranchId, string BranchName,
    decimal DiscountPercent, long TotalFee, long TotalDiscount, long TotalPayable, long TotalPaid, long Due,
    DateTimeOffset CreatedAt, IReadOnlyList<StudentCourseDto> Courses, IReadOnlyList<PaymentDto> Payments,
    IReadOnlyList<ReversalDto> Reversals);

/// <summary>Due is the balance right after the request was handled.</summary>
public sealed record ReceiptDto(
    Guid Id, Guid StudentId, string ReceiptNumber, Guid BranchId, long Amount,
    DateTimeOffset ReceivedAt, DateTimeOffset CreatedAt, long Due);

public sealed record CollectionReportDto(
    Guid BranchId, string BranchName, string Date, long TotalReceived, long TotalReversed, long NetCollection,
    IReadOnlyList<PaymentDto> Payments, IReadOnlyList<ReversalDto> Reversals);

public sealed record ProgramDueDto(Guid ProgramId, string ProgramName, long StudentCount, long TotalPayable, long TotalPaid, long Due);

public sealed record BranchDueReportDto(Guid BranchId, string BranchName, long TotalDue, IReadOnlyList<ProgramDueDto> Programs);
