import { describe, expect, it } from 'vitest';
import { cautiousPlan, evaluate, projectPlan, summarize, type Plan } from '../../src/engine';
import { EXAMPLES } from '../../src/state/examples';
import { debt, expense, income, investment, plan } from './helpers';

const run = (p: Plan) => {
  const points = projectPlan(p);
  return { points, results: summarize(p, points) };
};

/** R1–R8 from ADR-0003. Expected values were worked out outside the engine. */
describe('reference examples (ADR-0003)', () => {
  it('R1: €1,000 at 2% inflation costs 1,000 × 1.02² = €1,040.40 after 24 months', () => {
    const { points } = run(plan({ inflation: 0.02, expenses: [expense(1000)] }));
    expect(points[24]!.expenses).toBeCloseTo(1040.4, 2);
  });

  it('R2: €10,000 at 4% is €10,400 after 12 months', () => {
    const { points } = run(plan({ investments: [investment(10_000, { rate: 0.04 })] }));
    expect(points[12]!.accessible).toBeCloseTo(10_400, 2);
  });

  it('R3: €10,000 at 6% paying €200 ends with a 58th payment of €136.14', () => {
    const p = plan({ cash: 20_000, debts: [debt(10_000, 0.06, 200)] });
    const { points, results } = run(p);
    expect(points[12]!.debt).toBeCloseTo(8149.67, 2);
    expect(points.filter((x) => x.debtPayments > 0)).toHaveLength(58);
    expect(points[58]!.debtPayments).toBeCloseTo(136.14, 2);
    expect(points[58]!.debt).toBe(0);
    expect(results.debtFree).toEqual({ status: 'age', ageMonths: 40 * 12 + 58 });
  });

  it('R4: a yearly bonus is averaged: 2,400 + 100 − 2,000 − 200 = €300', () => {
    const { results } = run(
      plan({
        incomes: [income(2400), income(1200, { frequency: 'yearly' })],
        expenses: [expense(2000)],
        debts: [debt(100_000, 0, 200)],
      }),
    );
    expect(results.monthlyMargin).toBeCloseTo(300, 2);
  });

  it('R5: cash pays first, then the open fund; the locked pension is untouched', () => {
    const { points, results } = run(
      plan({
        cash: 3000,
        expenses: [expense(1000)],
        investments: [investment(5000), investment(10_000, { availableFromAge: 67 })],
      }),
    );
    expect(points[3]!).toMatchObject({ cash: 0, accessible: 5000 });
    expect(points[8]!.accessible).toBeCloseTo(0, 6);
    expect(points[8]!).toMatchObject({ cash: 0, locked: 10_000 });
    expect(results.shortfalls[0]!.startAgeMonths).toBe(40 * 12 + 8); // ninth month
    expect(points[200]!.locked).toBe(10_000);
  });

  it('R6: buying a home with a loan leaves net worth unchanged', () => {
    const { points } = run(
      plan({
        cash: 60_000,
        debts: [debt(200_000, 0, 1000, { startAge: 40 })],
        home: { value: 240_000, buyAge: 40 },
      }),
    );
    expect(points[0]!.netWorth).toBe(60_000);
    expect(points[1]!).toMatchObject({ cash: 20_000, home: 240_000, debt: 200_000 });
    expect(points[1]!.netWorth).toBe(60_000);
    expect(points[2]!.debtPayments).toBe(1000); // first payment one month later
  });

  it('R7: saving is cut to what is there', () => {
    const { points, results } = run(
      plan({
        incomes: [income(1100)],
        expenses: [expense(1000)],
        investments: [investment(0, { contribution: 200 })],
      }),
    );
    expect(points[1]!).toMatchObject({ contributions: 100, cash: 0, accessible: 100 });
    expect(results.reducedSavingMonths).toBeGreaterThan(0);
  });

  it('R8: €120,000 covers a €500 gap for 240 months, from 67 to 87', () => {
    const p = plan({
      birthDate: '1959-01-15',
      cash: 120_000,
      incomes: [income(1400, { kind: 'pension', fromAge: 67 })],
      expenses: [expense(1900)],
    });
    const { results } = run(p);
    expect(results.retirement!.gap.today).toBeCloseTo(500, 2);
    expect(results.shortfalls).toHaveLength(1);
    expect(results.shortfalls[0]).toMatchObject({ startAgeMonths: 87 * 12, lasting: true });
  });
});

describe("amounts at today's prices and with inflation", () => {
  it('R9: 24 months short of €1,000 add up to €24,000 today, × 1.02² with inflation', () => {
    const birthDate = '1933-01-15'; // 93, so exactly 24 months until 95
    const { results } = run(plan({ birthDate, inflation: 0.02, expenses: [expense(1000)] }));
    expect(results.shortfalls[0]!.depth.today).toBeCloseTo(24_000, 2);
    expect(results.shortfalls[0]!.depth.future).toBeCloseTo(24_969.6, 2);
  });

  it('the retirement gap in future euros is the same gap at later prices', () => {
    const { results } = run(
      plan({
        birthDate: '1960-01-15', // 66, retires in a year
        inflation: 0.02,
        incomes: [income(1400, { kind: 'pension', fromAge: 67 })],
        expenses: [expense(1900)],
      }),
    );
    const { today, future } = results.retirement!.gap;
    expect(today).toBeCloseTo(500, 6);
    // Months 13 to 24 after today: 500 × the average of 1.02^(13/12) … 1.02^(24/12).
    expect(future).toBeCloseTo(515.52, 1);
  });

  it('the cautious case never looks better when nothing is fixed in euros', () => {
    for (const example of EXAMPLES) {
      const p = example.build('2026-01');
      const fixed = p.debts.length > 0 || p.incomes.some((i) => i.fixed);
      if (fixed) continue;
      const { expected, cautious } = evaluate({ ...p, incomes: p.incomes.slice(0, 1) });
      expected.points.forEach((e, i) => {
        const c = cautious.points[i]!;
        expect(c.spendable / c.index).toBeLessThanOrEqual(e.spendable / e.index + 0.01);
      });
    }
  });
});

describe('events at the current age, between birthdays', () => {
  const at40 = { birthDate: '1985-08-15', cash: 50_000 }; // 40 years and 5 months
  const total = (p: Plan, key: 'oneOffExpenses' | 'loanProceeds' | 'homeSale' | 'homePurchase') =>
    projectPlan(p).reduce((sum, m) => sum + m[key], 0);

  it('a one-time cost is paid once, in the first month', () => {
    const p = plan({ ...at40, expenses: [expense(20_000, { frequency: 'once', fromAge: 40 })] });
    expect(projectPlan(p)[1]!.cash).toBe(30_000);
    expect(total(p, 'oneOffExpenses')).toBe(20_000);
  });

  it('a home is paid for, not received for free', () => {
    const p = plan({ ...at40, home: { value: 300_000, buyAge: 40 } });
    const points = projectPlan(p);
    expect(points[0]!).toMatchObject({ home: 0, netWorth: 50_000 });
    expect(points[1]!).toMatchObject({ home: 300_000, cash: -250_000, netWorth: 50_000 });
  });

  it('a home sale brings in its value', () => {
    expect(total(plan({ ...at40, home: { value: 300_000, sellAge: 40 } }), 'homeSale')).toBe(
      300_000,
    );
  });

  it('a new loan pays out before it is repaid', () => {
    const p = plan({ ...at40, debts: [debt(10_000, 0, 500, { startAge: 40 })] });
    expect(projectPlan(p)[0]!.debt).toBe(0);
    expect(projectPlan(p)[1]!).toMatchObject({ cash: 60_000, debt: 10_000 });
  });

  it('an age that is over stays in the past', () => {
    const p = plan({ ...at40, expenses: [expense(20_000, { frequency: 'once', fromAge: 39 })] });
    expect(total(p, 'oneOffExpenses')).toBe(0);
  });
});

describe('rules beyond the reference examples', () => {
  it('employment income stops at retirement; other income does not', () => {
    const { points } = run(plan({ incomes: [income(2000), income(300, { kind: 'other' })] }));
    expect(points[27 * 12]!.income).toBe(2300); // last month at 66
    expect(points[27 * 12 + 1]!.income).toBe(300); // first month at 67
  });

  it('a gap between retirement and the pension stays visible', () => {
    const { points, results } = run(
      plan({
        retirementAge: 63,
        cash: 1_000_000,
        incomes: [income(2000), income(1200, { kind: 'pension', fromAge: 67 })],
        expenses: [expense(1500)],
      }),
    );
    expect(points[(64 - 40) * 12]!.income).toBe(0);
    expect(results.retirement).toMatchObject({ startAgeMonths: 67 * 12, gap: { today: 300 } });
  });

  it('a yearly amount is paid exactly once per year it runs', () => {
    const { points } = run(
      plan({ incomes: [income(1200, { frequency: 'yearly', fromAge: 41, toAge: 43 })] }),
    );
    expect(points.filter((p) => p.income > 0).map((p) => p.t)).toEqual([24, 36]);
  });

  it('one-off costs hit cash but not the monthly margin or buffer', () => {
    const { points, results } = run(
      plan({
        cash: 10_000,
        incomes: [income(2000)],
        expenses: [expense(1000), expense(6000, { frequency: 'once', fromAge: 40 })],
      }),
    );
    expect(points[1]!.cash).toBe(5000);
    expect(results.monthlyMargin).toBe(1000);
    expect(results.bufferMonths).toBe(10);
  });

  it('fixed amounts do not rise with prices', () => {
    const { points } = run(plan({ inflation: 0.03, expenses: [expense(500, { fixed: true })] }));
    expect(points[120]!.expenses).toBe(500);
  });

  it('a home sale repays its loan first and the rest becomes cash', () => {
    const loan = debt(100_000, 0, 500);
    const { points } = run(
      plan({
        cash: 50_000,
        incomes: [income(500)],
        debts: [loan],
        home: { value: 250_000, sellAge: 41, debtId: loan.id },
      }),
    );
    // 13 payments of 500 before the sale: 93,500 left to repay.
    expect(points[13]!.debtRepaidFromSale).toBe(93_500);
    expect(points[13]!).toMatchObject({ debt: 0, home: 0, cash: 50_000 + 250_000 - 93_500 });
  });

  it('a brief shortfall is not reported as money running out', () => {
    const { results } = run(
      plan({
        cash: 500,
        incomes: [income(1500, { kind: 'other' })],
        expenses: [expense(1000), expense(2000, { frequency: 'once', fromAge: 40 })],
      }),
    );
    // 500 + 1500 − 1000 − 2000 = −1000, then −500, then 0.
    expect(results.shortfalls).toEqual([
      { startAgeMonths: 480, months: 2, depth: { today: 1000, future: 1000 }, lasting: false },
    ]);
  });

  it('a payment below the interest never reports a payoff', () => {
    const { results } = run(plan({ cash: 1e6, debts: [debt(10_000, 0.12, 50)] }));
    expect(results.debtFree).toEqual({ status: 'never' });
  });

  it('the cautious case has lower returns and higher inflation', () => {
    const p = cautiousPlan(plan({ inflation: 0.02, investments: [investment(1, { rate: 0.04 })] }));
    expect(p.inflation).toBeCloseTo(0.03);
    expect(p.investments[0]!.rate).toBeCloseTo(0.02);
  });

  it('gives all three verdicts', () => {
    const base = {
      birthDate: '1959-01-15',
      inflation: 0.02,
      incomes: [income(1500, { kind: 'pension', fromAge: 67 })],
    };
    const at = (cash: number, spend: number) =>
      evaluate(
        plan({
          ...base,
          expenses: [expense(spend)],
          investments: [investment(cash, { rate: 0.04 })],
        }),
      ).verdict;
    expect(at(0, 1000)).toBe('holds');
    expect(at(135_000, 2000)).toBe('expected-only');
    expect(at(50_000, 2000)).toBe('short');
  });
});

/** Each of these failed to notice a deliberate fault before; the working is in the title. */
describe('rules that need their own number', () => {
  const at = (p: Plan, month: number) => projectPlan(p)[month]!;

  it('cash interest: €10,000 at 3% is €10,300 after 12 months', () => {
    expect(at(plan({ cash: 10_000, cashRate: 0.03 }), 12).cash).toBeCloseTo(10_300, 2);
  });

  it('a home follows its own growth, or prices when none is given', () => {
    const home = (growth?: number) =>
      at(
        plan({
          inflation: 0.02,
          home: { value: 200_000, ...(growth === undefined ? {} : { growth }) },
        }),
        24,
      ).home;
    expect(home(0.05)).toBeCloseTo(200_000 * 1.05 ** 2, 2);
    expect(home()).toBeCloseTo(200_000 * 1.02 ** 2, 2);
  });

  it('planned saving rises with prices: €100 is €110.25 after 24 months at 5%', () => {
    const p = plan({
      inflation: 0.05,
      cash: 100_000,
      investments: [investment(0, { contribution: 100 })],
    });
    expect(at(p, 24).contributions).toBeCloseTo(110.25, 2);
  });

  it('a future loan is priced when it starts and its payment is fixed from then on', () => {
    const p = plan({
      birthDate: '1987-01-15', // 39, so the loan starts in month 13
      inflation: 0.05,
      cash: 100_000,
      debts: [debt(10_000, 0, 100, { startAge: 40 })],
    });
    const factor = 1.05 ** (13 / 12);
    expect(at(p, 13).loanProceeds).toBeCloseTo(10_000 * factor, 2);
    expect(at(p, 14).debtPayments).toBeCloseTo(100 * factor, 2);
    expect(at(p, 60).debtPayments).toBeCloseTo(100 * factor, 2);
  });

  it('a locked pension opens in the month of its age, not before', () => {
    const p = plan({ investments: [investment(5000, { availableFromAge: 41 })] });
    expect(at(p, 11)).toMatchObject({ accessible: 0, locked: 5000 });
    expect(at(p, 12)).toMatchObject({ accessible: 5000, locked: 0 });
  });

  it('saving stops at the age entered: 24 payments from 40 to 42', () => {
    const p = plan({
      cash: 100_000,
      investments: [investment(0, { contribution: 100, contributeToAge: 42 })],
    });
    expect(at(p, 60).accessible).toBeCloseTo(2400, 6);
  });

  it('a one-off gift is not monthly income', () => {
    const p = plan({
      incomes: [income(2000), income(12_000, { frequency: 'once', fromAge: 40, kind: 'other' })],
      expenses: [expense(1500)],
    });
    expect(run(p).results.monthlyMargin).toBeCloseTo(500, 6);
    expect(at(p, 1).cash).toBeCloseTo(12_500, 6);
  });
});
