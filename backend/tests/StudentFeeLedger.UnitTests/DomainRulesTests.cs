using StudentFeeLedger.Domain;
using Xunit;

namespace StudentFeeLedger.UnitTests;

public class ReceiptNumberTests
{
    [Fact]
    public void Receipt_numbers_have_ten_digits_with_the_branch_code_first()
    {
        Assert.Equal("0010000001", ReceiptNumber.Format(1, 1));
        Assert.Equal("0420000042", ReceiptNumber.Format(42, 42));
        Assert.Equal("9999999999", ReceiptNumber.Format(999, 9_999_999));
        Assert.All(new[] { 1, 17, 999 }, code => Assert.Equal(10, ReceiptNumber.Format(code, 5).Length));
    }

    [Fact]
    public void Running_out_of_numbers_is_reported_not_wrapped()
    {
        Assert.Throws<BusinessRuleException>(() => ReceiptNumber.Format(1, 10_000_000));
    }
}

public class DhakaTimeTests
{
    [Fact]
    public void A_dhaka_day_starts_at_18_00_utc_the_day_before()
    {
        var (start, end) = DhakaTime.DayRange(new DateOnly(2026, 12, 9));
        Assert.Equal(new DateTimeOffset(2026, 12, 8, 18, 0, 0, TimeSpan.Zero), start);
        Assert.Equal(new DateTimeOffset(2026, 12, 9, 18, 0, 0, TimeSpan.Zero), end);
    }

    [Fact]
    public void Day_boundaries_do_not_depend_on_the_server_time_zone()
    {
        var (start, _) = DhakaTime.DayRange(new DateOnly(2026, 6, 1));
        Assert.Equal(TimeSpan.Zero, start.Offset);
        Assert.Equal(new DateTimeOffset(2026, 5, 31, 18, 0, 0, TimeSpan.Zero), start);
    }

    [Theory]
    [InlineData("2026-12-09T14:30:00+06:00")]
    [InlineData("2026-12-09T08:30:00Z")]
    [InlineData("2026-12-09T08:30Z")]
    [InlineData("2026-12-09T08:30:00.123Z")]
    public void Instants_with_an_offset_are_accepted(string text)
    {
        Assert.NotNull(DhakaTime.ParseInstant(text));
    }

    [Fact]
    public void The_same_instant_is_equal_whatever_offset_it_is_written_in()
    {
        Assert.Equal(DhakaTime.ParseInstant("2026-12-09T14:30:00+06:00"), DhakaTime.ParseInstant("2026-12-09T08:30:00Z"));
    }

    [Theory]
    [InlineData("2026-12-09T14:30:00")] // no offset: ambiguous
    [InlineData("2026-12-09")]
    [InlineData("tomorrow")]
    [InlineData("1999-01-01T00:00:00Z")]
    public void Ambiguous_or_invalid_instants_are_rejected(string text)
    {
        Assert.Throws<ValidationException>(() => DhakaTime.ParseInstant(text));
    }

    [Fact]
    public void Blank_means_not_given() => Assert.Null(DhakaTime.ParseInstant(" "));

    [Theory]
    [InlineData("2026-02-30")]
    [InlineData("09-12-2026")]
    [InlineData("")]
    [InlineData(null)]
    public void Bad_dates_are_rejected(string? text) =>
        Assert.Throws<ValidationException>(() => DhakaTime.ParseDate(text));
}

public class MoneyAndTextTests
{
    [Fact]
    public void Whole_numbers_pass() => Assert.Equal(1500, Money.RequireWhole(1500m, "f", "Fee", 0, 10_000));

    [Fact]
    public void A_zero_fraction_is_still_a_whole_number() => Assert.Equal(1500, Money.RequireWhole(1500.00m, "f", "Fee", 0, 10_000));

    [Theory]
    [InlineData("10.5")]
    [InlineData("0.01")]
    [InlineData("-1")]
    [InlineData("10001")]
    public void Fractions_and_out_of_range_amounts_are_rejected(string text)
    {
        Assert.Throws<ValidationException>(() =>
            Money.RequireWhole(decimal.Parse(text, System.Globalization.CultureInfo.InvariantCulture), "f", "Fee", 0, 10_000));
    }

    [Fact]
    public void Missing_amount_is_rejected() => Assert.Throws<ValidationException>(() => Money.RequireWhole(null, "f", "Fee", 0, 10));

    [Theory]
    [InlineData("01712345678", "01712345678")]
    [InlineData("+8801712345678", "01712345678")]
    [InlineData("8801712345678", "01712345678")]
    [InlineData("017 1234-5678", "01712345678")]
    public void Mobile_numbers_are_normalised(string input, string expected) => Assert.Equal(expected, Text.RequireMobile(input));

    [Theory]
    [InlineData("1712345678")]
    [InlineData("0171234567")]
    [InlineData("017123456789")]
    [InlineData("abc")]
    [InlineData("")]
    public void Bad_mobile_numbers_are_rejected(string input) => Assert.Throws<ValidationException>(() => Text.RequireMobile(input));
}
