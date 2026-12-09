using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Mvc;
using StudentFeeLedger.Api.Middleware;
using StudentFeeLedger.Application.Features;
using StudentFeeLedger.Infrastructure;
using StudentFeeLedger.Infrastructure.Persistence;

var builder = WebApplication.CreateBuilder(args);

// http://localhost:8080 unless ASPNETCORE_URLS (or --urls) says otherwise.
if (string.IsNullOrEmpty(builder.Configuration["urls"]))
    builder.WebHost.UseUrls("http://localhost:8080");

builder.Services.AddInfrastructure();
builder.Services.AddScoped<CatalogService>();
builder.Services.AddScoped<StudentService>();
builder.Services.AddScoped<PaymentService>();
builder.Services.AddScoped<ReportService>();

builder.Services
    .AddControllers()
    .AddJsonOptions(o => o.JsonSerializerOptions.NumberHandling = JsonNumberHandling.Strict)
    .ConfigureApiBehaviorOptions(o => o.InvalidModelStateResponseFactory = context =>
    {
        var field = context.ModelState.Keys
            .Select(k => k.TrimStart('$', '.'))
            .FirstOrDefault(k => k.Length > 0 && k != "request");
        var problem = new ProblemDetails
        {
            Status = 400,
            Title = "Invalid input",
            Detail = field is null
                ? "The request body is missing or is not valid JSON."
                : $"The value given for \"{field}\" is not valid.",
        };
        return new BadRequestObjectResult(problem) { ContentTypes = { "application/problem+json" } };
    });

// No login is required, so at least only let our own web app call the API from a browser.
var origins = (builder.Configuration["CORS_ORIGINS"] ?? "http://localhost:5173,http://127.0.0.1:5173")
    .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
builder.Services.AddCors(o => o.AddDefaultPolicy(p => p.WithOrigins(origins).AllowAnyHeader().AllowAnyMethod()));

var app = builder.Build();

await app.Services.GetRequiredService<SchemaMigrator>().MigrateAsync();

app.UseCors();
app.UseMiddleware<ErrorHandlingMiddleware>();
app.MapControllers();
app.MapGet("/health", () => Results.Ok(new { status = "ok" }));

await app.RunAsync();
