/** Calendar arithmetic without `Date`, so no device time zone can shift it. */

export type YearMonth = { year: number; month: number };

export function parseYearMonth(value: string): YearMonth | null {
  const m = /^(\d{4})-(\d{2})/.exec(value);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  return month >= 1 && month <= 12 ? { year, month } : null;
}

export function isCalendarDate(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1) return false;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const lengths = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= lengths[month - 1]!;
}

/** Whole months from one month to another; negative if `to` is earlier. */
export function monthsBetween(from: string, to: string): number {
  const a = parseYearMonth(from);
  const b = parseYearMonth(to);
  if (!a || !b) throw new Error(`Invalid date: ${from} or ${to}`);
  return (b.year - a.year) * 12 + (b.month - a.month);
}

/**
 * The month (as age in months) in which something planned "at age N" happens.
 * Someone aged 40 and 5 months who enters 40 means this year, so it happens now.
 * Null when that age is already over.
 */
export function eventMonth(eventAge: number, nowMonths: number): number | null {
  if (eventAge * 12 >= nowMonths) return eventAge * 12;
  return eventAge === Math.floor(nowMonths / 12) ? nowMonths : null;
}
