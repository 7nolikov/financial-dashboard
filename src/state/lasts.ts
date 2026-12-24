import type { MonthPoint, Shortfall } from '../engine';
import { duration, years } from '../ui/format';

/** Closer than this, an age says less than the time that is left. */
const SOON = 24;

/** How long money lasts, in the words that say most: time left, an age, or past the goal. */
export function lastsUntil(shortAt: number | null | undefined, now: number, goal: number) {
  const months = shortAt == null ? null : Math.max(0, shortAt - now);
  const soon = months !== null && months < SOON;
  return {
    soon,
    text: shortAt == null ? `past ${goal}` : soon ? duration(months!) : `age ${years(shortAt)}`,
    /** For comparing two answers. */
    until: shortAt ?? Infinity,
  };
}

/** A long shortage is an amount a month; a short one is the sum to bridge. */
export const isLong = (gap: Shortfall) => gap.lasting || gap.months >= 24;

/** What income leaves uncovered each month, averaged over the year from a point on. */
export function missingAt(points: MonthPoint[], at: number, mode: 'today' | 'future'): number {
  const first = Math.max(1, Math.min(at + 1, points.length - 12));
  const year = points.slice(first, first + 12);
  const total = year.reduce((sum, p) => {
    const missing = p.expenses - p.oneOffExpenses + p.debtPayments - (p.income - p.oneOffIncome);
    return sum + (mode === 'today' ? missing / p.index : missing);
  }, 0);
  return Math.max(0, total / year.length);
}
