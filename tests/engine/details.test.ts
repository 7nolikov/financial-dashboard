import { describe, expect, it } from 'vitest';
import {
  evaluate,
  isCalendarDate,
  monthsBetween,
  outlook,
  projectPlan,
  summarize,
  type Plan,
} from '../../src/engine';
import { debt, expense, income, investment, plan } from './helpers';

/** Found by putting defects into the engine: each of these went unnoticed before (Q9). */
const results = (p: Plan) => summarize(p, projectPlan(p));

describe('details nobody would notice', () => {
  it('net worth: 1,000 + 2,000 + 4,000 locked + 100,000 home − 30,000 owed = €77,000', () => {
    const p = plan({
      cash: 1000,
      investments: [investment(2000), investment(4000, { availableFromAge: 67 })],
      debts: [debt(30_000, 0, 100)],
      home: { value: 100_000 },
    });
    expect(projectPlan(p)[0]!.netWorth).toBe(77_000);
  });

  it('saving starts in the month of its age: 12 payments of €100 from 41 to 42', () => {
    const p = plan({
      incomes: [income(1000)],
      investments: [
        investment(0, { contribution: 100, contributeFromAge: 41, contributeToAge: 42 }),
      ],
    });
    const points = projectPlan(p);
    expect(points[12]!.accessible).toBe(0);
    expect(points[13]!.accessible).toBe(100);
    expect(points[30]!.accessible).toBe(1200);
  });

  it('counts the months in which saving was cut, and only those', () => {
    const save = (contribution: number) =>
      results(
        plan({
          incomes: [income(100)],
          investments: [investment(0, { contribution, contributeToAge: 41 })],
        }),
      ).reducedSavingMonths;
    expect(save(200)).toBe(12);
    expect(save(100)).toBe(0);
  });

  it('retirement is looked at from the later of work ending and the first pension', () => {
    const pension = (amount: number, fromAge: number) =>
      income(amount, { kind: 'pension', fromAge });
    const at = (over: Partial<Plan>) =>
      results(plan({ expenses: [expense(1000)], ...over })).retirement!;
    expect(at({ incomes: [pension(400, 62)] })).toMatchObject({
      startAgeMonths: 67 * 12,
      gap: { today: 600 },
      hasPension: true,
    });
    // Of two pensions the first one counts as the start: at 68 only €400 comes in.
    expect(at({ incomes: [pension(400, 68), pension(300, 75)] })).toMatchObject({
      startAgeMonths: 68 * 12,
      gap: { today: 600 },
    });
    // An entry of €0 is not a pension.
    expect(at({ incomes: [pension(0, 70)] })).toMatchObject({
      startAgeMonths: 67 * 12,
      hasPension: false,
    });
  });
});

describe('how a plan stands', () => {
  const stands = (over: Partial<Plan>) => {
    const p = plan(over);
    return outlook(p, evaluate(p));
  };
  const living = [expense(1000)];
  /** €1,000 a month from 40 until 95 takes 660 months. */
  const all = 660_000;

  it('without spending nothing can be said', () => {
    expect(stands({ cash: 1000 })).toBe('unknown');
    expect(stands({ cash: 1000, expenses: [expense(0)] })).toBe('unknown');
    expect(
      stands({ cash: 1000, expenses: [expense(500, { frequency: 'once', fromAge: 50 })] }),
    ).toBe('unknown');
  });

  it('holds, tight, nearly and short', () => {
    expect(stands({ cash: 2 * all, expenses: living })).toBe('holds');
    // Enough as expected, but not when prices rise 1 point faster.
    expect(stands({ cash: all, expenses: living })).toBe('tight');
    // Twelve months of spending missing is nearly there, thirteen are not.
    expect(stands({ cash: all - 12_000, expenses: living })).toBe('nearly');
    expect(stands({ cash: all - 13_000, expenses: living })).toBe('short');
  });

  it('a year of spending includes what is paid on debts, at the prices of today', () => {
    // €600 to live on and €400 for a loan that outlasts the plan: again €1,000 a month.
    const over = { expenses: [expense(600)], debts: [debt(1_000_000, 0, 400)] };
    expect(stands({ ...over, cash: all - 12_000 })).toBe('nearly');
    expect(stands({ ...over, cash: all - 13_000 })).toBe('short');
    // Pay covers everything until 93; then 24 months are missing, whatever prices do.
    const late = [income(1000, { kind: 'other', toAge: 93 })];
    expect(stands({ inflation: 0.02, incomes: late, expenses: living })).toBe('short');
  });

  it('looks at a whole last year: a yearly bill in its first month counts', () => {
    // The bill of €6,000 falls every 12th month, the last one in the last month of the plan.
    const bill = expense(6000, { frequency: 'yearly' });
    // Shifted by a month: from 40 years and 1 month on, the last bill is 12 months before the end.
    const p = { birthDate: '1985-12-15', expenses: [expense(500), bill] };
    const months = 659;
    const bills = Math.floor(months / 12);
    const spent = months * 500 + bills * 6000;
    // A year costs 6,000 + 6,000 = 12,000.
    expect(stands({ ...p, cash: spent - 12_000 })).toBe('nearly');
    expect(stands({ ...p, cash: spent - 12_100 })).toBe('short');
  });
});

describe('dates', () => {
  it('knows the length of every month, and leap years', () => {
    for (const good of ['2026-01-01', '2026-12-31', '2024-02-29', '2000-02-29', '2026-04-30'])
      expect(isCalendarDate(good), good).toBe(true);
    for (const bad of [
      '2026-02-29',
      '1900-02-29',
      '2026-04-31',
      '2026-00-10',
      '2026-13-10',
      '2026-01-00',
      '2026-1-1',
    ])
      expect(isCalendarDate(bad), bad).toBe(false);
  });

  it('refuses to count from a month that does not exist', () => {
    expect(monthsBetween('2026-01', '2027-03')).toBe(14);
    expect(() => monthsBetween('2026-13', '2027-01')).toThrow('Invalid date');
    expect(() => monthsBetween('2026-01', '2027-00')).toThrow('Invalid date');
  });
});
