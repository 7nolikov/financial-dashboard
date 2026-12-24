import { describe, expect, it } from 'vitest';
import { chartRows, drawnRows, placeLabels } from '../../src/components/chart-rows';
import { lifeEvents } from '../../src/components/events';
import { evaluate, type Plan } from '../../src/engine';
import { lastsUntil, missingAt } from '../../src/state/lasts';
import { expense, income, investment, plan } from '../engine/helpers';
import { PEOPLE } from '../people/people';

const chart = (p: Plan) => {
  const e = evaluate(p);
  const gaps = e.expected.results.shortfalls;
  const rows = chartRows(e, undefined, 'today');
  const yearly = [...p.incomes, ...p.expenses].some((f) => f.frequency === 'yearly');
  return { e, gaps, rows, yearly, line: drawnRows(rows, lifeEvents(p, e.expected), gaps, yearly) };
};

describe.each(PEOPLE)('the chart of $who', ({ plan: p }) => {
  const { rows, line, gaps, yearly } = chart(p);
  it('never shows money below zero, and marks every month without it (W13)', () => {
    for (const r of [...rows, ...line]) {
      expect(Math.min(r.spendable, r.cautious)).toBeGreaterThanOrEqual(0);
    }
    expect(rows.filter((r) => r.short).length).toBe(gaps.reduce((n, s) => n + s.months, 0));
  });
  it('draws the real figures, also at the peak (W17)', () => {
    const top = Math.max(...rows.map((r) => r.spendable), 1000);
    const off = Math.max(...rows.map((r, i) => Math.abs(r.spendable - line[i]!.spendable)));
    // Only a yearly amount is smoothed, by no more than about that amount.
    const amounts = [...p.incomes, ...p.expenses].filter((f) => f.frequency === 'yearly');
    expect(off).toBeLessThanOrEqual(yearly ? Math.max(...amounts.map((f) => f.amount)) : 0);
    expect(Math.max(...line.map((r) => r.spendable))).toBeGreaterThan(top * 0.95 - 1000);
  });
  it('draws a line that starts and ends on the real figures', () => {
    expect(line).toHaveLength(rows.length);
    expect(line[0]!.spendable).toBeCloseTo(rows[0]!.spendable, 6);
    expect(line.at(-1)!.spendable).toBeCloseTo(rows.at(-1)!.spendable, 6);
  });
});

describe('chart rows', () => {
  it('a long shortage is an amount a month, a short one a sum to bridge', () => {
    const shortUntil = (age: number) =>
      chart(
        plan({
          birthDate: '1986-01-15',
          cash: 0,
          incomes: [income(1000, { kind: 'other', fromAge: age })],
          expenses: [expense(500)],
        }),
      ).rows[6]!.short!;
    expect(shortUntil(45)).toMatchObject({ monthly: true });
    expect(shortUntil(45).amount).toBeCloseTo(500, 6);
    expect(shortUntil(41)).toMatchObject({ monthly: false });
    expect(shortUntil(41).amount).toBeCloseTo(3000, 6);
  });

  it('€1,000 out and €400 in from 93: €600 a month missing', () => {
    const { rows, e } = chart(
      plan({
        birthDate: '1933-01-15',
        cash: 0,
        incomes: [income(400, { kind: 'pension', fromAge: 67 })],
        expenses: [expense(1000)],
      }),
    );
    expect(missingAt(e.expected.points, 0, 'today')).toBeCloseTo(600, 6);
    expect(rows[5]).toMatchObject({ spendable: 0, short: { monthly: true } });
    expect(rows[5]!.short!.amount).toBeCloseTo(600, 6);
  });

  it('income once a year does not draw a saw', () => {
    const { rows, line } = chart(
      plan({
        cash: 50_000,
        incomes: [income(12_000, { frequency: 'yearly', kind: 'other' })],
        expenses: [expense(900)],
      }),
    );
    const turns = (of: typeof rows) =>
      of
        .slice(2)
        .filter(
          (r, i) =>
            (r.spendable - of[i + 1]!.spendable) * (of[i + 1]!.spendable - of[i]!.spendable) < 0,
        ).length;
    expect(turns(rows)).toBeGreaterThan(50);
    expect(turns(line)).toBeLessThan(5);
  });

  it('money that unlocks is a sharp jump in the line', () => {
    const { rows, line } = chart(
      plan({
        cash: 10_000,
        incomes: [income(1000, { kind: 'other' })],
        expenses: [expense(1000)],
        investments: [investment(50_000, { availableFromAge: 60 })],
      }),
    );
    const jump = (of: typeof rows) =>
      Math.max(...of.slice(1).map((r, i) => r.spendable - of[i]!.spendable));
    expect(jump(rows)).toBeGreaterThan(40_000);
    expect(jump(line)).toBeCloseTo(jump(rows), 0);
  });
});

describe('names above the chart', () => {
  it('moves two close names apart and keeps both', () => {
    expect(
      placeLabels(
        [
          { at: 30, width: 63 },
          { at: 48, width: 49 },
        ],
        -48,
        330,
      ),
    ).toEqual(['end', 'start']);
  });
  it('leaves out the least important when there is no room', () => {
    const three = [100, 101, 102].map((at) => ({ at, width: 60 }));
    expect(placeLabels(three, 0, 200).at(-1)).toBeNull();
  });
});

describe('how long money lasts in words', () => {
  it.each([
    [540, 540, 'less than a month'],
    [563, 540, '1 year 11 months'],
    [564, 540, 'age 47'],
    [null, 540, 'past 95'],
  ])('%s from %s is "%s"', (at, now, text) => {
    expect(lastsUntil(at, now, 95).text).toBe(text);
  });
});
