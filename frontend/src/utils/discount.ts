/**
 * Mirrors the server's rules so the cashier sees a preview before saving. The server
 * always recalculates; what it returns after saving is the official figure.
 * Total discount = round-half-up(total fee x percent / 100), split with the largest-remainder method.
 */
export interface Charge { fee: number; discount: number; payable: number }
export interface Breakdown { totalFee: number; totalDiscount: number; totalPayable: number; courses: Charge[] }

/** Returns an error message, or null when the text is a valid percentage (0-100, at most 2 decimals). */
export function validatePercent(text: string): string | null {
  const value = text.trim();
  if (value === '') return 'Enter a discount percentage (0 for no discount).';
  if (!/^\d+(\.\d+)?$/.test(value)) return 'Discount must be a number such as 15 or 12.5.';
  if (/\.\d{3,}/.test(value)) return 'Discount can have at most 2 decimal places.';
  if (Number(value) > 100) return 'Discount cannot be more than 100%.';
  return null;
}

export function calculate(fees: number[], percentText: string): Breakdown {
  const [whole, fraction = ''] = percentText.trim().split('.');
  const hundredths = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0').slice(0, 2)); // percent x 100
  const total = fees.reduce((a, b) => a + BigInt(b), 0n);
  // total x percent / 100 = total x hundredths / 10000, rounded half up
  const discount = (total * hundredths + 5000n) / 10000n;

  const shares = fees.map(() => 0n);
  const remainders = fees.map(() => 0n);
  if (total > 0n) {
    fees.forEach((fee, i) => {
      const exact = BigInt(fee) * discount;
      shares[i] = exact / total;
      remainders[i] = exact % total;
    });
    let leftover = Number(discount - shares.reduce((a, b) => a + b, 0n));
    [...fees.keys()].sort((a, b) => (remainders[b] > remainders[a] ? 1 : remainders[b] < remainders[a] ? -1 : a - b))
      .slice(0, leftover).forEach((i) => { shares[i] += 1n; leftover -= 1; });
  }
  return {
    totalFee: Number(total),
    totalDiscount: Number(discount),
    totalPayable: Number(total - discount),
    courses: fees.map((fee, i) => ({ fee, discount: Number(shares[i]), payable: fee - Number(shares[i]) })),
  };
}
