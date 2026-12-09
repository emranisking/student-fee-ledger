namespace StudentFeeLedger.Application.Abstractions;

public sealed record BranchRef(Guid Id, string Name, int Code);

public sealed record NewStudentCourse(Guid CourseId, string CourseName, long Fee, long Discount, long Payable);

public sealed record NewStudent(
    Guid Id, string Name, string Mobile, Guid ProgramId, Guid BranchId, decimal DiscountPercent,
    long TotalFee, long TotalDiscount, long TotalPayable, IReadOnlyList<NewStudentCourse> Courses);

public sealed record NewPayment(
    Guid Id, Guid StudentId, Guid BranchId, int ReceiptSequence, string ReceiptNumber, long Amount,
    DateTimeOffset ReceivedAt, string? IdempotencyKey);

public sealed record StoredPayment(
    Guid Id, Guid StudentId, Guid BranchId, string ReceiptNumber, long Amount,
    DateTimeOffset ReceivedAt, DateTimeOffset CreatedAt);

public interface ILedgerStore
{
    Task<IReadOnlyList<BranchDto>> GetBranchesAsync(CancellationToken ct);
    Task<BranchRef?> FindBranchAsync(Guid branchId, CancellationToken ct);
    Task<BranchDto> CreateBranchAsync(Guid id, string name, CancellationToken ct);

    Task<IReadOnlyList<ProgramDto>> GetProgramsAsync(CancellationToken ct);
    Task CreateProgramAsync(ProgramDto program, CancellationToken ct);
    Task<CourseDto?> UpdateCourseFeeAsync(Guid courseId, long fee, CancellationToken ct);
    /// <summary>Always reads the database: enrollment must never price from a cache.</summary>
    Task<IReadOnlyList<CourseDto>> GetProgramCoursesAsync(Guid programId, CancellationToken ct);

    Task CreateStudentAsync(NewStudent student, CancellationToken ct);
    Task<IReadOnlyList<StudentSummaryDto>> GetStudentsAsync(string? search, CancellationToken ct);
    Task<StudentAccountDto?> GetStudentAccountAsync(Guid studentId, CancellationToken ct);

    Task<Guid?> FindPaymentStudentAsync(Guid paymentId, CancellationToken ct);
    Task<ILedgerTransaction> BeginTransactionAsync(CancellationToken ct);

    Task<CollectionReportDto> GetCollectionsAsync(BranchRef branch, DateOnly date, DateTimeOffset from, DateTimeOffset to, CancellationToken ct);
    Task<BranchDueReportDto> GetBranchDuesAsync(BranchRef branch, CancellationToken ct);
}

/// <summary>
/// One database transaction for a money operation. Disposing without committing rolls
/// everything back, including any receipt number that was taken.
/// </summary>
public interface ILedgerTransaction : IAsyncDisposable
{
    /// <summary>Row-locks the student until the transaction ends. Returns total payable, or null if unknown.</summary>
    Task<long?> LockStudentAsync(Guid studentId, CancellationToken ct);
    Task<long> GetPaidAsync(Guid studentId, CancellationToken ct);
    /// <summary>The database clock, shared by every application instance.</summary>
    Task<DateTimeOffset> GetNowAsync(CancellationToken ct);
    Task<StoredPayment?> FindByIdempotencyKeyAsync(string key, CancellationToken ct);
    /// <summary>Increments the branch counter and keeps it locked until the transaction ends.</summary>
    Task<int> NextReceiptSequenceAsync(Guid branchId, CancellationToken ct);
    Task<DateTimeOffset> InsertPaymentAsync(NewPayment payment, CancellationToken ct);
    Task<bool> IsReversedAsync(Guid paymentId, CancellationToken ct);
    Task<ReversalDto> InsertReversalAsync(Guid id, Guid paymentId, string reason, CancellationToken ct);
    Task CommitAsync(CancellationToken ct);
}
