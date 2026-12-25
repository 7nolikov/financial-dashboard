import { describe, expect, it } from 'vitest';
import { evaluate, projectPlan, summarize, type Plan } from '../../src/engine';
import { applyLife } from '../../src/state/life';
import { readPlan } from '../../src/state/validate';
import { randomPath, randomPlan } from './lives';
import { secondEngine } from './second-engine';

/** How many lives; more with RANDOM_LIVES=5000 pnpm test tests/random. */
const LIVES = Number(process.env['RANDOM_LIVES'] ?? 400);
const seeds = Array.from({ length: LIVES }, (_, i) => i + 1);
const lived = (seed: number): Plan => {
  const plan = randomPlan(seed);
  return applyLife(plan, randomPath(seed, plan));
};

describe('random lives (Q1)', () => {
  it('are valid plans, and differ', () => {
    const verdicts = new Set<string>();
    for (const seed of seeds) {
      const plan = randomPlan(seed);
      expect(readPlan(plan), `life ${seed}`).toEqual(plan);
      verdicts.add(evaluate(plan).verdict);
    }
    expect([...verdicts].sort()).toEqual(['expected-only', 'holds', 'short']);
  });

  it('a second calculation from the text of ADR-0003 gives the same euros every month', () => {
    for (const seed of seeds) {
      const plan = lived(seed);
      const points = projectPlan(plan).slice(1);
      const other = secondEngine(plan);
      expect(points.length, `life ${seed}`).toBe(other.length);
      points.forEach((p, i) => {
        const o = other[i]!;
        for (const [name, a, b] of [
          ['cash', p.cash, o.cash],
          ['open investments', p.accessible, o.free],
          ['locked investments', p.locked, o.locked],
          ['debt', p.debt, o.debt],
          ['home', p.home, o.home],
        ] as const) {
          // A cent, or a billionth of a very large sum.
          const allowed = Math.max(0.01, Math.abs(b) * 1e-9);
          if (!(Math.abs(a - b) <= allowed))
            expect.fail(`life ${seed}, month ${i + 1}, ${name}: ${a} and ${b}`);
        }
      });
    }
  });

  it('money appears and disappears nowhere (C3)', () => {
    for (const seed of seeds) {
      const points = projectPlan(lived(seed));
      points.slice(1).forEach((p, i) => {
        const change =
          p.interest -
          p.shortfallGrowth +
          p.income -
          p.expenses -
          p.debtPayments -
          p.contributions +
          p.withdrawals +
          p.loanProceeds +
          p.homeSale -
          p.homePurchase -
          p.debtRepaidFromSale;
        const off = p.cash - points[i]!.cash - change;
        if (Math.abs(off) > 0.01) expect.fail(`life ${seed}, month ${i + 1}: ${off}`);
      });
    }
  });

  it('more money never makes a life worse, and more spending never better', () => {
    const until = (p: Plan) =>
      summarize(p, projectPlan(p)).shortfalls[0]?.startAgeMonths ?? Infinity;
    for (const seed of seeds) {
      // A locked pension can take money out of reach, so more saving there can hurt early.
      const plan = lived(seed);
      const open = {
        ...plan,
        investments: plan.investments.map(({ availableFromAge: _, ...i }) => i),
      };
      const extra = { id: 'extra', label: 'Extra', amount: 100, frequency: 'monthly' as const };
      const now = until(open);
      expect(
        until({ ...open, cash: open.cash + 5000 }),
        `life ${seed}, cash`,
      ).toBeGreaterThanOrEqual(now);
      expect(
        until({ ...open, incomes: [...open.incomes, { ...extra, kind: 'other' }] }),
        `life ${seed}, income`,
      ).toBeGreaterThanOrEqual(now);
      expect(
        until({ ...open, expenses: [...open.expenses, extra] }),
        `life ${seed}, spending`,
      ).toBeLessThanOrEqual(now);
    }
  });
});
