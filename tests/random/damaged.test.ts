import { describe, expect, it } from 'vitest';
import { evaluate } from '../../src/engine';
import { answerOf } from '../../src/state/answer';
import { applyLife, currentPath, readLife } from '../../src/state/life';
import { nextSteps } from '../../src/state/next-steps';
import { planFromFile, planFromHash, planLink, planToFile } from '../../src/state/transfer';
import { dice, randomPath, randomPlan } from './lives';

const LIVES = Number(process.env['RANDOM_LIVES'] ?? 300);
const NASTY: unknown[] = [
  null,
  '',
  'x',
  -1,
  0,
  1e308,
  -1e308,
  1.5,
  999,
  true,
  [],
  {},
  [null],
  '2026-13',
  '<b>',
  '__proto__',
];

/** Replaces, removes or repeats a few values anywhere in the data. */
function damage(data: unknown, seed: number): unknown {
  const d = dice(seed);
  const copy: unknown = JSON.parse(JSON.stringify(data));
  for (let n = d.pick(1, 6); n > 0; n--) {
    let at = copy as Record<string, unknown>;
    for (let depth = d.pick(0, 4); depth > 0; depth--) {
      const inner = Object.values(at).filter((v) => typeof v === 'object' && v !== null);
      if (inner.length === 0) break;
      at = d.one(inner) as Record<string, unknown>;
    }
    const keys = Object.keys(at);
    if (keys.length === 0) continue;
    const key = d.one(keys);
    if (d.chance(0.2)) delete at[key];
    else at[key] = d.chance(0.2) ? at[d.one(keys)] : d.one(NASTY);
  }
  return copy;
}

describe('damaged data (Q3)', () => {
  it('is refused, or becomes a plan with an answer', () => {
    let opened = 0;
    for (let seed = 1; seed <= LIVES; seed++) {
      const plan = randomPlan(seed);
      const life = { paths: [randomPath(seed, plan)], at: 0, tests: [] };
      const file = JSON.parse(planToFile(plan, { life })) as unknown;
      const read = planFromFile(JSON.stringify(damage(file, seed)));
      if (!read) continue;
      opened++;
      const path = currentPath(read.life);
      const lived = applyLife(read.plan, path);
      const evaluation = evaluate(lived);
      for (const p of evaluation.cautious.points.concat(evaluation.expected.points))
        for (const [name, n] of Object.entries(p))
          if (!Number.isFinite(n)) expect.fail(`life ${seed}: ${name} is ${n}`);
      expect(answerOf(evaluation.expected, read.plan.planningAge).text).not.toMatch(/NaN|undef/);
      expect(
        nextSteps(read.plan, evaluation, '2026-12', read.decisions, path).length,
      ).toBeGreaterThan(0);
      // Reading what was read changes nothing: the gate is stable.
      expect(readLife(read.life)).toEqual(read.life);
    }
    expect(opened).toBeGreaterThan(LIVES / 2);
  });

  it('a link with a missing or wrong letter never fails', () => {
    for (let seed = 1; seed <= LIVES; seed++) {
      const d = dice(seed);
      const hash = new URL(planLink(randomPlan(seed))).hash;
      const at = d.pick(6, hash.length - 1);
      const other = d.one(['', 'A', '%', '€', '=']);
      const read = planFromHash(hash.slice(0, at) + other + hash.slice(at + 1), '2026-12');
      if (read)
        expect(Number.isFinite(evaluate(read.plan).expected.points.at(-1)!.cash)).toBe(true);
    }
  });
});
