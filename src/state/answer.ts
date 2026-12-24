import type { Case, Evaluation, MonthPoint, Plan, Shortfall } from '../engine';
import { duration, roughMoney, years } from '../ui/format';
import { isLong, lastsUntil, missingAt } from './lasts';

/** The answer about a whole life: does money last, and when is it hardest (ADR-0010)? */

/** A passing shortage this long is no longer something to bridge. */
const LONG = 24;

/**
 * How it ends. A year without pay is not the end of someone's money, so a shortage that
 * passes is only the answer when nothing worse follows, or when it lasts for years.
 */
export function answerOf(results: Case['results'], goal: number) {
  const { shortfalls, ageMonths } = results;
  const first = shortfalls[0];
  const gap = first && first.months < LONG ? (shortfalls.find((s) => s.lasting) ?? first) : first;
  const passing = gap !== undefined && !gap.lasting;
  const { soon, text } = lastsUntil(gap?.startAgeMonths, ageMonths, goal);
  return {
    gap,
    /** A shorter shortage that comes before the one in the answer. */
    early: first === gap ? undefined : first,
    passing,
    soon: soon && !passing,
    text: passing ? `${duration(gap.months)} at age ${years(gap.startAgeMonths)}` : text,
    /** The first month without enough money, for comparing two answers. */
    until: first?.startAgeMonths ?? Infinity,
  };
}

/** What a shortage takes: an amount a month when it is long, the sum to bridge when not. */
export function missingIn(
  points: MonthPoint[],
  gap: Shortfall,
  mode: 'today' | 'future' = 'today',
): string {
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

/** What one decision does to a life, in the words that say most about it. */
export function impact(before: Evaluation, after: Evaluation, plan: Plan): Impact {
  const [was, now] = [before.expected, after.expected];
  const end = plan.planningAge * 12;
  const lastingFrom = (c: Case) => c.results.shortfalls.find((s) => s.lasting)?.startAgeMonths;
  const [a, b] = [lastingFrom(was) ?? end, lastingFrom(now) ?? end];
  const parts: string[] = [];
  let score = 0;

  const passing = (c: Case) => c.results.shortfalls.filter((s) => !s.lasting);
  const months = (c: Case) => passing(c).reduce((sum, s) => sum + s.months, 0);
  const extra = months(now) - months(was);
  if (extra > 0) {
    const worst = passing(now).reduce((x, y) => (y.depth.today > x.depth.today ? y : x));
    parts.push(
      `short for ${duration(worst.months)} at ${years(worst.startAgeMonths)}, by ${missingIn(now.points, worst)}`,
    );
    score -= 1;
  } else if (extra < 0 && months(now) === 0 && b >= a) {
    parts.push('no shortage on the way');
    score += 1;
  }
  if (Math.abs(b - a) >= 6) {
    parts.push(
      b === end && lastingFrom(now) === undefined
        ? `money lasts past ${plan.planningAge}`
        : `money lasts ${duration(Math.abs(b - a))} ${b > a ? 'longer' : 'less'}`,
    );
    score += b > a ? 2 : -2;
  }
  if (parts.length === 0) {
    // Nothing falls over, so compare what is left when work ends and at the very end.
    const stop = plan.retirementAge * 12;
    const moments = stop - was.results.ageMonths >= 24 && stop < end ? [stop, end] : [end];
    const changes = moments.map((at) => ({
      at,
      more: leftAt(now.points, at) - leftAt(was.points, at),
    }));
    const { at, more } = changes.reduce((x, y) => (Math.abs(y.more) > Math.abs(x.more) ? y : x));
    if (Math.abs(more) < 100) return { text: 'Changes little', tone: 'same' };
    parts.push(`${roughMoney(Math.abs(more))} ${more > 0 ? 'more' : 'less'} at ${years(at)}`);
    score = more > 0 ? 1 : -1;
  }
  const text = parts.join('; ');
  return {
    text: text.charAt(0).toUpperCase() + text.slice(1),
    tone: score > 0 ? 'better' : score < 0 ? 'worse' : 'same',
  };
}
