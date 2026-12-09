using System.Globalization;
using System.Text.RegularExpressions;

namespace StudentFeeLedger.Domain;

/// <summary>A business "day" is an Asia/Dhaka calendar day, whatever the server time zone is.</summary>
public static partial class DhakaTime
{
    private static readonly TimeZoneInfo Zone = Load();

    // Bangladesh has no daylight saving, so a fixed UTC+6 is a safe fallback if the
    // server image ships without time zone data.
    private static TimeZoneInfo Load()
    {
        try { return TimeZoneInfo.FindSystemTimeZoneById("Asia/Dhaka"); }
        catch (TimeZoneNotFoundException)
        {
            return TimeZoneInfo.CreateCustomTimeZone("Asia/Dhaka", TimeSpan.FromHours(6), "Bangladesh Standard Time", "BST");
        }
    }

    /// <summary>Half-open UTC range [start, end) covering one Dhaka calendar day.</summary>
    public static (DateTimeOffset Start, DateTimeOffset End) DayRange(DateOnly date) =>
        (StartOfDay(date), StartOfDay(date.AddDays(1)));

    private static DateTimeOffset StartOfDay(DateOnly date)
    {
        var local = date.ToDateTime(TimeOnly.MinValue, DateTimeKind.Unspecified);
        return new DateTimeOffset(local, Zone.GetUtcOffset(local)).ToUniversalTime();
    }

    public static DateOnly ParseDate(string? text)
    {
        if (!DateOnly.TryParseExact(text, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date)
            || date.Year is < 2000 or > 2999)
            throw new ValidationException("Date must be a valid date in the format YYYY-MM-DD.", "date");
        return date;
    }

    /// <summary>Parses an ISO 8601 instant. An explicit offset is required so it is never ambiguous.</summary>
    public static DateTimeOffset? ParseInstant(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return null;
        if (!IsoWithOffset().IsMatch(text)
            || !DateTimeOffset.TryParse(text, CultureInfo.InvariantCulture, DateTimeStyles.None, out var value)
            || value.Year < 2000)
            throw new ValidationException(
                "Received time must look like 2026-12-09T14:30:00+06:00 (the time zone offset is required).", "receivedAt");
        return value.ToUniversalTime();
    }

    [GeneratedRegex(@"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,7})?)?(Z|[+-]\d{2}:\d{2})$")]
    private static partial Regex IsoWithOffset();
}
