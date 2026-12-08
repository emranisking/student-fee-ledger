namespace StudentFeeLedger.Domain;

/// <summary>10 digits: 3-digit branch code followed by a 7-digit per-branch sequence.</summary>
public static class ReceiptNumber
{
    public const int MaxBranchCode = 999;
    public const long MaxSequence = 9_999_999;

    public static string Format(int branchCode, long sequence)
    {
        if (branchCode is < 1 or > MaxBranchCode)
            throw new ArgumentOutOfRangeException(nameof(branchCode));
        if (sequence is < 1 or > MaxSequence)
            throw new BusinessRuleException("This branch has used all of its receipt numbers. Please contact the administrator.");
        return $"{branchCode:D3}{sequence:D7}";
    }
}
