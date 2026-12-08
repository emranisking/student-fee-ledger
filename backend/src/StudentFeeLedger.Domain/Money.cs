namespace StudentFeeLedger.Domain;

/// <summary>All money is a whole number of taka held in a <see cref="long"/>.</summary>
public static class Money
{
    public const long MaxCourseFee = 100_000_000;

    public static long RequireWhole(decimal? value, string field, string label, long min, long max)
    {
        if (value is null)
            throw new ValidationException($"{label} is required.", field);
        if (value != decimal.Truncate(value.Value))
            throw new ValidationException($"{label} must be a whole number of taka (no decimals).", field);
        if (value < min)
            throw new ValidationException($"{label} must be at least {min:N0}.", field);
        if (value > max)
            throw new ValidationException($"{label} cannot be more than {max:N0}.", field);
        return (long)value.Value;
    }
}
