using System.Data;
using System.Data.Common;
using StudentFeeLedger.Application;
using StudentFeeLedger.Application.Abstractions;
using StudentFeeLedger.Domain;

namespace StudentFeeLedger.Infrastructure.Persistence;

public sealed class LedgerStore(DbDataSource db) : ILedgerStore
{
    private const string UniqueViolation = "23505";

    // ---------------------------------------------------------------- catalog

    public async Task<IReadOnlyList<BranchDto>> GetBranchesAsync(CancellationToken ct)
    {
        await using var connection = await db.OpenConnectionAsync(ct);
        return await connection.QueryAsync(Sql.Branches, null, ReadBranch, ct);
    }

    public async Task<BranchRef?> FindBranchAsync(Guid branchId, CancellationToken ct)
    {
        await using var connection = await db.OpenConnectionAsync(ct);
        var rows = await connection.QueryAsync(Sql.FindBranch, null,
            r => new BranchRef(r.GetGuid(0), r.GetString(1), r.GetInt32(2)), ct, ("id", branchId));
        return rows.SingleOrDefault();
    }

    public async Task<BranchDto> CreateBranchAsync(Guid id, string name, CancellationToken ct)
    {
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        await connection.ExecuteAsync(Sql.LockBranchCodes, tx, ct);

        List<BranchDto> rows;
        try
        {
            rows = await connection.QueryAsync(Sql.InsertBranch, tx, ReadBranch, ct, ("id", id), ("name", name));
        }
        catch (DbException e) when (e.SqlState == UniqueViolation)
        {
            throw new ConflictException($"A branch named \"{name}\" already exists.");
        }
        catch (DbException e) when (e.SqlState == "23514")
        {
            throw new BusinessRuleException("The maximum number of branches (999) has been reached.");
        }

        await connection.ExecuteAsync(Sql.InsertCounter, tx, ct, ("id", id));
        await tx.CommitAsync(ct);
        return rows.Single();
    }

    private static BranchDto ReadBranch(DbDataReader r) =>
        new(r.GetGuid(0), r.GetString(1), r.GetInt32(2).ToString("D3"), r.GetInstant(3));

    public async Task<IReadOnlyList<ProgramDto>> GetProgramsAsync(CancellationToken ct)
    {
        await using var connection = await db.OpenConnectionAsync(ct);
        var rows = await connection.QueryAsync(Sql.Programs, null, r => (
            ProgramId: r.GetGuid(0),
            Name: r.GetString(1),
            Description: r.IsDBNull(2) ? null : r.GetString(2),
            Course: new CourseDto(r.GetGuid(3), r.GetGuid(0), r.GetString(4), r.GetInt64(5))), ct);

        return rows.GroupBy(x => x.ProgramId)
            .Select(g => new ProgramDto(g.Key, g.First().Name, g.First().Description, g.Select(x => x.Course).ToList()))
            .ToList();
    }

    public async Task CreateProgramAsync(ProgramDto program, CancellationToken ct)
    {
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        try
        {
            await connection.ExecuteAsync(Sql.InsertProgram, tx, ct,
                ("id", program.Id), ("name", program.Name), ("description", program.Description));
        }
        catch (DbException e) when (e.SqlState == UniqueViolation)
        {
            throw new ConflictException($"A program named \"{program.Name}\" already exists.");
        }

        for (var i = 0; i < program.Courses.Count; i++)
        {
            var course = program.Courses[i];
            await connection.ExecuteAsync(Sql.InsertCourse, tx, ct,
                ("id", course.Id), ("programId", program.Id), ("name", course.Name), ("fee", course.Fee), ("position", i));
        }
        await tx.CommitAsync(ct);
    }

    public async Task<CourseDto?> UpdateCourseFeeAsync(Guid courseId, long fee, CancellationToken ct)
    {
        await using var connection = await db.OpenConnectionAsync(ct);
        var rows = await connection.QueryAsync(Sql.UpdateCourseFee, null, ReadCourse, ct, ("id", courseId), ("fee", fee));
        return rows.SingleOrDefault();
    }

    public async Task<IReadOnlyList<CourseDto>> GetProgramCoursesAsync(Guid programId, CancellationToken ct)
    {
        await using var connection = await db.OpenConnectionAsync(ct);
        return await connection.QueryAsync(Sql.ProgramCourses, null, ReadCourse, ct, ("programId", programId));
    }

    private static CourseDto ReadCourse(DbDataReader r) =>
        new(r.GetGuid(0), r.GetGuid(1), r.GetString(2), r.GetInt64(3));

    // ---------------------------------------------------------------- students

    public async Task CreateStudentAsync(NewStudent s, CancellationToken ct)
    {
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        await connection.ExecuteAsync(Sql.InsertStudent, tx, ct,
            ("id", s.Id), ("name", s.Name), ("mobile", s.Mobile), ("programId", s.ProgramId), ("branchId", s.BranchId),
            ("percent", s.DiscountPercent), ("totalFee", s.TotalFee), ("totalDiscount", s.TotalDiscount),
            ("totalPayable", s.TotalPayable));

        for (var i = 0; i < s.Courses.Count; i++)
        {
            var c = s.Courses[i];
            await connection.ExecuteAsync(Sql.InsertStudentCourse, tx, ct,
                ("studentId", s.Id), ("courseId", c.CourseId), ("courseName", c.CourseName), ("fee", c.Fee),
                ("discount", c.Discount), ("payable", c.Payable), ("position", i));
        }
        await tx.CommitAsync(ct);
    }

    public async Task<IReadOnlyList<StudentSummaryDto>> GetStudentsAsync(string? search, CancellationToken ct)
    {
        var term = search?.Trim() ?? "";
        var looksLikeMobile = term.Length > 0 && term.All(c => char.IsAsciiDigit(c) || c is '+' or '-' or ' ');
        var mobilePattern = looksLikeMobile ? Contains(Text.NormalizeMobile(term)) : "";

        await using var connection = await db.OpenConnectionAsync(ct);
        return await connection.QueryAsync(Sql.Students, null, r =>
        {
            var payable = r.GetInt64(7);
            var paid = r.GetInt64(8);
            return new StudentSummaryDto(r.GetGuid(0), r.GetString(1), r.GetString(2), r.GetGuid(3), r.GetString(4),
                r.GetGuid(5), r.GetString(6), payable, paid, payable - paid);
        }, ct, ("search", term), ("namePattern", Contains(term)), ("mobilePattern", mobilePattern));
    }

    private static string Contains(string term) =>
        "%" + term.Replace(@"\", @"\\").Replace("%", @"\%").Replace("_", @"\_") + "%";

    public async Task<StudentAccountDto?> GetStudentAccountAsync(Guid studentId, CancellationToken ct)
    {
        await using var connection = await db.OpenConnectionAsync(ct);
        // One snapshot for all three queries, so totals always agree with the lists.
        await using var tx = await connection.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);

        var header = (await connection.QueryAsync(Sql.Student, tx, r => new StudentAccountDto(
            r.GetGuid(0), r.GetString(1), r.GetString(2), r.GetGuid(3), r.GetString(4), r.GetGuid(5), r.GetString(6),
            r.GetDecimal(7), r.GetInt64(8), r.GetInt64(9), r.GetInt64(10), 0, 0, r.GetInstant(11), [], [], []),
            ct, ("id", studentId))).SingleOrDefault();
        if (header is null) return null;

        var courses = await connection.QueryAsync(Sql.StudentCourses, tx, r =>
            new StudentCourseDto(r.GetGuid(0), r.GetString(1), r.GetInt64(2), r.GetInt64(3), r.GetInt64(4)),
            ct, ("id", studentId));
        var payments = await connection.QueryAsync(Sql.StudentPayments, tx, ReadPayment, ct, ("id", studentId));

        var paid = payments.Where(p => !p.Reversed).Sum(p => p.Amount);
        return header with
        {
            TotalPaid = paid,
            Due = header.TotalPayable - paid,
            Courses = courses,
            Payments = payments,
            Reversals = payments.Where(p => p.Reversal is not null).Select(p => p.Reversal!)
                .OrderBy(r => r.ReversedAt).ToList(),
        };
    }

    private static PaymentDto ReadPayment(DbDataReader r)
    {
        var id = r.GetGuid(0);
        var studentId = r.GetGuid(1);
        var studentName = r.GetString(2);
        var receipt = r.GetString(3);
        var branchId = r.GetGuid(4);
        var branchName = r.GetString(5);
        var amount = r.GetInt64(6);
        var reversal = r.IsDBNull(9)
            ? null
            : new ReversalDto(r.GetGuid(9), id, receipt, amount, r.GetString(10), r.GetInstant(11),
                branchId, branchName, studentId, studentName);
        return new PaymentDto(id, studentId, studentName, receipt, branchId, branchName, amount,
            r.GetInstant(7), r.GetInstant(8), reversal);
    }

    private static ReversalDto ReadReversal(DbDataReader r) =>
        new(r.GetGuid(0), r.GetGuid(1), r.GetString(2), r.GetInt64(3), r.GetString(4), r.GetInstant(5),
            r.GetGuid(6), r.GetString(7), r.GetGuid(8), r.GetString(9));

    // ---------------------------------------------------------------- money operations

    public async Task<Guid?> FindPaymentStudentAsync(Guid paymentId, CancellationToken ct)
    {
        await using var connection = await db.OpenConnectionAsync(ct);
        var rows = await connection.QueryAsync(Sql.FindPaymentStudent, null, r => r.GetGuid(0), ct, ("id", paymentId));
        return rows.Count == 0 ? null : rows[0];
    }

    public async Task<ILedgerTransaction> BeginTransactionAsync(CancellationToken ct)
    {
        var connection = await db.OpenConnectionAsync(ct);
        try
        {
            var tx = await connection.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
            return new Transaction(connection, tx);
        }
        catch
        {
            await connection.DisposeAsync();
            throw;
        }
    }

    private sealed class Transaction(DbConnection connection, DbTransaction tx) : ILedgerTransaction
    {
        private async Task<T?> SingleAsync<T>(string sql, Func<DbDataReader, T> map, CancellationToken ct,
            params (string, object?)[] parameters)
        {
            var rows = await connection.QueryAsync(sql, tx, map, ct, parameters);
            return rows.Count == 0 ? default : rows[0];
        }

        public Task<long?> LockStudentAsync(Guid studentId, CancellationToken ct) =>
            SingleAsync(Sql.LockStudent, r => (long?)r.GetInt64(0), ct, ("id", studentId));

        public Task<long> GetPaidAsync(Guid studentId, CancellationToken ct) =>
            SingleAsync(Sql.PaidByStudent, r => r.GetInt64(0), ct, ("id", studentId));

        public Task<DateTimeOffset> GetNowAsync(CancellationToken ct) =>
            SingleAsync(Sql.Now, r => r.GetInstant(0), ct);

        public Task<StoredPayment?> FindByIdempotencyKeyAsync(string key, CancellationToken ct) =>
            SingleAsync<StoredPayment?>(Sql.FindByIdempotencyKey, r => new StoredPayment(
                r.GetGuid(0), r.GetGuid(1), r.GetGuid(2), r.GetString(3), r.GetInt64(4), r.GetInstant(5), r.GetInstant(6)),
                ct, ("key", key));

        public Task<int> NextReceiptSequenceAsync(Guid branchId, CancellationToken ct) =>
            SingleAsync(Sql.NextReceiptSequence, r => r.GetInt32(0), ct, ("branchId", branchId));

        public async Task<DateTimeOffset> InsertPaymentAsync(NewPayment p, CancellationToken ct)
        {
            try
            {
                return await SingleAsync(Sql.InsertPayment, r => r.GetInstant(0), ct,
                    ("id", p.Id), ("studentId", p.StudentId), ("branchId", p.BranchId), ("sequence", p.ReceiptSequence),
                    ("receiptNumber", p.ReceiptNumber), ("amount", p.Amount), ("receivedAt", p.ReceivedAt),
                    ("key", p.IdempotencyKey));
            }
            catch (DbException e) when (e.SqlState == UniqueViolation && e.Message.Contains("payments_idempotency_key"))
            {
                throw new ConflictException("This request key was already used for a different payment. Please reload the page.");
            }
        }

        public Task<bool> IsReversedAsync(Guid paymentId, CancellationToken ct) =>
            SingleAsync(Sql.IsReversed, r => r.GetBoolean(0), ct, ("id", paymentId));

        public async Task<ReversalDto> InsertReversalAsync(Guid id, Guid paymentId, string reason, CancellationToken ct)
        {
            try
            {
                await connection.ExecuteAsync(Sql.InsertReversal, tx, ct,
                    ("id", id), ("paymentId", paymentId), ("reason", reason));
            }
            catch (DbException e) when (e.SqlState == UniqueViolation)
            {
                throw new ConflictException("This payment has already been reversed.");
            }
            return (await SingleAsync(Sql.Reversal, ReadReversal, ct, ("id", id)))!;
        }

        public Task CommitAsync(CancellationToken ct) => tx.CommitAsync(ct);

        public async ValueTask DisposeAsync()
        {
            // Disposing an uncommitted transaction rolls it back.
            await tx.DisposeAsync();
            await connection.DisposeAsync();
        }
    }

    // ---------------------------------------------------------------- reports

    public async Task<CollectionReportDto> GetCollectionsAsync(
        BranchRef branch, DateOnly date, DateTimeOffset from, DateTimeOffset to, CancellationToken ct)
    {
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);
        (string, object?)[] range = [("branchId", branch.Id), ("from", from), ("to", to)];

        var payments = await connection.QueryAsync(Sql.CollectionPayments, tx, ReadPayment, ct, range);
        var reversals = await connection.QueryAsync(Sql.CollectionReversals, tx, ReadReversal, ct, range);

        // Later reversals deliberately do not reduce this day's "received" figure.
        var received = payments.Sum(p => p.Amount);
        var reversed = reversals.Sum(r => r.Amount);
        return new CollectionReportDto(branch.Id, branch.Name, date.ToString("yyyy-MM-dd"),
            received, reversed, received - reversed, payments, reversals);
    }

    public async Task<BranchDueReportDto> GetBranchDuesAsync(BranchRef branch, CancellationToken ct)
    {
        await using var connection = await db.OpenConnectionAsync(ct);
        var programs = await connection.QueryAsync(Sql.BranchDues, null, r =>
        {
            var payable = r.GetInt64(3);
            var paid = r.GetInt64(4);
            return new ProgramDueDto(r.GetGuid(0), r.GetString(1), r.GetInt64(2), payable, paid, payable - paid);
        }, ct, ("branchId", branch.Id));
        return new BranchDueReportDto(branch.Id, branch.Name, programs.Sum(p => p.Due), programs);
    }
}
