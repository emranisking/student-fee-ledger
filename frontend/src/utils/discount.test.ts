import { describe, expect, it } from 'vitest';
import { calculate, validatePercent } from './discount';

describe('discount preview', () => {
  it('15% of 30,000 is 4,500', () => {
    const r = calculate([10000, 15000, 5000], '15');
    expect([r.totalFee, r.totalDiscount, r.totalPayable]).toEqual([30000, 4500, 25500]);
  });
  it('rounds .5 up (87.5 -> 88)', () => {
    expect(calculate([175], '50').totalDiscount).toBe(88);
    expect(calculate([1000], '12.35').totalDiscount).toBe(124);
    expect(calculate([1000], '12.34').totalDiscount).toBe(123);
  });
  it('course discounts add up to the total', () => {
    const r = calculate([1, 1, 1], '50');
    expect(r.totalDiscount).toBe(2);
    expect(r.courses.reduce((a, c) => a + c.discount, 0)).toBe(2);
  });
  it('handles 0% and 100%', () => {
    expect(calculate([5000], '0').totalPayable).toBe(5000);
    expect(calculate([5000], '100').totalPayable).toBe(0);
  });
  it('does not overflow on very large fees', () => {
    const r = calculate([100_000_000, 100_000_000], '99.99');
    expect(r.courses.reduce((a, c) => a + c.discount, 0)).toBe(r.totalDiscount);
  });
  it('validates the text', () => {
    expect(validatePercent('')).not.toBeNull();
    expect(validatePercent('101')).not.toBeNull();
    expect(validatePercent('10.001')).not.toBeNull();
    expect(validatePercent('-5')).not.toBeNull();
    expect(validatePercent('abc')).not.toBeNull();
    expect(validatePercent('12.5')).toBeNull();
    expect(validatePercent('100')).toBeNull();
    expect(validatePercent('0')).toBeNull();
  });
});
