import { describe, expect, it } from 'vitest';
import { evaluate, outlook, type Plan } from '../../src/engine';
import { nextSteps } from '../../src/state/next-steps';
import {
  applyTrial,
  facts,
  findWays,
  leverLimits,
  NO_TRIAL,
  type Trial,
} from '../../src/state/trial';
import { ageRange } from '../../src/state/range';
import { verdict } from '../../src/state/verdict';
import { readPlan } from '../../src/state/validate';
import { PEOPLE } from './people';

const holds = (plan: Plan, levers: Partial<Trial>, cautious: boolean) => {
  const e = evaluate(applyTrial(plan, { ...NO_TRIAL, ...levers }));
  return (cautious ? e.cautious : e.expected).results.shortfalls.length === 0;
};

it('there are fifty different people with valid plans', () => {
  expect(new Set(PEOPLE.map((p) => p.who)).size).toBe(50);
  for (const { plan } of PEOPLE) expect(readPlan(plan)).toEqual(plan);
});

describe.each(PEOPLE)('$who', ({ plan, first }) => {
  const evaluation = evaluate(plan);
  const steps = nextSteps(plan, evaluation, plan.asOf);
  const f = facts(plan);
  const state = outlook(plan, evaluation);

  it(`hears about "${first}" first`, () => {
    expect(steps[0]!.id, steps.map((s) => `${s.id}: ${s.title}`).join('\n')).toBe(first);
  });

  it('gets a label that holds up (W14)', () => {
    const label = verdict(plan, evaluation);
    const { shortfalls, ageMonths } = evaluation.expected.results;
    if (label === 'holds') expect(ageRange(plan).low).toBeNull();
    if (label === 'nearly') {
      expect(shortfalls[0]!.startAgeMonths - ageMonths).toBeGreaterThanOrEqual(60);
    }
    // The label and the advice below it say the same.
    if (label === 'tight') expect(steps.map((s) => s.title)).not.toContain('You have room');
  });

  it('gets words without broken numbers', () => {
    const text = steps.map((s) => `${s.title} ${s.text}`).join(' ');
    expect(text).not.toMatch(
      /NaN|Infinity|undefined|null|-€|€-|−€|€0 (more|left|a month (after|in a))/,
    );
  });

  it('is never pushed towards something that does not fit', () => {
    for (const { action, id } of steps) {
      const t = action?.trial;
      if (!t) continue;
      expect(t.investCash).toBe(false);
      if (f.retired) expect([t.invest, t.retireAt]).toEqual([0, undefined]);
      if (plan.retirementAge - f.age < 10) expect(t.invest).toBe(0);
      if (id === 'gap' && -t.spend > f.everyday * 0.15) {
        // A deep cut only when nothing milder is enough on its own.
        const mild = findWays(plan).ways.filter(
          (w) => w.shortAt === null && !['spend', 'cash', 'together'].includes(w.id),
        );
        expect(mild).toEqual([]);
      }
      if (id === 'gap') expect(-t.spend).toBeLessThanOrEqual(f.everyday * 0.2);
      if (!f.working && !f.betweenJobs) expect(t.payDebt).toBe(0);
      const limits = leverLimits(plan, t);
      expect(t.earn).toBeLessThanOrEqual(limits.earn.max);
      expect(t.invest).toBeLessThanOrEqual(limits.invest);
      expect(t.payDebt).toBeLessThanOrEqual(limits.payDebt);
    }
  });

  it('does not run out of money sooner by following a step', () => {
    const start = evaluation.expected.results.shortfalls[0]?.startAgeMonths ?? Infinity;
    for (const { action, id } of steps) {
      if (!action?.trial) continue;
      const after = evaluate(applyTrial(plan, action.trial)).expected.results.shortfalls[0];
      expect(after?.startAgeMonths ?? Infinity, id).toBeGreaterThanOrEqual(start);
    }
  });

  it('is not told to fill a buffer while living on savings', () => {
    if (f.working || evaluation.expected.results.monthlyMargin > -1) return;
    expect(steps.map((s) => s.id)).not.toContain('buffer');
  });

  it('gets promises that come true', () => {
    if (state === 'unknown') return;
    const { goal, ways } = findWays(plan);
    for (const w of ways) {
      expect(holds(plan, w.levers, goal !== 'expected'), w.title).toBe(w.shortAt === null);
    }
    const gap = steps.find((s) => s.id === 'gap');
    if (gap && /Then (it|money)/.test(gap.text)) {
      expect(holds(plan, gap.action!.trial!, state === 'tight')).toBe(true);
    }
    const work = steps.find((s) => s.id === 'work');
    const carries = /about €([\d,]+) would carry/.exec(work?.text ?? '');
    if (carries) {
      expect(holds(plan, { earn: Number(carries[1]!.replace(',', '')) }, false)).toBe(true);
    }
  });

  it('is offered something whenever money falls short', () => {
    if (state !== 'short' && state !== 'nearly') return;
    expect(findWays(plan).ways.length).toBeGreaterThan(0);
  });

  it('hears about expensive debt early', () => {
    if (!plan.debts.some((d) => d.rate >= 0.08 && d.startAge === undefined)) return;
    expect(steps.slice(0, 3).map((s) => s.id)).toContain('debt');
  });

  it('sees the same money left each month on both screens', () => {
    expect(f.room + f.saving).toBeCloseTo(evaluation.expected.results.monthlyMargin, 6);
  });
});
