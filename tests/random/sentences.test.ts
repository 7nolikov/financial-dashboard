import { describe, expect, it } from 'vitest';
import { evaluate, outlook, type Case, type MonthPoint } from '../../src/engine';
import { answerOf, impact, missingIn } from '../../src/state/answer';
import { earliestAge, fitOf, shortageText, wayOut } from '../../src/state/fit';
import { applyLife, layLife, type Choice } from '../../src/state/life';
import { nextSteps } from '../../src/state/next-steps';
import { applyTrial, findWays, NO_TRIAL } from '../../src/state/trial';
import { dice, randomChoice, randomPath, randomPlan } from './lives';

/** What the app says must be true for lives nobody thought of. */
const LIVES = Number(process.env['RANDOM_LIVES'] ?? 250);
const seeds = Array.from({ length: LIVES }, (_, i) => i + 1);

const readable = (text: string, about: string) => {
  expect(text, about).not.toMatch(
    /NaN|Infinity|undefined|null|\[object|€-|-€|€0 (more|less)| {2}| \.|\.\./,
  );
  expect(text.trim().length, about).toBeGreaterThan(0);
};
const unpaid = (points: MonthPoint[]) =>
  points.reduce((sum, p) => sum + (p.cash < -0.005 ? 1 : 0), 0);
const lastingFrom = (c: Case) =>
  c.results.shortfalls.find((s) => s.lasting)?.startAgeMonths ?? Infinity;

const cases = seeds.map((seed) => {
  const plan = randomPlan(seed);
  const path = randomPath(seed, plan, 2);
  const d = dice(seed + 5_000_000);
  const isTest = d.chance(0.25);
  const choice = randomChoice(d, applyLife(plan, path), 'extra', isTest);
  const about = `life ${seed}: ${[...path, choice].map((c) => `${c.kind} ${JSON.stringify(c.values)}`).join(', ')}`;
  return { seed, plan, path, choice, isTest, about };
});

describe('sentences about random lives (Q2)', () => {
  it('the answer names the right age and the right amount', () => {
    for (const { plan, path, about } of cases) {
      const { expected } = evaluate(applyLife(plan, path));
      const answer = answerOf(expected, plan.planningAge);
      readable(answer.text, about);
      expect(answer.gap === undefined, about).toBe(expected.results.shortfalls.length === 0);
      if (!answer.gap) continue;
      const year = Math.floor(answer.gap.startAgeMonths / 12);
      if (!answer.soon) expect(answer.text, about).toContain(String(year));
      readable(missingIn(expected.points, answer.gap), about);
      expect(answer.passing, about).toBe(
        expected.points.at(-1)!.cash >= -0.005 || !answer.gap.lasting,
      );
    }
  });

  it('good news is good and bad news is bad', () => {
    for (const { plan, path, choice, isTest, about } of cases) {
      const { plan: after, steps } = layLife(plan, [...path, choice]);
      if (steps.find((s) => s.choice.id === choice.id)!.blocked) continue;
      const [was, now] = [evaluate(applyLife(plan, path)), evaluate(after)];
      const effect = impact(was, now, after, isTest);
      const said = `${about} → ${effect.text}`;
      readable(effect.text, said);
      const [a, b] = [was.expected, now.expected];
      const longer = unpaid(b.points) - unpaid(a.points);
      if (effect.tone === 'better') {
        expect(isTest, said).toBe(false);
        expect(lastingFrom(b), said).toBeGreaterThanOrEqual(lastingFrom(a) - 6);
        expect(longer, said).toBeLessThanOrEqual(6);
      }
      if (effect.text === 'Changes little') expect(Math.abs(longer), said).toBeLessThanOrEqual(6);
      const left = /^€([\d,]+) (more|less) at (\d+)$/.exec(effect.text);
      if (left) {
        const month = Number(left[3]) * 12;
        const at = (c: Case) => {
          const p = c.points.find((x) => x.ageMonths === month)!;
          return Math.max(0, p.spendable) / p.index;
        };
        const change = at(b) - at(a);
        expect(change > 0 ? 'more' : 'less', said).toBe(left[2]);
        const amount = Number(left[1]!.replaceAll(',', ''));
        expect(Math.abs(amount - Math.abs(change)), said).toBeLessThanOrEqual(
          Math.max(5, Math.abs(change) * 0.051),
        );
      }
    }
  });

  it('what would work instead really works', () => {
    for (const { plan, path, choice, about } of cases) {
      const all = [...path, choice];
      const fit = fitOf(plan, all, choice);
      if (!fit) continue;
      const said = `${about} → ${shortageText(fit)} ${wayOut(choice.kind, fit)}`;
      readable(said, said);
      const works = (values: Choice['values']) => {
        const other = { ...choice, values: { ...choice.values, ...values } };
        const { plan: next, steps } = layLife(plan, [...path, other]);
        const step = steps.find((s) => s.choice.id === other.id)!;
        expect(step.blocked, said).toBeNull();
        const from = step.values['age']! * 12;
        const until = Math.min(next.planningAge * 12, Math.max(next.retirementAge * 12, from + 24));
        const short = evaluate(next).expected.points.filter(
          (p) => p.ageMonths > from && p.ageMonths <= until && p.cash < -0.005,
        );
        expect(short.length, `${said} | ${JSON.stringify(values)}`).toBe(0);
      };
      if (fit.age !== null) works({ age: fit.age });
      if (fit.size) works(fit.size.change);
      expect(fit.age, said).toBe(earliestAge(plan, all, choice));
    }
  });

  it('a way to the goal that is called enough is enough', () => {
    for (const { plan, path, about } of cases.slice(0, Math.ceil(LIVES / 2))) {
      const { goal, ways } = findWays(plan, path);
      for (const w of ways) {
        const said = `${about} → ${goal} ${w.title}`;
        readable(w.title, said);
        const e = evaluate(applyTrial(plan, { ...NO_TRIAL, ...w.levers }, path));
        const c = goal === 'expected' ? e.expected : e.cautious;
        expect(c.results.shortfalls[0]?.startAgeMonths ?? null, said).toBe(w.shortAt);
      }
    }
  });

  it('there is always one clear next step', () => {
    for (const { plan, path, about } of cases.slice(0, Math.ceil(LIVES / 2))) {
      const lived = applyLife(plan, path);
      const evaluation = evaluate(lived);
      const steps = nextSteps(plan, evaluation, plan.asOf, [], path);
      expect(steps.length, about).toBeGreaterThan(0);
      for (const s of steps)
        readable(`${s.title}. ${s.text.replace(/\.$/, '')}`, `${about} → ${s.title}: ${s.text}`);
      const fine = ['tight', 'holds'].includes(outlook(lived, evaluation));
      if (!fine) expect(steps[0]!.title, about).not.toMatch(/on track|have room/);
    }
  });
});
