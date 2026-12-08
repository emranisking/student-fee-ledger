namespace StudentFeeLedger.Domain;

public sealed record CourseCharge(long Fee, long Discount)
{
    public long Payable => Fee - Discount;
}

public sealed record FeeBreakdown(long TotalFee, long TotalDiscount, IReadOnlyList<CourseCharge> Courses)
{
    public long TotalPayable => TotalFee - TotalDiscount;
}

public static class Discount
{
    public static decimal RequireValidPercent(decimal? percent)
    {
        if (percent is null)
            throw new ValidationException("Discount percentage is required (use 0 for no discount).", "discountPercent");
        if (percent < 0 || percent > 100)
            throw new ValidationException("Discount percentage must be between 0 and 100.", "discountPercent");
        if (decimal.Round(percent.Value, 2) != percent.Value)
            throw new ValidationException("Discount percentage can have at most 2 decimal places.", "discountPercent");
        return percent.Value;
    }

    /// <summary>
    /// The total discount is calculated on the total fee and rounded once, with .5 going up.
    /// It is then split across courses with the largest-remainder method so the course
    /// discounts always add up to the total exactly.
    /// </summary>
    public static FeeBreakdown Calculate(IReadOnlyList<long> courseFees, decimal percent)
    {
        RequireValidPercent(percent);
        var totalFee = courseFees.Sum();
        var totalDiscount = (long)Math.Round(totalFee * percent / 100m, 0, MidpointRounding.AwayFromZero);

        var shares = new long[courseFees.Count];
        if (totalFee > 0)
        {
            var remainders = new Int128[courseFees.Count];
            for (var i = 0; i < courseFees.Count; i++)
            {
                var exact = (Int128)courseFees[i] * totalDiscount;
                shares[i] = (long)(exact / totalFee);
                remainders[i] = exact % totalFee;
            }

            var leftover = (int)(totalDiscount - shares.Sum());
            // OrderByDescending is stable: equal remainders are resolved by course order.
            foreach (var i in Enumerable.Range(0, shares.Length).OrderByDescending(i => remainders[i]).Take(leftover))
                shares[i]++;
        }

        return new FeeBreakdown(totalFee, totalDiscount,
            courseFees.Select((fee, i) => new CourseCharge(fee, shares[i])).ToList());
    }
}
