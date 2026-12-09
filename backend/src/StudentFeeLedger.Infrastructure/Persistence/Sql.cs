namespace StudentFeeLedger.Infrastructure.Persistence;

/// <summary>Every statement the application runs, in one place so it can be reviewed.</summary>
internal static class Sql
{
    // ---- branches and catalog ----
    public const string Branches = "SELECT id, name, code, created_at FROM branches ORDER BY code";
    public const string FindBranch = "SELECT id, name, code FROM branches WHERE id = @id";

    // Serialises branch creation so two admins cannot pick the same code.
    public const string LockBranchCodes = "SELECT pg_advisory_xact_lock(7310001)";
    public const string InsertBranch = """
        INSERT INTO branches (id, name, code)
        SELECT @id, @name, COALESCE(MAX(code), 0) + 1 FROM branches
        RETURNING id, name, code, created_at
        """;
    public const string InsertCounter = "INSERT INTO branch_receipt_counters (branch_id) VALUES (@id)";

    public const string Programs = """
        SELECT p.id, p.name, p.description, c.id, c.name, c.fee
        FROM programs p
        JOIN courses c ON c.program_id = p.id
        ORDER BY p.created_at, p.id, c.position
        """;
    public const string InsertProgram = "INSERT INTO programs (id, name, description) VALUES (@id, @name, @description)";
    public const string InsertCourse = """
        INSERT INTO courses (id, program_id, name, fee, position)
        VALUES (@id, @programId, @name, @fee, @position)
        """;
    public const string UpdateCourseFee = """
        UPDATE courses SET fee = @fee, updated_at = clock_timestamp()
        WHERE id = @id
        RETURNING id, program_id, name, fee
        """;
    public const string ProgramCourses = "SELECT id, program_id, name, fee FROM courses WHERE program_id = @programId ORDER BY position";

    // ---- students ----
    public const string InsertStudent = """
        INSERT INTO students (id, name, mobile, program_id, enrollment_branch_id, discount_percent,
                              total_fee, total_discount, total_payable)
        VALUES (@id, @name, @mobile, @programId, @branchId, @percent, @totalFee, @totalDiscount, @totalPayable)
        """;
    public const string InsertStudentCourse = """
        INSERT INTO student_courses (student_id, course_id, course_name, fee, discount, payable, position)
        VALUES (@studentId, @courseId, @courseName, @fee, @discount, @payable, @position)
        """;

    private const string PaidPerStudent = """
        LEFT JOIN (
            SELECT pm.student_id, SUM(pm.amount)::bigint AS paid
            FROM payments pm
            WHERE NOT EXISTS (SELECT 1 FROM payment_reversals r WHERE r.payment_id = pm.id)
            GROUP BY pm.student_id
        ) t ON t.student_id = s.id
        """;

    public const string Students = $"""
        SELECT s.id, s.name, s.mobile, s.program_id, p.name, s.enrollment_branch_id, b.name,
               s.total_payable, COALESCE(t.paid, 0)::bigint
        FROM students s
        JOIN programs p ON p.id = s.program_id
        JOIN branches b ON b.id = s.enrollment_branch_id
        {PaidPerStudent}
        WHERE @search = ''
           OR s.name ILIKE @namePattern
           OR (@mobilePattern <> '' AND s.mobile LIKE @mobilePattern)
        ORDER BY s.created_at DESC, s.id
        """;

    public const string Student = """
        SELECT s.id, s.name, s.mobile, s.program_id, p.name, s.enrollment_branch_id, b.name,
               s.discount_percent, s.total_fee, s.total_discount, s.total_payable, s.created_at
        FROM students s
        JOIN programs p ON p.id = s.program_id
        JOIN branches b ON b.id = s.enrollment_branch_id
        WHERE s.id = @id
        """;
    public const string StudentCourses = """
        SELECT course_id, course_name, fee, discount, payable
        FROM student_courses WHERE student_id = @id ORDER BY position
        """;

    // ---- payments ----
    // Column order is shared by every query that returns payments (see ReadPayment).
    private const string PaymentColumns = """
        SELECT pm.id, pm.student_id, s.name, pm.receipt_number, pm.branch_id, b.name,
               pm.amount, pm.received_at, pm.created_at, r.id, r.reason, r.reversed_at
        FROM payments pm
        JOIN students s ON s.id = pm.student_id
        JOIN branches b ON b.id = pm.branch_id
        LEFT JOIN payment_reversals r ON r.payment_id = pm.id
        """;

    public const string StudentPayments = $"""
        {PaymentColumns}
        WHERE pm.student_id = @id
        ORDER BY pm.received_at, pm.created_at
        """;

    public const string FindPaymentStudent = "SELECT student_id FROM payments WHERE id = @id";
    public const string LockStudent = "SELECT total_payable FROM students WHERE id = @id FOR UPDATE";

    // Runs as its own statement AFTER the lock, so it sees every payment committed before us.
    public const string PaidByStudent = """
        SELECT COALESCE(SUM(pm.amount), 0)::bigint
        FROM payments pm
        WHERE pm.student_id = @id
          AND NOT EXISTS (SELECT 1 FROM payment_reversals r WHERE r.payment_id = pm.id)
        """;
    public const string Now = "SELECT clock_timestamp()";
    public const string FindByIdempotencyKey = """
        SELECT id, student_id, branch_id, receipt_number, amount, received_at, created_at
        FROM payments WHERE idempotency_key = @key
        """;

    // A table row, not a sequence: if the transaction rolls back, so does the increment.
    public const string NextReceiptSequence = """
        UPDATE branch_receipt_counters SET last_number = last_number + 1
        WHERE branch_id = @branchId
        RETURNING last_number
        """;
    public const string InsertPayment = """
        INSERT INTO payments (id, student_id, branch_id, receipt_sequence, receipt_number, amount,
                              received_at, idempotency_key)
        VALUES (@id, @studentId, @branchId, @sequence, @receiptNumber, @amount, @receivedAt, @key)
        RETURNING created_at
        """;
    public const string IsReversed = "SELECT EXISTS (SELECT 1 FROM payment_reversals WHERE payment_id = @id)";
    public const string InsertReversal = "INSERT INTO payment_reversals (id, payment_id, reason) VALUES (@id, @paymentId, @reason)";

    private const string ReversalColumns = """
        SELECT r.id, pm.id, pm.receipt_number, pm.amount, r.reason, r.reversed_at,
               pm.branch_id, b.name, pm.student_id, s.name
        FROM payment_reversals r
        JOIN payments pm ON pm.id = r.payment_id
        JOIN students s ON s.id = pm.student_id
        JOIN branches b ON b.id = pm.branch_id
        """;
    public const string Reversal = $"""
        {ReversalColumns}
        WHERE r.id = @id
        """;

    // ---- reports ----
    public const string CollectionPayments = $"""
        {PaymentColumns}
        WHERE pm.branch_id = @branchId AND pm.received_at >= @from AND pm.received_at < @to
        ORDER BY pm.received_at, pm.receipt_number
        """;

    // Dated by when the reversal happened, attributed to the original payment's branch.
    public const string CollectionReversals = $"""
        {ReversalColumns}
        WHERE pm.branch_id = @branchId AND r.reversed_at >= @from AND r.reversed_at < @to
        ORDER BY r.reversed_at
        """;

    public const string BranchDues = $"""
        SELECT p.id, p.name, COUNT(*)::bigint, SUM(s.total_payable)::bigint,
               SUM(COALESCE(t.paid, 0))::bigint
        FROM students s
        JOIN programs p ON p.id = s.program_id
        {PaidPerStudent}
        WHERE s.enrollment_branch_id = @branchId
        GROUP BY p.id, p.name
        ORDER BY p.name
        """;
}
