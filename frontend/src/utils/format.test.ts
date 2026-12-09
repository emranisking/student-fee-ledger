import { describe, expect, it } from 'vitest';
import { dhakaDate, dhakaInputToIso, dhakaLocalInput, formatDateTime, formatMoney } from './format';

describe('Bangladesh time', () => {
  it('shows an instant in Dhaka time', () => {
    expect(formatDateTime('2026-12-08T18:00:00Z')).toContain('9 Dec 2026');
    expect(formatDateTime('2026-12-08T18:00:00Z')).toContain('12:00 am');
  });
  it('a day ends at 17:59:59 UTC', () => {
    expect(dhakaDate(new Date('2026-12-08T17:59:59Z'))).toBe('2026-12-08');
    expect(dhakaDate(new Date('2026-12-08T18:00:00Z'))).toBe('2026-12-09');
  });
  it('turns Dhaka wall-clock input into an unambiguous instant', () => {
    expect(new Date(dhakaInputToIso('2026-12-09T14:30')).toISOString()).toBe('2026-12-09T08:30:00.000Z');
    expect(dhakaLocalInput(new Date('2026-12-09T08:30:00Z'))).toBe('2026-12-09T14:30');
  });
  it('formats whole taka', () => {
    expect(formatMoney(2550000)).toBe('৳25,50,000');
  });
});
