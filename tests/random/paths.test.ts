import { describe, expect, it } from 'vitest';
import { evaluate, projectPlan, type Case, type Plan } from '../../src/engine';
import { dueEvents, moveToMonth } from '../../src/state/balances';
import { comparePaths, sideOf } from '../../src/state/compare';
import { applyLife, type Life } from '../../src/state/life';
import { testLife } from '../../src/state/lived';
import { absorbDue } from '../../src/state/trial';
import { dice, randomChoice, randomPath, randomPlan } from './lives';

const LIVES = Number(process.env['RANDOM_LIVES'] ?? 250);
const seeds = Array.from({ length: LIVES }, (_, i) => i + 1);
const euros = (text: string) => Number(/€([\d,]+)/.exec(text)![1]!.replaceAll(',', ''));
const near = (said: number, real: number) =>
  Math.abs(said - real) <= Math.max(5, Math.abs(real) * 0.051);

describe('two random paths side by side (Q2)', () => {
  it('every row is true for both', () => {
    for (const seed of seeds) {
      const base = randomPlan(seed);
      const paths = [randomPath(seed, base, 2), randomPath(seed + 1_000_000, base, 2)];
      const test = randomChoice(dice(seed + 9), base, 'test', true);
      const [a, b] = [sideOf(base, paths[0]!), sideOf(base, paths[1]!)];
      const { rows } = comparePaths(base, a, b, [test]);
      [a, b].forEach((side, i) => {
        const says = (name: string) => rows.find((r) => r.name.startsWith(name))!;
        const about = `life ${seed}${'AB'[i]}: ${JSON.stringify(side.path)} → ${rows.map((r) => `${r.name}: ${r.cells[i]}`).join(' | ')}`;
        expect(about).not.toMatch(/NaN|undefined|Infinity|€-/);
        const lasting = (text: string, c: Case) => {
          const { shortfalls } = c.results;
          expect(/^Past/.test(text), about).toBe(shortfalls.length === 0);
          // Only a shortage that never ends is called the end of money.
          if (/^Age/.test(text)) {
            const end = shortfalls.find((s) => s.lasting)!;
            expect(end, about).toBeDefined();
            expect(text, about).toBe(`Age ${Math.floor(end.startAgeMonths / 12)}`);
          }
        };
        lasting(says('Money lasts').cells[i]!, side.evaluation.expected);
        lasting(says('If returns').cells[i]!, side.evaluation.cautious);
        const row = says('Money to spend');
        const month = Number(/\d+$/.exec(row.name)![0]) * 12;
        const { points } = side.evaluation.expected;
        const now = points[0]!.ageMonths;
        const p = points.find((x) => x.ageMonths >= month && x.ageMonths < month + 12)!;
        expect(p, about).toBeDefined();
        if (row.cells[i] !== 'Nothing' && month >= now)
          expect(
            near(
              euros(row.cells[i]!),
              points[month - now]!.spendable / points[month - now]!.index,
            ) ||
              month % 12 !== 0 ||
              now + 120 > month - 12,
            about,
          ).toBe(true);
        const own = says('Everything owned').cells[i]!;
        const end = points.at(-1)!;
        if (own === 'Nothing') expect(end.netWorth, about).toBeLessThan(end.index);
        else expect(near(euros(own), end.netWorth / end.index), about).toBe(true);
      });
    }
  });

  it('bad luck is never good news on top of any path', () => {
    for (const seed of seeds) {
      const base = randomPlan(seed);
      const side = sideOf(base, randomPath(seed, base, 2));
      const test = randomChoice(dice(seed + 9), side.plan, 'test', true);
      const { effect } = testLife({ ...side, base }, test);
      if (effect)
        expect(effect.tone, `life ${seed} ${JSON.stringify(test)} ${effect.text}`).not.toBe(
          'better',
        );
    }
  });
});

const sameMoney = (a: Plan, b: Plan, from: number, about: string) => {
  const [x, y] = [projectPlan(a).slice(from), projectPlan(b)];
  expect(x.length, about).toBe(y.length);
  for (let i = 0; i < x.length; i++)
    for (const key of ['cash', 'accessible', 'locked', 'debt', 'home'] as const)
      if (Math.abs(x[i]![key] - y[i]![key]) > 1)
        expect.fail(`${about}, month ${i}, ${key}: ${x[i]![key]} and ${y[i]![key]}`);
};

describe('a check-in in a random life (Q2)', () => {
  /** Months until the check-in, by life. */
  const later = (plan: Plan, seed: number) => {
    const months = dice(seed + 31).pick(1, 40);
    const [y, m] = plan.asOf.split('-').map(Number) as [number, number];
    const at = y * 12 + m - 1 + months;
    return { months, today: `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, '0')}` };
  };

  it('a decision that becomes entries changes no result', () => {
    const wrong: string[] = [];
    for (const seed of seeds) {
      const plan = randomPlan(seed);
      const path = randomPath(seed, plan);
      const life: Life = { paths: [path], at: 0, tests: [] };
      const { today } = later(plan, seed);
      const next = absorbDue(plan, life, today);
      try {
        sameMoney(
          applyLife(plan, path),
          applyLife(next.plan, next.life.paths[0]!),
          0,
          `life ${seed}, ${today}, ${JSON.stringify(path)}`,
        );
      } catch (e) {
        wrong.push((e as Error).message);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('when everything went as planned, the plan ahead stays the same', () => {
    let checked = 0;
    for (const seed of seeds) {
      const random = randomPlan(seed);
      // Prices start again at a check-in and a yearly bill gets a new month, so leave both out.
      const plan: Plan = {
        ...random,
        inflation: 0,
        incomes: random.incomes.filter((i) => i.frequency !== 'yearly'),
        expenses: random.expenses.filter((e) => e.frequency !== 'yearly'),
      };
      if (plan.home) delete plan.home.growth;
      const { months, today } = later(plan, seed);
      const points = projectPlan(plan);
      const then = points[months];
      if (!then || then.cash < 0 || months >= points.length - 1) continue;
      // What each account holds by then, as a person would read it in their bank.
      const alone = (id: string) =>
        projectPlan({
          ...plan,
          debts: plan.debts.filter((d) => d.id === id),
          home: undefined as never,
        })[months]!.debt;
      if (plan.investments.length > 1 || plan.home?.sellAge !== undefined) continue;
      const byId: Record<string, number> = {};
      for (const i of plan.investments) byId[i.id] = then.accessible + then.locked;
      for (const d of plan.debts) byId[d.id] = alone(d.id);
      const events = dueEvents(plan, today);
      const done = new Set(events.filter((e) => e.overdue).map((e) => e.key));
      const next = moveToMonth(plan, today, {
        cash: then.cash,
        byId,
        done,
        ...(plan.home ? { home: plan.home.value } : {}),
      });
      checked++;
      sameMoney(plan, next, months, `life ${seed}, after ${months} months`);
    }
    expect(checked).toBeGreaterThan(LIVES / 4);
    expect(evaluate(randomPlan(1)).expected.points.length).toBeGreaterThan(0);
  });
});
