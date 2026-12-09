// Everything the cashier sees is in Bangladesh time, whatever the computer's own time zone is.
export const DHAKA = 'Asia/Dhaka';

const money = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
export const formatMoney = (value: number) => `৳${money.format(value)}`;

const dateTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: DHAKA, day: 'numeric', month: 'short', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hour12: true,
});
export const formatDateTime = (iso: string) => `${dateTime.format(new Date(iso))} (BST)`;

const dateOnly = new Intl.DateTimeFormat('en-GB', { timeZone: DHAKA, day: 'numeric', month: 'short', year: 'numeric' });
export const formatDate = (iso: string) => dateOnly.format(new Date(iso));

/** YYYY-MM-DD for the given instant, as a calendar date in Dhaka. */
export function dhakaDate(instant: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: DHAKA, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(instant);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** YYYY-MM-DDTHH:mm for the given instant on the Dhaka wall clock (for <input type="datetime-local">). */
export function dhakaLocalInput(instant: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: DHAKA, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(instant);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}

/** The value typed in a datetime-local box is Dhaka wall-clock time; make it an unambiguous instant. */
export const dhakaInputToIso = (value: string) => `${value}:00+06:00`;

export const isValidDhakaInput = (value: string) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value);
