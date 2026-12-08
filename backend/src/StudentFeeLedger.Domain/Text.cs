using System.Text.RegularExpressions;

namespace StudentFeeLedger.Domain;

public static partial class Text
{
    public static string Require(string? value, string field, string label, int maxLength)
    {
        var trimmed = value?.Trim() ?? "";
        if (trimmed.Length == 0)
            throw new ValidationException($"{label} is required.", field);
        if (trimmed.Length > maxLength)
            throw new ValidationException($"{label} cannot be longer than {maxLength} characters.", field);
        if (trimmed.Any(char.IsControl))
            throw new ValidationException($"{label} contains characters that are not allowed.", field);
        return trimmed;
    }

    /// <summary>Accepts 01XXXXXXXXX, optionally written with +88 / 88, spaces or dashes.</summary>
    public static string RequireMobile(string? value)
    {
        var digits = NormalizeMobile(value ?? "");
        if (!Mobile().IsMatch(digits))
            throw new ValidationException("Mobile number must be 11 digits starting with 01, for example 01712345678.", "mobile");
        return digits;
    }

    public static string NormalizeMobile(string value)
    {
        var compact = value.Replace(" ", "").Replace("-", "");
        if (compact.StartsWith("+88")) compact = compact[3..];
        else if (compact.StartsWith("8801")) compact = compact[2..];
        return compact;
    }

    [GeneratedRegex("^01[0-9]{9}$")]
    private static partial Regex Mobile();
}
