import { expect, it } from 'vitest';
import { evaluate } from '../../src/engine';
import { EXAMPLES } from '../../src/state/examples';
import { verdict } from '../../src/state/verdict';

const get = (id: string) => {
  const example = EXAMPLES.find((e) => e.id === id)!;
  const plan = example.build('2026-01');
  return { ...example, plan, results: evaluate(plan).expected.results };
};

it('every example says its age, and the age is right (W15)', () => {
  for (const e of EXAMPLES) {
    const age = evaluate(e.build('2026-01')).expected.results.ageMonths / 12;
    expect(e.summary).toContain(`Age ${age}`);
  }
});

it('the renter puts €350 a month aside', () => {
  const { summary, results } = get('renter');
  expect(summary).toContain('€350');
  expect(results.monthlyMargin).toBeCloseTo(350, 0);
});

it('the homeowner has between 22 and 23 years of the mortgage left', () => {
  const { summary, results } = get('homeowner');
  expect(summary).toContain('almost 23 years');
  const { debtFree } = results;
  if (debtFree.status !== 'age') throw new Error('never repaid');
  const left = (debtFree.ageMonths - results.ageMonths) / 12;
  expect(left).toBeGreaterThan(22.5);
  expect(left).toBeLessThan(23);
});

it('the pensioner spends a little more than the pension', () => {
  const { results } = get('pensioner');
  expect(results.monthlyMargin).toBeLessThan(0);
  expect(results.monthlyMargin).toBeGreaterThan(-200);
});

it('the person without a job lives on benefits that end', () => {
  const { plan } = get('no-job');
  expect(plan.incomes.some((i) => i.kind === 'employment')).toBe(false);
  expect(plan.incomes.find((i) => i.id === 'benefit')!.toAge).toBe(46);
});

it('examples differ: not mostly red, and not mostly investors', () => {
  const plans = EXAMPLES.map((e) => e.build('2026-01'));
  const seen = plans.map((p) => verdict(p, evaluate(p)));
  expect(seen.filter((v) => v === 'short').length).toBeLessThanOrEqual(3);
  expect(new Set(seen).size).toBeGreaterThanOrEqual(3);
  expect(plans.filter((p) => p.investments.length).length).toBeLessThanOrEqual(3);
});
