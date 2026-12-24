import { projectPlan } from './project';
import type { MonthPoint, Plan } from './types';

/** Half a cent: anything smaller is floating-point noise. */
const EPSILON = 0.005;

export type Shortfall = {
  /** Age in months at the start of the first month without enough money. */
  startAgeMonths: number;
  months: number;
  /** Deepest uncovered amount, in as-of-month euros. */
  depth: number;
  /** True when money is still short at the planning age. */
  lasting: boolean;
};

export type DebtFree =
  { status: 'none' } | { status: 'age'; ageMonths: number } | { status: 'never' };

/** Every euro figure is in as-of-month euros, whatever the chart displays. */
export type Results = {
  ageMonths: number;
  monthlyMargin: number;
  /** Months of spending covered by cash; null when nothing is spent. */
  bufferMonths: number | null;
  debtFree: DebtFree;
  /** Null when retirement or the pension starts after the planning age. */
  retirement: { gap: number; startAgeMonths: number; hasPension: boolean } | null;
  shortfalls: Shortfall[];
  /** Months in which planned saving had to be cut. */
  reducedSavingMonths: number;
};

const mean = (values: number[]) =>
  values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length;

export function summarize(plan: Plan, points: MonthPoint[]): Results {
  const opening = points[0]!;
  const months = points.slice(1);
  const nextYear = months.slice(0, 12);

  // One-off items are left out: a car bought next year is not monthly spending.
  const outgoings = (p: MonthPoint) => (p.expenses - p.oneOffExpenses + p.debtPayments) / p.index;
  const regularIncome = (p: MonthPoint) => (p.income - p.oneOffIncome) / p.index;

  const monthlySpending = mean(nextYear.map(outgoings));

  return {
    ageMonths: opening.ageMonths,
    monthlyMargin: mean(nextYear.map(regularIncome)) - monthlySpending,
    bufferMonths: monthlySpending > EPSILON ? Math.max(0, plan.cash) / monthlySpending : null,
    debtFree: debtFree(plan, points),
    retirement: retirementGap(plan, opening.ageMonths, months, outgoings, regularIncome),
    shortfalls: findShortfalls(months),
    reducedSavingMonths: months.filter((p) => p.plannedContributions - p.contributions > EPSILON)
      .length,
  };
}

function debtFree(plan: Plan, points: MonthPoint[]): DebtFree {
  const last = points.findLastIndex((p) => p.debt > EPSILON);
  if (last === -1) return { status: 'none' };
  if (last === points.length - 1) return { status: 'never' };
  return { status: 'age', ageMonths: points[last + 1]!.ageMonths };
}

function retirementGap(
  plan: Plan,
  firstAge: number,
  months: MonthPoint[],
  outgoings: (p: MonthPoint) => number,
  income: (p: MonthPoint) => number,
): Results['retirement'] {
  const pensions = plan.incomes.filter((i) => i.kind === 'pension' && i.amount > 0);
  const pensionStart = pensions.length
    ? Math.min(...pensions.map((i) => (i.fromAge ?? 0) * 12))
    : 0;
  const startAgeMonths = Math.max(firstAge, plan.retirementAge * 12, pensionStart);
  const year = months.slice(startAgeMonths - firstAge, startAgeMonths - firstAge + 12);
  if (year.length === 0) return null;
  return {
    gap: Math.max(0, mean(year.map(outgoings)) - mean(year.map(income))),
    startAgeMonths,
    hasPension: pensions.length > 0,
  };
}

function findShortfalls(months: MonthPoint[]): Shortfall[] {
  const found: Shortfall[] = [];
  let current: Shortfall | null = null;
  for (const p of months) {
    if (p.cash < -EPSILON) {
      current ??= { startAgeMonths: p.ageMonths - 1, months: 0, depth: 0, lasting: false };
      if (current.months === 0) found.push(current);
      current.months += 1;
      current.depth = Math.max(current.depth, -p.cash / p.index);
    } else {
      current = null;
    }
  }
  if (current) current.lasting = true;
  return found;
}

/** The stress test from ADR-0003: weaker returns and faster price rises. */
export function cautiousPlan(plan: Plan): Plan {
  return {
    ...plan,
    inflation: plan.inflation + 0.01,
    investments: plan.investments.map((i) => ({ ...i, rate: i.rate - 0.02 })),
  };
}

export type Case = { points: MonthPoint[]; results: Results };
export type Verdict = 'holds' | 'expected-only' | 'short';
export type Evaluation = { expected: Case; cautious: Case; verdict: Verdict };

export function evaluate(plan: Plan): Evaluation {
  const run = (p: Plan): Case => {
    const points = projectPlan(p);
    return { points, results: summarize(p, points) };
  };
  const expected = run(plan);
  const cautious = run(cautiousPlan(plan));
  const verdict: Verdict =
    expected.results.shortfalls.length > 0
      ? 'short'
      : cautious.results.shortfalls.length > 0
        ? 'expected-only'
        : 'holds';
  return { expected, cautious, verdict };
}
