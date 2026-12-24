import { describe, expect, it } from 'vitest';
import { evaluate, outlook, type Plan } from '../../src/engine';
import { EXAMPLES } from '../../src/state/examples';
import { nextSteps } from '../../src/state/next-steps';
import {
  LIFE_EVENTS,
  NO_TRIAL,
  applyTrial,
  changeSpending,
  eventValues,
  facts,
  findWays,
  leverLimits,
  loanPayment,
  settle,
  type EventId,
  type Trial,
} from '../../src/state/trial';
import { readPlan } from '../../src/state/validate';
import { debt, expense, income, investment, plan } from '../engine/helpers';

const trial = (over: Partial<Trial>): Trial => ({ ...NO_TRIAL, ...over });
const shortAt = (p: Plan) => evaluate(p).expected.results.shortfalls[0]?.startAgeMonths ?? null;

/** 40, no inflation: 27 working years, then 28 years living on savings. */
const typical = (over: Partial<Plan> = {}) =>
  plan({
    incomes: [income(2000), income(1000, { kind: 'pension', fromAge: 67 })],
    expenses: [expense(900), expense(600)],
    ...over,
  });

describe('levers', () => {
  it('no change gives the same plan', () => {
    const p = typical();
    expect(applyTrial(p, NO_TRIAL)).toEqual(p);
  });

  it('spending is lowered in proportion: €900 + €600 less €150 is €810 + €540', () => {
    const { expenses } = changeSpending(typical(), -150);
    expect(expenses.map((e) => e.amount)).toEqual([810, 540]);
  });

  it('leaves fixed, ending and one-time spending alone', () => {
    const p = plan({
      expenses: [
        expense(1000),
        expense(100, { fixed: true }),
        expense(200, { toAge: 50 }),
        expense(5000, { frequency: 'once', fromAge: 45 }),
      ],
    });
    expect(changeSpending(p, -300).expenses.map((e) => e.amount)).toEqual([700, 100, 200, 5000]);
  });

  it('invests only what is really left: 2,000 − 1,500 − 200 already saved = €300', () => {
    const p = typical({ investments: [investment(0, { contribution: 200 })] });
    expect(facts(p).room).toBe(300);
    const added = applyTrial(p, trial({ invest: 900 })).investments.at(-1)!;
    expect(added).toMatchObject({ contribution: 300, rate: 0.04 });
  });

  it('investing spare cash keeps the buffer: 20,000 − 3 × 1,500 = €15,500', () => {
    const next = applyTrial(typical({ cash: 20_000 }), trial({ investCash: true }));
    expect(next.cash).toBe(4500);
    expect(next.investments.at(-1)!.balance).toBe(15_500);
  });

  it('extra income stops with work, or lasts for someone already retired', () => {
    expect(applyTrial(typical(), trial({ earn: 100 })).incomes.at(-1)!.kind).toBe('employment');
    const retired = typical({ birthDate: '1954-01-15' });
    expect(applyTrial(retired, trial({ earn: 100 })).incomes.at(-1)!.kind).toBe('other');
  });
});

describe('stopping work, debt and a new job', () => {
  it('stopping 4 years early lowers a pension of €1,000 by 4 × 2.5% to €900', () => {
    const amount = (retireAt: number, base = typical()) =>
      applyTrial(base, trial({ retireAt })).incomes.find((i) => i.kind === 'pension')!.amount;
    expect(amount(63)).toBe(900);
    expect(amount(70)).toBe(1000);
  });

  it('repays a debt from cash above the buffer: 9,000 − 3 × 1,700 = €3,900', () => {
    const p = typical({ cash: 9000, debts: [debt(6000, 0.2, 200)] });
    const next = applyTrial(p, trial({ clearDebt: true }));
    expect(next.cash).toBe(5100);
    expect(next.debts[0]!.balance).toBe(2100);
    const small = typical({ cash: 9000, debts: [debt(1000, 0.2, 200)] });
    expect(applyTrial(small, trial({ clearDebt: true }))).toMatchObject({ cash: 8000, debts: [] });
  });

  it('picks the costliest debt, and never spends the same money twice', () => {
    const p = typical({ cash: 9000, debts: [debt(5000, 0.03, 100), debt(5000, 0.2, 100)] });
    const next = applyTrial(
      p,
      trial({ payDebt: 200, invest: 900, clearDebt: true, investCash: true }),
    );
    expect(next.debts.map((d) => d.payment)).toEqual([100, 300]);
    expect(next.investments[0]).toMatchObject({ contribution: 100 });
    expect(next.cash).toBe(5100);
  });

  it('does not suggest repaying a debt with cash that is needed to live on', () => {
    const p = plan({
      cash: 12_000,
      expenses: [expense(1500)],
      debts: [debt(3000, 0.15, 100)],
    });
    const step = nextSteps(p, evaluate(p), '2026-01').find((s) => s.id === 'debt')!;
    expect(step.title).toBe('Make “Loan” cheaper');
  });

  it('pay from a new job ends with work', () => {
    const p = plan({ expenses: [expense(1000)] });
    expect(applyTrial(p, trial({ earn: 1500 })).incomes[0]).toMatchObject({ kind: 'employment' });
  });

  it('someone whose next job is planned is not told to find one', () => {
    const p = plan({
      cash: 20_000,
      incomes: [income(2500, { fromAge: 42 }), income(1000, { kind: 'pension', fromAge: 67 })],
      expenses: [expense(800)],
    });
    expect(nextSteps(p, evaluate(p), '2026-01').map((s) => s.id)).not.toContain('work');
  });
});

describe('ways to reach the goal', () => {
  it('finds the smallest cut: 324 × (500 + x) = 336 × (500 − x) gives 9.09, so €10', () => {
    // 27 years × 12 = 324 months of saving, 28 × 12 = 336 months of drawing €500.
    const { goal, ways } = findWays(typical());
    expect(goal).toBe('expected');
    expect(ways.find((w) => w.id === 'spend')).toMatchObject({
      levers: { spend: -10 },
      shortAt: null,
    });
  });

  it('every way that says it is enough is, and one step less is not', () => {
    for (const example of EXAMPLES) {
      const p = example.build('2026-01');
      const { goal, ways } = findWays(p);
      if (goal === 'room') continue;
      const holds = (levers: Partial<Trial>) => {
        const { expected, cautious } = evaluate(applyTrial(p, trial(levers)));
        return (goal === 'expected' ? expected : cautious).results.shortfalls.length === 0;
      };
      expect(holds({}), example.id).toBe(false);
      for (const w of ways) {
        expect(holds(w.levers), `${example.id} ${w.title}`).toBe(w.shortAt === null);
        if (w.shortAt !== null) continue;
        if (w.id === 'spend') expect(holds({ spend: w.levers.spend! + 10 })).toBe(false);
        if (w.id === 'earn')
          expect(holds({ earn: w.levers.earn! - leverLimits(p, NO_TRIAL).earn.step })).toBe(false);
        if (w.id === 'invest') expect(holds({ invest: w.levers.invest! - 10 })).toBe(false);
        if (w.id === 'retire') expect(holds({ retireAt: w.levers.retireAt! - 1 })).toBe(false);
      }
    }
  });

  it('a plan that holds shows its room: €500 × 12 × 27 spread over 55 years', () => {
    // Income equals spending in old age, so 324 × 500 = 162,000 is spare over 660 months:
    // 245.45 a month more in every one of them, rounded down to €240.
    const p = plan({
      incomes: [income(2000), income(1500, { kind: 'pension', fromAge: 67 })],
      expenses: [expense(1500)],
    });
    // The cautious case has 1% inflation, which cash at 0% does not follow, so allow less.
    const { goal, ways } = findWays(p);
    expect(goal).toBe('room');
    const more = ways.find((w) => w.id === 'spend')!.levers.spend!;
    expect(more).toBeGreaterThan(150);
    expect(more).toBeLessThanOrEqual(240);
  });
});

describe('life events', () => {
  const run = (id: EventId, values: Record<string, number>, base = typical()) =>
    applyTrial(base, trial({ events: { [id]: values } }));

  it('a child costs money for 18 years', () => {
    const { expenses } = run('child', { age: 42, cost: 400 });
    expect(expenses.at(-1)).toMatchObject({ amount: 400, fromAge: 42, toAge: 60 });
  });

  it('losing a job stops pay for exactly 12 months', () => {
    const points = evaluate(run('job', { age: 45, benefit: 0 })).expected.points;
    const unpaid = points.filter((p) => p.t > 0 && p.ageMonths <= 67 * 12 && p.income === 0);
    expect(unpaid).toHaveLength(12);
    expect(unpaid[0]!.ageMonths).toBe(45 * 12 + 1);
  });

  it('part-time work pays the share that is kept', () => {
    const points = evaluate(run('part-time', { age: 60, share: 60 })).expected.points;
    expect(points.find((p) => p.ageMonths === 60 * 12)!.income).toBe(2000);
    expect(points.find((p) => p.ageMonths === 60 * 12 + 1)!.income).toBe(1200);
  });

  it('events combine: a job lost while working part-time comes back part-time', () => {
    const both = applyTrial(
      typical(),
      trial({ events: { job: { age: 62, benefit: 0 }, 'part-time': { age: 60, share: 50 } } }),
    );
    const at = (age: number) =>
      evaluate(both).expected.points.find((p) => p.ageMonths === age * 12 + 1)!.income;
    expect([at(59), at(61), at(62), at(63)]).toEqual([2000, 1000, 0, 1000]);
  });

  it('a home is paid from savings and a loan, and rent stops', () => {
    // €160,000 at 3.5% over 300 months is €801.00 by the annuity formula.
    expect(loanPayment(160_000, 0.035, 25)).toBeCloseTo(801, 1);
    const base = typical({
      cash: 50_000,
      expenses: [expense(800, { label: 'Rent' }), expense(700)],
    });
    const next = run('home', { age: 43, price: 200_000, deposit: 40_000, rent: 800 }, base);
    const { points } = evaluate(next).expected;
    const month = points.find((p) => p.homePurchase > 0)!;
    expect(month.ageMonths).toBe(43 * 12 + 1);
    expect(month.homePurchase - month.loanProceeds).toBe(40_000);
    expect(points[1]!.expenses).toBe(1500);
    expect(month.expenses).toBe(700);
    expect(month.debt + 40_000).toBe(month.home);
  });

  it('every event keeps the plan valid and can be saved', () => {
    for (const example of EXAMPLES) {
      const base = example.build('2026-01');
      for (const e of LIFE_EVENTS) {
        const f = facts(base);
        if (!e.offered(base, f)) continue;
        const values = eventValues(e.params(base, f));
        const saved = settle(run(e.id, values, base)).plan;
        expect(readPlan(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
        expect(JSON.stringify(saved)).not.toContain('whatif-');
      }
    }
  });
});

describe('outlook', () => {
  const of = (p: Plan) => outlook(p, evaluate(p));
  it('does not call an empty plan covered', () => {
    expect(of(plan())).toBe('unknown');
    expect(of(plan({ incomes: [income(2000)] }))).toBe('unknown');
  });

  it('tells a small gap from a large one: 12 months of spending is the limit', () => {
    // 72 years old: 276 months to go at €200 a month from savings is €55,200.
    const retired = (cash: number) =>
      plan({
        birthDate: '1954-01-15',
        cash,
        incomes: [income(1300, { kind: 'pension', fromAge: 67 })],
        expenses: [expense(1500)],
      });
    expect(of(retired(55_200 - 12 * 1500))).toBe('nearly');
    expect(of(retired(55_200 - 12 * 1500 - 100))).toBe('short');
    expect(shortAt(retired(55_200))).toBeNull();
  });
});

describe('next steps', () => {
  const ids = (p: Plan, today = '2026-01') => nextSteps(p, evaluate(p), today).map((s) => s.id);

  it('puts a monthly deficit before everything else', () => {
    const p = plan({
      cash: 800,
      incomes: [income(1700)],
      expenses: [expense(1650)],
      debts: [debt(3000, 0.19, 200)],
    });
    expect(ids(p)).toEqual(['deficit', 'buffer', 'debt', 'pension', 'gap']);
    const [first] = nextSteps(p, evaluate(p), '2026-01');
    expect(first!.title).toBe('Stop losing €150 a month');
    expect(first!.action!.trial!.spend).toBe(-150);
  });

  it('does not tell a pensioner that living on savings is a deficit', () => {
    const p = plan({
      birthDate: '1954-01-15',
      cash: 60_000,
      incomes: [income(1300, { kind: 'pension', fromAge: 67 })],
      expenses: [expense(1500)],
    });
    expect(ids(p)).not.toContain('deficit');
  });

  it('suggests a small saving to a pensioner, never investing their savings', () => {
    // 276 months × €200 = 55,200 is needed and 50,000 is there: 5,200 / 276 = 18.84, so €20.
    const p = plan({
      birthDate: '1954-01-15',
      cash: 50_000,
      incomes: [income(1300, { kind: 'pension', fromAge: 67 })],
      expenses: [expense(1500)],
    });
    const step = nextSteps(p, evaluate(p), '2026-01')[0]!;
    expect(step.action!.trial).toMatchObject({ spend: -20, investCash: false });
    expect(findWays(p).ways.map((w) => w.id)).not.toContain('cash');
  });

  it('never makes a lump-sum investment the next step', () => {
    const plans = [...EXAMPLES.map((e) => e.build('2026-01')), typical({ cash: 90_000 })];
    for (const p of plans) {
      for (const s of nextSteps(p, evaluate(p), '2026-01')) {
        expect(s.action!.trial?.investCash ?? false).toBe(false);
      }
    }
  });

  it('says how much the buffer still needs: 3 × 1,500 − 2,000 = €2,500, 5 months of €500', () => {
    const p = typical({ cash: 2000 });
    const step = nextSteps(p, evaluate(p), '2026-01')[0]!;
    expect(step.title).toBe('Put €2,500 more in your buffer');
    expect(step.text).toContain('about 5 months');
  });

  it('asks for spending first when the plan is empty, and for a check-in when it is old', () => {
    expect(ids(plan())).toEqual(['spending']);
    expect(ids(typical(), '2026-08')[0]).toBe('check-in');
  });
});
