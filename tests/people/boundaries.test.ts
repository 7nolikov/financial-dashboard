import { describe, expect, it } from 'vitest';
import { evaluate, outlook, type Plan } from '../../src/engine';
import { nextSteps } from '../../src/state/next-steps';
import {
  NO_TRIAL,
  applyTrial,
  facts,
  findWays,
  gentlest,
  leverLimits,
  type Way,
} from '../../src/state/trial';
import { debt, expense, income, investment, plan } from '../engine/helpers';

/** Every threshold of the advice: just below, exactly on it and just above. */
const ids = (p: Plan) => nextSteps(p, evaluate(p), p.asOf).map((s) => s.id);
const step = (p: Plan, id: string) => nextSteps(p, evaluate(p), p.asOf).find((s) => s.id === id);
const pension = (amount: number, over = {}) =>
  income(amount, { kind: 'pension', fromAge: 67, ...over });
const worker = (over: Partial<Plan> = {}) =>
  plan({ cash: 9000, incomes: [income(2000), pension(1200)], expenses: [expense(1500)], ...over });
const pensioner = (over: Partial<Plan> = {}) =>
  plan({ birthDate: '1954-01-15', incomes: [pension(1000)], expenses: [expense(1100)], ...over });

describe('thresholds', () => {
  it.each([
    [1499, '1 month'],
    [1500, '3 months'],
    [1501, '3 months'],
    [4499, '3 months'],
    [4500, null],
    [4501, null],
  ])('a buffer of €%i with €1,500 of spending aims for %s', (cash, aim) => {
    const text = step(worker({ cash }), 'buffer')?.text;
    if (aim) expect(text).toContain(`That makes ${aim} of`);
    else expect(text).toBeUndefined();
  });

  it.each([
    [0.0799, false],
    [0.08, true],
    [0.0801, true],
  ])('a debt at %f is expensive: %s', (rate, expensive) => {
    expect(ids(worker({ debts: [debt(3000, rate, 100)] })).includes('debt')).toBe(expensive);
  });

  it.each([
    [5900, true],
    [6000, false],
    [6100, false],
  ])('€%i covers a €100 gap for under five years: %s', (cash, urgent) => {
    expect(ids(pensioner({ cash })).includes('claim')).toBe(urgent);
  });

  it.each([
    ['1968-01-15', false], // 58, nine years to go
    ['1969-01-15', true], // 57, ten years
    ['1970-01-15', true],
  ])('born %s: investing is suggested: %s', (birthDate, suggested) => {
    const p = worker({ birthDate, cash: 60_000, incomes: [income(2600), pension(900)] });
    const invests = findWays(p).ways.some((w) => w.levers.invest || w.levers.investCash);
    expect(findWays(p).goal).not.toBe('room');
    expect(invests).toBe(suggested);
  });

  it.each([
    [150, 'spend'],
    [160, 'earn'],
  ])('a cut of €%i from €1,000 gives way to more income: %s', (cut, id) => {
    const way = (w: Way['id'], levers: Way['levers']): Way => ({
      id: w,
      levers,
      title: '',
      shortAt: null,
    });
    const ways = [way('spend', { spend: -cut }), way('earn', { earn: 200 })];
    expect(gentlest(ways, 1000)!.id).toBe(id);
  });

  it.each([
    [4599, 0],
    [4600, 100],
    [4700, 200],
  ])('cash of €%i leaves €%i to repay a debt', (cash, repay) => {
    const p = worker({ cash, expenses: [expense(1400)], debts: [debt(5000, 0.2, 100)] });
    expect(leverLimits(p, NO_TRIAL).clearDebt).toBe(repay);
  });

  it.each([
    [5499, 0],
    [5500, 1000],
    [5600, 1100],
  ])('cash of €%i leaves €%i to invest', (cash, idle) => {
    expect(leverLimits(worker({ cash }), NO_TRIAL).cash).toBe(idle);
  });

  it.each([
    [2001, false],
    [2000, false],
    [1999, true],
  ])('pay of €%i with €2,000 of spending is a deficit: %s', (pay, deficit) => {
    const p = worker({ incomes: [income(pay), pension(1200)], expenses: [expense(2000)] });
    expect(ids(p).includes('deficit')).toBe(deficit);
  });
});

describe('around the last day of work', () => {
  const born = (birthDate: string, pay = 2000) =>
    worker({ birthDate, cash: 30_000, incomes: [income(pay), pension(1200)] });

  it.each(['1957-12-15', '1959-01-15', '1959-02-15', '1959-07-15', '1959-12-15', '1960-01-15'])(
    'someone born %s, whose pay covers the spending, is not told to stop losing money',
    (birthDate) => {
      expect(ids(born(birthDate))).not.toContain('deficit');
    },
  );

  it('but a real deficit in the last months of work is one', () => {
    expect(step(born('1959-07-15', 1400), 'deficit')!.title).toBe('Stop losing €100 a month');
  });
});

describe('plans that are missing something', () => {
  const state = (p: Plan) => outlook(p, evaluate(p));
  it('gives no verdict without regular spending, whatever else is there', () => {
    expect(state(worker({ expenses: [], debts: [debt(9000, 0.05, 300)] }))).toBe('unknown');
    expect(state(worker({ expenses: [expense(500, { frequency: 'once', fromAge: 45 })] }))).toBe(
      'unknown',
    );
    expect(state(worker({ expenses: [expense(18_000, { frequency: 'yearly' })] }))).not.toBe(
      'unknown',
    );
  });
});

const born = (birthDate: string) => ({ birthDate });
const UNUSUAL: [string, Plan][] = [
  ['aged 16, plans until 100', worker({ ...born('2010-01-15'), planningAge: 100, cash: 100 })],
  ['already past the planning age', pensioner({ ...born('1929-01-15'), cash: 500 })],
  ['one month before the planning age', pensioner({ ...born('1931-02-15'), cash: 50 })],
  ['no pension and no savings', pensioner({ incomes: [] })],
  ['works past 75', worker({ ...born('1950-01-15'), retirementAge: 80 })],
  ['all spending fixed', worker({ expenses: [expense(1700, { fixed: true })] })],
  ['spending that ends', worker({ expenses: [expense(1700, { toAge: 45 })] })],
  ['inflation of 15%', worker({ inflation: 0.15 })],
  ['a loan that will never be repaid', worker({ debts: [debt(20_000, 0.2, 100)] })],
  ['a costly loan in the future', worker({ debts: [debt(3000, 0.19, 100, { startAge: 45 })] })],
  [
    'all savings locked',
    worker({ cash: 0, investments: [investment(90_000, { availableFromAge: 60 })] }),
  ],
  ['a pension entered as 0', worker({ incomes: [income(2000), pension(0)] })],
  ['very large numbers', worker({ cash: 1e8, incomes: [income(1e6)], expenses: [expense(9e5)] })],
  ['very small numbers', worker({ cash: 5, incomes: [income(10)], expenses: [expense(9)] })],
];

describe.each(UNUSUAL)('%s', (_, p) => {
  it('gets sound words, and no step that makes money run out sooner', () => {
    const e = evaluate(p);
    const start = e.expected.results.shortfalls[0]?.startAgeMonths ?? Infinity;
    for (const s of nextSteps(p, e, p.asOf)) {
      expect(`${s.title} ${s.text}`).not.toMatch(/NaN|Infinity|undefined|null|-€|€0 (more|left)/);
      if (!s.action?.trial) continue;
      const after = evaluate(applyTrial(p, s.action?.trial)).expected.results.shortfalls[0];
      expect(after?.startAgeMonths ?? Infinity, s.id).toBeGreaterThanOrEqual(start);
    }
    const f = facts(p);
    expect(f.room + f.saving).toBeCloseTo(e.expected.results.monthlyMargin, 4);
  });
});
