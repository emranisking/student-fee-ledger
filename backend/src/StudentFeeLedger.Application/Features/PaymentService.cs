using StudentFeeLedger.Application.Abstractions;
using StudentFeeLedger.Domain;

namespace StudentFeeLedger.Application.Features;

public sealed record PaymentResult(ReceiptDto Receipt, bool Replayed);

public sealed class PaymentService(ILedgerStore store)
{
    private const long MaxPayment = 1_000_000_000_000;

    /// <summary>
    /// Lock order is always student, then branch counter. The counter is taken last, after
    /// every check has passed, so it is held for as short a time as possible.
    /// </summary>
    public async Task<PaymentResult> ReceiveAsync(
        Guid studentId, ReceivePaymentRequest request, string? idempotencyKey, CancellationToken ct)
    {
        var amount = Money.RequireWhole(request.Amount, "amount", "Payment amount", 1, MaxPayment);
        var branchId = request.BranchId ?? throw new ValidationException("Select your branch first.", "branchId");
        var requestedAt = ToMicroseconds(DhakaTime.ParseInstant(request.ReceivedAt));
        var key = string.IsNullOrWhiteSpace(idempotencyKey)
            ? null
            : Text.Require(idempotencyKey, "Idempotency-Key", "Idempotency-Key", 100);

        var branch = await store.FindBranchAsync(branchId, ct)
            ?? throw new ValidationException("The selected branch does not exist.", "branchId");

        await using var tx = await store.BeginTransactionAsync(ct);

        var payable = await tx.LockStudentAsync(studentId, ct)
            ?? throw new NotFoundException("This student was not found.");

        if (key is not null && await tx.FindByIdempotencyKeyAsync(key, ct) is { } earlier)
        {
            var sameRequest = earlier.StudentId == studentId && earlier.BranchId == branchId
                && earlier.Amount == amount && (requestedAt is null || earlier.ReceivedAt == requestedAt);
            if (!sameRequest)
                throw new ConflictException("This request key was already used for a different payment. Please reload the page.");

            var currentDue = payable - await tx.GetPaidAsync(studentId, ct);
            return new PaymentResult(ToReceipt(earlier, currentDue), Replayed: true);
        }

        var now = await tx.GetNowAsync(ct);
        if (requestedAt > now)
            throw new ValidationException("Received time cannot be in the future.", "receivedAt");

        var due = payable - await tx.GetPaidAsync(studentId, ct);
        if (amount > due)
            throw new BusinessRuleException(due <= 0
                ? "This student has nothing left to pay."
                : $"The amount {amount:N0} is more than the due amount {due:N0}.");

        var sequence = await tx.NextReceiptSequenceAsync(branchId, ct);
        var payment = new NewPayment(
            Guid.NewGuid(), studentId, branchId, sequence, ReceiptNumber.Format(branch.Code, sequence),
            amount, requestedAt ?? now, key);
        var createdAt = await tx.InsertPaymentAsync(payment, ct);
        await tx.CommitAsync(ct);

        return new PaymentResult(new ReceiptDto(
            payment.Id, studentId, payment.ReceiptNumber, branchId, amount, payment.ReceivedAt, createdAt, due - amount),
            Replayed: false);
    }

    public async Task<ReversalDto> ReverseAsync(Guid paymentId, ReversePaymentRequest request, CancellationToken ct)
    {
        var reason = Text.Require(request.Reason, "reason", "Reason for reversal", 500);
        var studentId = await store.FindPaymentStudentAsync(paymentId, ct)
            ?? throw new NotFoundException("This payment was not found.");

        await using var tx = await store.BeginTransactionAsync(ct);
        await tx.LockStudentAsync(studentId, ct);

        if (await tx.IsReversedAsync(paymentId, ct))
            throw new ConflictException("This payment has already been reversed.");

        var reversal = await tx.InsertReversalAsync(Guid.NewGuid(), paymentId, reason, ct);
        await tx.CommitAsync(ct);
        return reversal;
    }

    private static ReceiptDto ToReceipt(StoredPayment p, long due) =>
        new(p.Id, p.StudentId, p.ReceiptNumber, p.BranchId, p.Amount, p.ReceivedAt, p.CreatedAt, due);

    /// <summary>PostgreSQL keeps microseconds; trim so a retried request compares equal.</summary>
    private static DateTimeOffset? ToMicroseconds(DateTimeOffset? value) =>
        value is { } v ? v.AddTicks(-(v.Ticks % 10)) : null;
}
