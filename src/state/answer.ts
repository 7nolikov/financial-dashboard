import type { Case, Evaluation, MonthPoint, Plan, Shortfall } from '../engine';
import { duration, roughMoney, years } from '../ui/format';
import { isLong, lastsUntil, missingAt } from './lasts';

/** The answer about a whole life: does money last, and when is it hardest (ADR-0010)? */

/** A passing shortage this long is no longer something to bridge. */
const LONG = 24;

const firstMonth = (points: MonthPoint[], gap: Shortfall) =>
  points[gap.startAgeMonths - points[0]!.ageMonths + 1]!;

/** Whether one payment caused it. Then a sum is missing on that day, not an amount a month. */
export function isAtOnce(points: MonthPoint[], gap: Shortfall): boolean {
  const p = firstMonth(points, gap);
  const net = paidAtOnce(p);
  return net > 0 && net >= -p.cash / 2;
}

/** What one-time payments take from cash in a month, after what comes in at once. */
const paidAtOnce = (p: MonthPoint) =>
  p.oneOffExpenses +
  p.homePurchase +
  p.debtRepaidFromSale -
  (p.oneOffIncome + p.loanProceeds + p.homeSale);

/**
 * The first payment that a decision adds and nobody can make, also when money was short
 * already. `missing` is in today's money.
 */
export function refusedPayment(
  before: MonthPoint[],
  after: MonthPoint[],
): { index: number; missing: number } | null {
  const index = after.findIndex((p, i) => {
    const net = paidAtOnce(p);
    const was = before[i];
    if (p.cash >= -0.005 || net < 1 || (was && net <= paidAtOnce(was) + 1)) return false;
    return net >= -p.cash / 2 || (was !== undefined && was.cash < 0);
  });
  if (index < 0) return null;
  const p = after[index]!;
  const already = Math.max(0, -(before[index]?.cash ?? 0));
  return { index, missing: Math.max(0, -p.cash - already) / p.index };
}

/**
 * How it ends. A year without pay is not the end of someone's money, so a shortage that
 * passes is only the answer when it lasts for years, when nothing worse follows, or when a
 * payment cannot be made at all.
 */
export function answerOf({ points, results }: Case, goal: number) {
  const { shortfalls, ageMonths } = results;
  const first = shortfalls[0];
  const small = first && first.months < LONG && !isAtOnce(points, first);
  const gap = small ? (shortfalls.find((s) => s.lasting) ?? first) : first;
  const passing = gap !== undefined && !gap.lasting;
  const { soon, text } = lastsUntil(gap?.startAgeMonths, ageMonths, goal);
  return {
    gap,
    /** A shorter shortage that comes before the one in the answer. */
    early: first === gap ? undefined : first,
    passing,
    atOnce: gap !== undefined && isAtOnce(points, gap),
    soon: soon && !passing,
    text: passing ? `at age ${years(gap.startAgeMonths)}` : text,
    /** The first month without enough money, for comparing two answers. */
    until: first?.startAgeMonths ?? Infinity,
  };
}

/** What a shortage takes: a sum on one day, an amount a month, or the sum to bridge. */
export function missingIn(
  points: MonthPoint[],
  gap: Shortfall,
  mode: 'today' | 'future' = 'today',
): string {
  if (isAtOnce(points, gap)) {
    const p = firstMonth(points, gap);
    return `about ${roughMoney(-p.cash / (mode === 'today' ? p.index : 1))} at once`;
  }
  const a = missingAt(points, gap.startAgeMonths - points[0]!.ageMonths, mode);
  return isLong(gap) && a >= 1
    ? `about ${roughMoney(a)} a month`
    : `up to about ${roughMoney(gap.depth[mode])}`;
}

/** The month with the least money to spend, when that is neither now nor at the very end. */
export function tightest(points: MonthPoint[]): { ageMonths: number; index: number } | null {
  const worth = (p: MonthPoint) => p.spendable / p.index;
  let low = 0;
  points.forEach((p, i) => {
    if (worth(p) < worth(points[low]!)) low = i;
  });
  return low < 12 || low > points.length - 13
    ? null
    : { ageMonths: points[low]!.ageMonths, index: low };
}

const leftAt = (points: MonthPoint[], month: number) => {
  const p = points[Math.min(points.length - 1, Math.max(0, month - points[0]!.ageMonths))]!;
  return Math.max(0, p.spendable) / p.index;
};

export type Impact = { text: string; tone: 'better' | 'worse' | 'same' };

/** Money is short with and without a decision: how much more or less is missing meanwhile. */
function deeper(was: MonthPoint[], now: MonthPoint[]): Impact | null {
  const unpaid = (p: MonthPoint) => Math.max(0, p.expenses + p.debtPayments - p.income) / p.index;
  const months = now.flatMap((p, i) => {
    const before = was[i];
    if (!before || p.cash >= 0 || before.cash >= 0) return [];
    const more = unpaid(p) - unpaid(before);
    return Math.abs(more) < 1 ? [] : [{ more, ageMonths: p.ageMonths - 1 }];
  });
  if (months.length < 2) return null;
  const more = months.reduce((sum, m) => sum + m.more, 0) / months.length;
  if (Math.abs(more) < 10) return null;
  return {
    text: `About ${roughMoney(Math.abs(more))} ${more > 0 ? 'more' : 'less'} a month is missing from ${years(months[0]!.ageMonths)}`,
    tone: more > 0 ? 'worse' : 'better',
  };
}

/** What one decision does to a life, in the words that say most about it. */
export function impact(
  before: Evaluation,
  after: Evaluation,
  plan: Plan,
  /** Bad luck is never good news, also when it ends a cost. */
  isTest = false,
): Impact {
  const found = compare(before, after, plan);
  if (!isTest || found.tone !== 'better') return found;
  return { text: `${found.text}, because costs end too`, tone: 'same' };
}

const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function compare(before: Evaluation, after: Evaluation, plan: Plan): Impact {
  const [was, now] = [before.expected, after.expected];
  const end = plan.planningAge * 12;
  const { shortfalls: gapsBefore, ageMonths: start } = was.results;
  const shortBefore = (month: number) =>
    gapsBefore.some((s) => month >= s.startAgeMonths && month < s.startAgeMonths + s.months);
  const lastingFrom = (c: Case) => c.results.shortfalls.find((s) => s.lasting)?.startAgeMonths;
  const [a, b] = [lastingFrom(was) ?? end, lastingFrom(now) ?? end];

  // What cannot be paid does not happen, so what would follow is not worth saying.
  const fresh = now.results.shortfalls.filter((s) => !shortBefore(s.startAgeMonths));
  const refused = refusedPayment(was.points, now.points);
  if (refused && refused.missing >= 1) {
    const at = now.points[refused.index]!.ageMonths - 1;
    return {
      text: `Not enough money at ${years(at)}: about ${roughMoney(refused.missing)} at once`,
      tone: 'worse',
    };
  }

  const longer = Math.abs(b - a) >= 6;
  const lasts =
    lastingFrom(now) === undefined
      ? `money lasts past ${plan.planningAge}`
      : `money lasts ${duration(Math.abs(b - a))} ${b > a ? 'longer' : 'less'}`;
  const passing = fresh.filter((s) => !s.lasting);
  if (passing.length > 0) {
    const worst = passing.reduce((x, y) => (y.depth.today > x.depth.today ? y : x));
    const text = `Short for ${duration(worst.months)} at ${years(worst.startAgeMonths)}, by ${missingIn(now.points, worst)}`;
    return { text: longer ? `${text}; ${lasts}` : text, tone: 'worse' };
  }
  if (longer) return { text: upper(lasts), tone: b > a ? 'better' : 'worse' };

  const months = (c: Case) =>
    c.results.shortfalls.filter((s) => !s.lasting).reduce((sum, s) => sum + s.months, 0);
  const less = months(was) - months(now);
  if (less !== 0) {
    return less > 0
      ? {
          text: months(now) === 0 ? 'No shortage on the way' : `Short for ${duration(less)} less`,
          tone: 'better',
        }
      : { text: `Short for ${duration(-less)} longer`, tone: 'worse' };
  }

  // Nothing falls over, so compare what is left when work ends and at the very end.
  const stop = plan.retirementAge * 12;
  const moments = stop - start >= 24 && stop < end ? [stop, end] : [end];
  const changes = moments.map((at) => ({
    at,
    more: leftAt(now.points, at) - leftAt(was.points, at),
  }));
  const { at, more } = changes.reduce((x, y) => (Math.abs(y.more) > Math.abs(x.more) ? y : x));
  if (Math.abs(more) < 100)
    return deeper(was.points, now.points) ?? { text: 'Changes little', tone: 'same' };
  return {
    text: `${roughMoney(Math.abs(more))} ${more > 0 ? 'more' : 'less'} at ${years(at)}`,
    tone: more > 0 ? 'better' : 'worse',
  };
}
