using System.Data.Common;
using Microsoft.AspNetCore.Mvc;
using StudentFeeLedger.Domain;

namespace StudentFeeLedger.Api.Middleware;

/// <summary>Turns every failure into ProblemDetails with a message a cashier can understand.</summary>
public sealed class ErrorHandlingMiddleware(RequestDelegate next, ILogger<ErrorHandlingMiddleware> logger)
{
    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await next(context);
        }
        catch (Exception e) when (!context.Response.HasStarted)
        {
            var (status, title, detail) = e switch
            {
                ValidationException => (400, "Invalid input", e.Message),
                NotFoundException => (404, "Not found", e.Message),
                ConflictException => (409, "Conflict", e.Message),
                BusinessRuleException => (422, "Not allowed", e.Message),
                BadHttpRequestException bad => (bad.StatusCode, "Invalid request", "The request could not be read."),
                // Lock timeout, deadlock, too many connections, or the database cannot be reached.
                DbException { IsTransient: true } or TimeoutException =>
                    (503, "Service busy", "The database is busy or unavailable. Please try again in a moment."),
                _ => (500, "Server error", "Something went wrong on the server. Please try again."),
            };

            if (status >= 500)
                logger.LogError(e, "Request {Method} {Path} failed", context.Request.Method, context.Request.Path);

            var problem = new ProblemDetails { Status = status, Title = title, Detail = detail };
            if (e is ValidationException { Field: { } field })
                problem.Extensions["field"] = field;

            context.Response.StatusCode = status;
            await context.Response.WriteAsJsonAsync(problem, options: null, contentType: "application/problem+json");
        }
    }
}
