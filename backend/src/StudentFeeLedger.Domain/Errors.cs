namespace StudentFeeLedger.Domain;

/// <summary>Base class for expected failures. The message is shown to cashiers, so keep it plain.</summary>
public abstract class DomainException(string message) : Exception(message);

public sealed class ValidationException(string message, string? field = null) : DomainException(message)
{
    public string? Field { get; } = field;
}

public sealed class NotFoundException(string message) : DomainException(message);

public sealed class ConflictException(string message) : DomainException(message);

/// <summary>The request is well formed but breaks a money rule (HTTP 422).</summary>
public sealed class BusinessRuleException(string message) : DomainException(message);
