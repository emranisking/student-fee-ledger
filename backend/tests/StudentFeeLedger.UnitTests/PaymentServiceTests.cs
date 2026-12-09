using StudentFeeLedger.Application;
using StudentFeeLedger.Application.Abstractions;
using StudentFeeLedger.Application.Features;
using StudentFeeLedger.Domain;
using Xunit;

namespace StudentFeeLedger.UnitTests;

public class PaymentServiceTests
{
    private readonly FakeStore store = new();
    private readonly PaymentService service;
    private readonly Guid studentId = Guid.NewGuid();

    public PaymentServiceTests()
    {
        service = new PaymentService(store);
        store.Payable[studentId] = 5000;
    }

    private Task<PaymentResult> Pay(long amount, string? receivedAt = null, string? key = null) =>
        service.ReceiveAsync(studentId, new ReceivePaymentRequest(store.Branch.Id, amount, receivedAt), key, default);

    [Fact]
    public async Task First_receipt_is_the_branch_code_and_sequence_one()
    {
        var result = await Pay(1000);
        Assert.Equal("0070000001", result.Receipt.ReceiptNumber);
        Assert.Equal(4000, result.Receipt.Due);
    }

    [Fact]
    public async Task Paying_exactly_the_due_works_and_one_more_taka_does_not()
    {
        await Pay(4000);
        await Pay(1000);
        var ex = await Assert.ThrowsAsync<BusinessRuleException>(() => Pay(1));
        Assert.Contains("nothing left", ex.Message);
    }

    [Fact]
    public async Task Overpayment_is_rejected_and_the_receipt_counter_does_not_advance()
    {
        await Pay(4000);
        await Assert.ThrowsAsync<BusinessRuleException>(() => Pay(1001));
        var next = await Pay(1000);
        Assert.Equal("0070000002", next.Receipt.ReceiptNumber); // no gap
    }

    [Fact]
    public async Task A_failure_while_saving_rolls_back_the_receipt_number()
    {
        store.FailNextInsert = true;
        await Assert.ThrowsAsync<InvalidOperationException>(() => Pay(1000));
        Assert.Equal(0, store.Counter);
        var next = await Pay(1000);
        Assert.Equal("0070000001", next.Receipt.ReceiptNumber);
    }

    [Fact]
    public async Task Future_received_time_is_rejected_without_taking_a_receipt_number()
    {
        var future = store.Now.AddHours(1).ToString("yyyy-MM-ddTHH:mm:ssZ");
        await Assert.ThrowsAsync<ValidationException>(() => Pay(100, future));
        Assert.Equal(0, store.Counter);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-10)]
    public async Task Zero_and_negative_amounts_are_rejected(long amount) =>
        await Assert.ThrowsAsync<ValidationException>(() => Pay(amount));

    [Fact]
    public async Task Fractional_amounts_are_rejected() =>
        await Assert.ThrowsAsync<ValidationException>(() =>
            service.ReceiveAsync(studentId, new ReceivePaymentRequest(store.Branch.Id, 10.5m, null), null, default));

    [Fact]
    public async Task Unknown_student_is_not_found() =>
        await Assert.ThrowsAsync<NotFoundException>(() =>
            service.ReceiveAsync(Guid.NewGuid(), new ReceivePaymentRequest(store.Branch.Id, 10, null), null, default));

    [Fact]
    public async Task Repeating_a_request_key_returns_the_first_receipt()
    {
        var first = await Pay(1000, key: "abc");
        var again = await Pay(1000, key: "abc");
        Assert.True(again.Replayed);
        Assert.Equal(first.Receipt.ReceiptNumber, again.Receipt.ReceiptNumber);
        Assert.Single(store.Payments);
    }

    [Fact]
    public async Task Reusing_a_request_key_for_a_different_amount_is_a_conflict()
    {
        await Pay(1000, key: "abc");
        await Assert.ThrowsAsync<ConflictException>(() => Pay(2000, key: "abc"));
    }

    [Fact]
    public async Task Reversal_frees_the_amount_and_the_receipt_number_is_not_reused()
    {
        var paid = await Pay(5000);
        await Assert.ThrowsAsync<BusinessRuleException>(() => Pay(1));

        await service.ReverseAsync(paid.Receipt.Id, new ReversePaymentRequest("Wrong student"), default);

        var again = await Pay(5000);
        Assert.Equal("0070000002", again.Receipt.ReceiptNumber);
    }

    [Fact]
    public async Task Reversing_twice_is_a_conflict()
    {
        var paid = await Pay(1000);
        await service.ReverseAsync(paid.Receipt.Id, new ReversePaymentRequest("Typo"), default);
        await Assert.ThrowsAsync<ConflictException>(() =>
            service.ReverseAsync(paid.Receipt.Id, new ReversePaymentRequest("Typo again"), default));
    }

    [Fact]
    public async Task Reversal_needs_a_reason_and_an_existing_payment()
    {
        var paid = await Pay(1000);
        await Assert.ThrowsAsync<ValidationException>(() =>
            service.ReverseAsync(paid.Receipt.Id, new ReversePaymentRequest("   "), default));
        await Assert.ThrowsAsync<NotFoundException>(() =>
            service.ReverseAsync(Guid.NewGuid(), new ReversePaymentRequest("x"), default));
    }

    /// <summary>Minimal in-memory store. Writes become visible only on commit, like a real transaction.</summary>
    private sealed class FakeStore : ILedgerStore
    {
        public BranchRef Branch { get; } = new(Guid.NewGuid(), "Test", 7);
        public Dictionary<Guid, long> Payable { get; } = new();
        public List<NewPayment> Payments { get; } = new();
        public HashSet<Guid> Reversed { get; } = new();
        public int Counter { get; set; }
        public bool FailNextInsert { get; set; }
        public DateTimeOffset Now { get; } = DateTimeOffset.UtcNow;

        public Task<BranchRef?> FindBranchAsync(Guid id, CancellationToken ct) =>
            Task.FromResult<BranchRef?>(id == Branch.Id ? Branch : null);
        public Task<Guid?> FindPaymentStudentAsync(Guid paymentId, CancellationToken ct) =>
            Task.FromResult(Payments.Where(p => p.Id == paymentId).Select(p => (Guid?)p.StudentId).FirstOrDefault());
        public Task<ILedgerTransaction> BeginTransactionAsync(CancellationToken ct) => Task.FromResult<ILedgerTransaction>(new Tx(this));

        private sealed class Tx(FakeStore s) : ILedgerTransaction
        {
            private int? pendingCounter;
            private NewPayment? pendingPayment;
            private Guid? pendingReversal;

            public Task<long?> LockStudentAsync(Guid id, CancellationToken ct) =>
                Task.FromResult(s.Payable.TryGetValue(id, out var p) ? (long?)p : null);
            public Task<long> GetPaidAsync(Guid id, CancellationToken ct) =>
                Task.FromResult(s.Payments.Where(p => p.StudentId == id && !s.Reversed.Contains(p.Id)).Sum(p => p.Amount));
            public Task<DateTimeOffset> GetNowAsync(CancellationToken ct) => Task.FromResult(s.Now);
            public Task<StoredPayment?> FindByIdempotencyKeyAsync(string key, CancellationToken ct) =>
                Task.FromResult(s.Payments.Where(p => p.IdempotencyKey == key)
                    .Select(p => new StoredPayment(p.Id, p.StudentId, p.BranchId, p.ReceiptNumber, p.Amount, p.ReceivedAt, s.Now))
                    .FirstOrDefault());
            public Task<int> NextReceiptSequenceAsync(Guid branchId, CancellationToken ct)
            {
                pendingCounter = s.Counter + 1;
                return Task.FromResult(pendingCounter.Value);
            }
            public Task<DateTimeOffset> InsertPaymentAsync(NewPayment p, CancellationToken ct)
            {
                if (s.FailNextInsert) { s.FailNextInsert = false; throw new InvalidOperationException("boom"); }
                pendingPayment = p;
                return Task.FromResult(s.Now);
            }
            public Task<bool> IsReversedAsync(Guid paymentId, CancellationToken ct) => Task.FromResult(s.Reversed.Contains(paymentId));
            public Task<ReversalDto> InsertReversalAsync(Guid id, Guid paymentId, string reason, CancellationToken ct)
            {
                pendingReversal = paymentId;
                var p = s.Payments.Single(x => x.Id == paymentId);
                return Task.FromResult(new ReversalDto(id, paymentId, p.ReceiptNumber, p.Amount, reason, s.Now,
                    p.BranchId, "Test", p.StudentId, "Student"));
            }
            public Task CommitAsync(CancellationToken ct)
            {
                if (pendingCounter is { } c) s.Counter = c;
                if (pendingPayment is not null) s.Payments.Add(pendingPayment);
                if (pendingReversal is { } r) s.Reversed.Add(r);
                return Task.CompletedTask;
            }
            public ValueTask DisposeAsync() => ValueTask.CompletedTask; // uncommitted changes are simply dropped
        }

        public Task<IReadOnlyList<BranchDto>> GetBranchesAsync(CancellationToken ct) => throw new NotSupportedException();
        public Task<BranchDto> CreateBranchAsync(Guid id, string name, CancellationToken ct) => throw new NotSupportedException();
        public Task<IReadOnlyList<ProgramDto>> GetProgramsAsync(CancellationToken ct) => throw new NotSupportedException();
        public Task CreateProgramAsync(ProgramDto program, CancellationToken ct) => throw new NotSupportedException();
        public Task<CourseDto?> UpdateCourseFeeAsync(Guid courseId, long fee, CancellationToken ct) => throw new NotSupportedException();
        public Task<IReadOnlyList<CourseDto>> GetProgramCoursesAsync(Guid programId, CancellationToken ct) => throw new NotSupportedException();
        public Task CreateStudentAsync(NewStudent student, CancellationToken ct) => throw new NotSupportedException();
        public Task<IReadOnlyList<StudentSummaryDto>> GetStudentsAsync(string? search, CancellationToken ct) => throw new NotSupportedException();
        public Task<StudentAccountDto?> GetStudentAccountAsync(Guid studentId, CancellationToken ct) => throw new NotSupportedException();
        public Task<CollectionReportDto> GetCollectionsAsync(BranchRef branch, DateOnly date, DateTimeOffset from, DateTimeOffset to, CancellationToken ct) => throw new NotSupportedException();
        public Task<BranchDueReportDto> GetBranchDuesAsync(BranchRef branch, CancellationToken ct) => throw new NotSupportedException();
    }
}
