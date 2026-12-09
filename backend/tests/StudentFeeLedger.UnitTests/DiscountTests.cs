using StudentFeeLedger.Domain;
using Xunit;

namespace StudentFeeLedger.UnitTests;

public class DiscountTests
{
    [Fact]
    public void Fifteen_percent_of_30000_is_4500()
    {
        var result = Discount.Calculate([10000, 15000, 5000], 15m);
        Assert.Equal(30000, result.TotalFee);
        Assert.Equal(4500, result.TotalDiscount);
        Assert.Equal(25500, result.TotalPayable);
    }

    [Theory]
    [InlineData(175, "50", 88)]      // 87.5 rounds up
    [InlineData(1, "50", 1)]         // 0.5 rounds up
    [InlineData(3, "50", 2)]         // 1.5 rounds up
    [InlineData(1000, "12.34", 123)] // 123.4 rounds down
    [InlineData(1000, "12.35", 124)] // 123.5 rounds up
    [InlineData(5000, "0", 0)]
    [InlineData(5000, "100", 5000)]
    public void Total_discount_is_rounded_half_up(long fee, string percent, long expected)
    {
        var result = Discount.Calculate([fee], decimal.Parse(percent, System.Globalization.CultureInfo.InvariantCulture));
        Assert.Equal(expected, result.TotalDiscount);
    }

    [Fact]
    public void Course_discounts_add_up_to_the_total_with_largest_remainder()
    {
        var result = Discount.Calculate([1, 1, 1], 50m); // total 1.5 -> 2
        Assert.Equal(2, result.TotalDiscount);
        Assert.Equal(2, result.Courses.Sum(c => c.Discount));
        Assert.Equal(result.TotalPayable, result.Courses.Sum(c => c.Payable));
        Assert.All(result.Courses, c => Assert.InRange(c.Discount, 0, c.Fee));
    }

    [Fact]
    public void Course_discounts_always_add_up_for_awkward_fees()
    {
        var random = new Random(42);
        for (var i = 0; i < 2000; i++)
        {
            var fees = Enumerable.Range(0, random.Next(1, 8)).Select(_ => (long)random.Next(0, 100_000)).ToList();
            var percent = random.Next(0, 10001) / 100m;
            var result = Discount.Calculate(fees, percent);
            Assert.Equal(result.TotalDiscount, result.Courses.Sum(c => c.Discount));
            Assert.All(result.Courses, c => Assert.InRange(c.Discount, 0, c.Fee));
        }
    }

    [Fact]
    public void All_free_courses_give_no_discount()
    {
        var result = Discount.Calculate([0, 0], 40m);
        Assert.Equal(0, result.TotalDiscount);
    }

    [Theory]
    [InlineData("-0.01")]
    [InlineData("100.01")]
    [InlineData("10.001")]
    [InlineData("33.333")]
    public void Invalid_percentages_are_rejected(string percent)
    {
        Assert.Throws<ValidationException>(() =>
            Discount.RequireValidPercent(decimal.Parse(percent, System.Globalization.CultureInfo.InvariantCulture)));
    }

    [Theory]
    [InlineData("0")]
    [InlineData("100")]
    [InlineData("15")]
    [InlineData("12.5")]
    [InlineData("12.50")]
    [InlineData("99.99")]
    public void Valid_percentages_are_accepted(string percent)
    {
        Discount.RequireValidPercent(decimal.Parse(percent, System.Globalization.CultureInfo.InvariantCulture));
    }

    [Fact]
    public void Missing_percentage_is_rejected() =>
        Assert.Throws<ValidationException>(() => Discount.RequireValidPercent(null));
}
