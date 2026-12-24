import { projectPlan } from './project';
import type { MonthPoint, Plan } from './types';

/** Half a cent: anything smaller is floating-point noise. */
const EPSILON = 0.005;

/** One amount at today's prices, and in the euros of the years it falls in. */
export type Money = { today: number; future: number };

export type Shortfall = {
  /** Age in months at the start of the first month without enough money. */
  startAgeMonths: number;
  months: number;
  /** Deepest uncovered amount. */
  depth: Money;
  /** True when money is still short at the planning age. */
  lasting: boolean;
};

export type DebtFree =
  { status: 'none' } | { status: 'age'; ageMonths: number } | { status: 'never' };

/** Plain numbers are in as-of-month euros. Ages never depend on the display mode. */
export type Results = {
  ageMonths: number;
  monthlyMargin: number;
  /** Months of spending covered by cash; null when nothing is spent. */
  bufferMonths: number | null;
  debtFree: DebtFree;
  /** Null when retirement or the pension starts after the planning age. */
  retirement: { gap: Money; startAgeMonths: number; hasPension: boolean } | null;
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
    retirement: retirementGap(
      plan,
      opening.ageMonths,
      months,
      (p) => outgoings(p) - regularIncome(p),
    ),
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
  missing: (p: MonthPoint) => number,
): Results['retirement'] {
  const pensions = plan.incomes.filter((i) => i.kind === 'pension' && i.amount > 0);
  const pensionStart = pensions.length
    ? Math.min(...pensions.map((i) => (i.fromAge ?? 0) * 12))
    : 0;
  const startAgeMonths = Math.max(firstAge, plan.retirementAge * 12, pensionStart);
  const year = months.slice(startAgeMonths - firstAge, startAgeMonths - firstAge + 12);
  if (year.length === 0) return null;
  return {
    gap: {
      today: Math.max(0, mean(year.map(missing))),
      future: Math.max(0, mean(year.map((p) => missing(p) * p.index))),
    },
    startAgeMonths,
    hasPension: pensions.length > 0,
  };
}

function findShortfalls(months: MonthPoint[]): Shortfall[] {
  const found: Shortfall[] = [];
  let current: Shortfall | null = null;
  for (const p of months) {
    if (p.cash < -EPSILON) {
      current ??= {
        startAgeMonths: p.ageMonths - 1,
        months: 0,
        depth: { today: 0, future: 0 },
        lasting: false,
      };
      if (current.months === 0) found.push(current);
      current.months += 1;
      current.depth = {
        today: Math.max(current.depth.today, -p.cash / p.index),
        future: Math.max(current.depth.future, -p.cash),
      };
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

/** How a plan stands, in the five ways a person needs to tell apart (ADR-0005). */
export type Outlook = 'unknown' | 'holds' | 'tight' | 'nearly' | 'short';

/** A lasting gap of up to a year of spending is something small changes can close. */
const NEARLY_MONTHS = 12;

export function outlook(plan: Plan, { expected, verdict }: Evaluation): Outlook {
  const spends = plan.expenses.some((e) => e.frequency !== 'once' && e.amount > 0);
  if (!spends && plan.debts.length === 0) return 'unknown';
  if (verdict === 'holds') return 'holds';
  if (verdict === 'expected-only') return 'tight';
  const yearly = expected.points.slice(-12).map((p) => (p.expenses + p.debtPayments) / p.index);
  const limit = mean(yearly) * NEARLY_MONTHS;
  return expected.results.shortfalls.every((s) => s.depth.today <= limit) ? 'nearly' : 'short';
}
