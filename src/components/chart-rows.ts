import type { Evaluation, MonthPoint, Shortfall } from '../engine';
import { isAtOnce } from '../state/answer';
import { isLong, missingAt } from '../state/lasts';
import type { LifeEvent } from './events';

export type Key = 'spendable' | 'cautious' | 'netWorth' | 'debt' | 'before';
export type Row = {
  ageMonths: number;
  /** What is missing this month, or null while money lasts. */
  short: { amount: number; monthly: boolean } | null;
} & Record<Key, number>;

const within = (month: number, s: Shortfall) =>
  month > s.startAgeMonths && month <= s.startAgeMonths + s.months;

/**
 * The figures behind the chart, one per month. Money stops at zero: nobody lends
 * a plan the difference, so what is missing is given as an amount, not as a debt.
 */
export function chartRows(
  { expected, cautious }: Evaluation,
  before: Evaluation | undefined,
  mode: 'today' | 'future',
): Row[] {
  const euro = (p: MonthPoint, v: number) => (mode === 'today' ? v / p.index : v);
  const { shortfalls } = expected.results;
  return expected.points.map((p, i) => {
    const c = cautious.points[i]!;
    const gap = shortfalls.find((s) => within(p.ageMonths, s));
    // One payment that cannot be made is a sum. Only a lasting shortage goes on as a monthly one.
    const isSum =
      gap !== undefined &&
      isAtOnce(expected.points, gap) &&
      (!gap.lasting || p.ageMonths === gap.startAgeMonths + 1);
    const monthly = gap && !isSum && isLong(gap) ? missingAt(expected.points, i - 1, mode) : 0;
    return {
      ageMonths: p.ageMonths,
      short: gap
        ? monthly >= 1
          ? { amount: monthly, monthly: true }
          : { amount: euro(p, Math.max(0, -p.spendable)), monthly: false }
        : null,
      spendable: euro(p, Math.max(0, p.spendable)),
      cautious: euro(c, Math.max(0, c.spendable)),
      netWorth: euro(p, p.netWorth - Math.min(0, p.spendable)),
      debt: euro(p, p.debt),
      before: before ? euro(p, Math.max(0, before.expected.points[i]!.spendable)) : 0,
    };
  });
}

/**
 * The line to draw. Money that comes or goes once a year would turn it into a saw, so then
 * it joins one value a year, plus every month in which something changes. Without such
 * amounts the line is the figures themselves.
 */
export function drawnRows(
  rows: Row[],
  events: LifeEvent[],
  gaps: Shortfall[],
  yearly: boolean,
): Row[] {
  if (!yearly) return rows;
  const now = rows[0]!.ageMonths;
  const end = rows.length - 1;
  const keep = new Set([0, end]);
  for (let i = 12; i < end; i += 12) keep.add(i);
  for (const e of events) if (e.ageMonths - now > 0) keep.add(Math.min(end, e.ageMonths - now));
  const sharp = [
    ...events.filter((e) => e.jump).map((e) => e.ageMonths),
    ...gaps.flatMap((s) => [s.startAgeMonths, s.startAgeMonths + s.months]),
  ];
  for (const month of sharp)
    for (const i of [month - now - 1, month - now, month - now + 1])
      if (i > 0 && i < end) keep.add(i);
  const stops = [...keep].sort((a, b) => a - b);

  let next = 1;
  return rows.map((row, i) => {
    while (next < stops.length - 1 && i > stops[next]!) next++;
    if (end === 0) return row;
    const [a, b] = [stops[next - 1]!, stops[next]!];
    const t = (i - a) / (b - a);
    const mix = (k: Key) => rows[a]![k] + (rows[b]![k] - rows[a]![k]) * t;
    return {
      ...row,
      spendable: mix('spendable'),
      cautious: mix('cautious'),
      netWorth: mix('netWorth'),
      debt: mix('debt'),
      before: mix('before'),
    };
  });
}

export type Anchor = 'middle' | 'start' | 'end';

/**
 * Where names above the plot go so that none overlap: as many as fit, the first ones
 * before the others, and centred on their line where possible.
 */
export function placeLabels(
  wanted: { at: number; width: number }[],
  from: number,
  to: number,
): (Anchor | null)[] {
  let best: { score: number; places: (Anchor | null)[] } = { score: -1, places: [] };
  const search = (i: number, places: (Anchor | null)[], taken: number[][], score: number) => {
    if (i === wanted.length) {
      if (score > best.score) best = { score, places };
      return;
    }
    const { at, width } = wanted[i]!;
    for (const anchor of ['middle', 'start', 'end'] as const) {
      const left = at - (anchor === 'middle' ? width / 2 : anchor === 'end' ? width : 0);
      const right = left + width;
      if (left < from || right > to) continue;
      if (taken.some(([a, b]) => left < b! + 4 && right > a! - 4)) continue;
      const worth = 100 - i + (anchor === 'middle' ? 0.1 : 0);
      search(i + 1, [...places, anchor], [...taken, [left, right]], score + worth);
    }
    search(i + 1, [...places, null], taken, score);
  };
  search(0, [], [], 0);
  return best.places;
}
