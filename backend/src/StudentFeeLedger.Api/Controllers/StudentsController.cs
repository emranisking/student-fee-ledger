using Microsoft.AspNetCore.Mvc;
using StudentFeeLedger.Application;
using StudentFeeLedger.Application.Features;

namespace StudentFeeLedger.Api.Controllers;

[ApiController]
public sealed class StudentsController(StudentService students, PaymentService payments) : ControllerBase
{
    [HttpPost("students")]
    public async Task<ActionResult<StudentAccountDto>> Enroll(EnrollStudentRequest request, CancellationToken ct)
    {
        var account = await students.EnrollAsync(request, ct);
        return Created($"/students/{account.Id}", account);
    }

    [HttpGet("students")]
    public Task<IReadOnlyList<StudentSummaryDto>> GetAll([FromQuery] string? search, CancellationToken ct) =>
        students.GetAllAsync(search, ct);

    [HttpGet("students/{studentId:guid}")]
    public Task<StudentAccountDto> Get(Guid studentId, CancellationToken ct) => students.GetAccountAsync(studentId, ct);

    [HttpPost("students/{studentId:guid}/payments")]
    public async Task<ActionResult<ReceiptDto>> ReceivePayment(
        Guid studentId,
        ReceivePaymentRequest request,
        [FromHeader(Name = "Idempotency-Key")] string? idempotencyKey,
        CancellationToken ct)
    {
        // Not tied to the client connection: once started, a payment finishes or rolls back on its own.
        var result = await payments.ReceiveAsync(studentId, request, idempotencyKey, CancellationToken.None);
        return StatusCode(result.Replayed ? StatusCodes.Status200OK : StatusCodes.Status201Created, result.Receipt);
    }

    [HttpPost("payments/{paymentId:guid}/reversal")]
    public async Task<ActionResult<ReversalDto>> Reverse(Guid paymentId, ReversePaymentRequest request, CancellationToken ct) =>
        StatusCode(StatusCodes.Status201Created, await payments.ReverseAsync(paymentId, request, CancellationToken.None));
}
