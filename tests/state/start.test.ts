import { describe, expect, it } from 'vitest';
import { evaluate, monthsBetween, type Plan } from '../../src/engine';
import { buildPlan, nextStep, STEPS } from '../../src/screens/start-steps';
import { EXAMPLES } from '../../src/state/examples';
import type { StartDraft } from '../../src/state/store';
import { verdict } from '../../src/state/verdict';
import { PEOPLE } from '../people/people';

const FULL: StartDraft = {
  birthDate: '1986-05-20',
  pay: '2400',
  spending: '1900',
  savings: '5000',
  pension: '1100',
  retirementAge: '67',
  pensionAge: '67',
};
const months = (p: Plan) => evaluate(p).expected.results.shortfalls[0]?.startAgeMonths;

/** What someone with this life would answer: one debt, one investment, amounts of today. */
function answers(p: Plan): StartDraft {
  const age = monthsBetween(p.birthDate, p.asOf);
  const now = <T extends { fromAge?: number; toAge?: number; frequency: string }>(f: T) =>
    f.frequency !== 'once' &&
    (f.fromAge ?? 0) * 12 <= age &&
    (f.toAge === undefined || f.toAge * 12 > age);
  const sum = (list: { amount: number }[]) => list.reduce((s, f) => s + f.amount, 0);
  const work = p.incomes.filter(
    (i) => i.kind === 'employment' && now(i) && age < p.retirementAge * 12,
  );
  const monthly = p.expenses.filter((e) => now(e) && e.frequency === 'monthly');
  const ending = monthly.filter((e) => e.toAge !== undefined);
  const debts = p.debts
    .filter((d) => d.startAge === undefined)
    .sort((a, b) => b.balance - a.balance);
  const other = p.incomes.filter((i) => i.kind === 'other' && now(i) && i.frequency === 'monthly');
  const pension = p.incomes.find((i) => i.kind === 'pension');
  const [debt, invested] = [debts[0], [...p.investments].sort((a, b) => b.balance - a.balance)[0]];
  const draft: Record<string, string | number | boolean | undefined> = {
    birthDate: p.birthDate,
    pay: sum(work.filter((i) => i.frequency === 'monthly')),
    extraPay: sum(work.filter((i) => i.frequency === 'yearly')) || undefined,
    spending: sum(monthly) + debts.reduce((s, d) => s + d.payment, 0),
    savings: p.cash,
    pension: pension?.amount,
    pensionUnknown: !pension,
    retirementAge: p.retirementAge,
    pensionAge: pension?.fromAge ?? 67,
    hasDebt: !!debt,
    debtBalance: debt?.balance,
    debtRate: debt && Number((debt.rate * 100).toFixed(2)),
    debtPayment: debt?.payment,
    hasOther: other.length > 0,
    otherAmount: sum(other),
    otherUntil: other[0]?.toAge,
    hasInvested: !!invested,
    investedBalance: invested?.balance,
    investedMonthly: invested?.contribution,
    investedLocked: invested?.availableFromAge,
    hasTemporary: ending.length > 0,
    temporaryAmount: sum(ending),
    temporaryUntil: ending[0]?.toAge,
  };
  return Object.fromEntries(
    Object.entries(draft)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => [k, typeof v === 'number' ? String(v) : (v as string | boolean)]),
  );
}

describe('the first questions', () => {
  it('give nearly the same answer as the complete plan (W16)', () => {
    const all = [
      ...EXAMPLES.map((e) => ({ who: `example ${e.id}`, plan: e.build('2026-12') })),
      ...PEOPLE,
    ].filter(({ plan }) => verdict(plan, evaluate(plan)) !== 'unknown');
    const fine = (p: Plan) => ['holds', 'tight'].includes(verdict(p, evaluate(p)));
    const wrong: string[] = [];
    const far: string[] = [];
    for (const { who, plan } of all) {
      const quick = buildPlan(answers(plan), plan.asOf);
      expect(quick, who).not.toBeNull();
      if (fine(quick!) !== fine(plan)) wrong.push(who);
      const end = plan.planningAge * 12;
      if (Math.abs((months(quick!) ?? end) - (months(plan) ?? end)) >= 60) far.push(who);
    }
    expect(all.length).toBe(54);
    expect(wrong.length, `wrong: ${wrong.join('; ')}`).toBeLessThanOrEqual(1);
    expect(far.length, `far: ${far.join('; ')}`).toBeLessThanOrEqual(3);
  });

  it('take a loan payment and ending costs out of the spending', () => {
    const plan = buildPlan(
      {
        ...FULL,
        hasDebt: true,
        debtBalance: '100000',
        debtRate: '3,5',
        debtPayment: '600',
        hasTemporary: true,
        temporaryAmount: '300',
        temporaryUntil: '45',
      },
      '2026-05',
    )!;
    expect(plan.expenses).toMatchObject([{ amount: 1000 }, { amount: 300, toAge: 45 }]);
    expect(plan.debts).toMatchObject([{ balance: 100000, rate: 0.035, payment: 600 }]);
    // Nothing is counted twice: the first month still costs what was entered.
    expect(evaluate(plan).expected.points[1]!.expenses).toBeCloseTo(1300 * 1.02 ** (1 / 12), 6);
  });

  it('count extra pay once a year and only what was ticked', () => {
    const plan = buildPlan({ ...FULL, extraPay: '4800', debtBalance: '9000' }, '2026-05')!;
    expect(plan.incomes[1]).toMatchObject({ amount: 4800, frequency: 'yearly' });
    expect(plan.debts).toEqual([]);
  });

  const check = (step: number, values: Parameters<NonNullable<(typeof STEPS)[0]['check']>>[0]) =>
    STEPS[step]!.check!(values, FULL);
  it('refuse what would silently not count', () => {
    expect(check(4, { retirementAge: 40 })).toHaveProperty('retirementAge');
    expect(check(4, { retirementAge: 67 })).toEqual({});
    const debt = { hasDebt: true, debtBalance: 100000, debtRate: 0.06 };
    expect(check(5, { ...debt, debtPayment: 400 })).toHaveProperty('debtPayment');
    expect(check(5, { ...debt, debtPayment: 2000 })).toHaveProperty('debtPayment');
    expect(check(5, { ...debt, debtPayment: 1700, temporaryAmount: 300 })).toHaveProperty(
      'temporaryAmount',
    );
    expect(check(5, { ...debt, debtPayment: 700 })).toEqual({});
  });

  it('continue at the first open question', () => {
    expect(nextStep({})).toBe(1);
    expect(nextStep({ birthDate: '1986-05-20', pay: '1' })).toBe(3);
    expect(nextStep(FULL)).toBe(6);
    expect(nextStep({ ...FULL, pension: '', pensionUnknown: true })).toBe(6);
  });
});
