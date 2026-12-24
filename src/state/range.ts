import { outlook, type Evaluation, type Outlook, type Plan } from '../engine';
import { shortAt } from './trial';

/** People know their numbers roughly. This is how much a small error matters. */
export const ERROR = 0.05;

export type AgeRange = {
  /** Ages in months when money falls short; null when it lasts. */
  low: number | null;
  high: number | null;
  /** The number whose error moves the answer most. */
  check: 'spending' | 'pay' | 'state pension';
};

const scaled = (plan: Plan, what: AgeRange['check'], by: number): Plan => {
  const flow = <T extends { amount: number }>(f: T, hit: boolean) =>
    hit ? { ...f, amount: f.amount * by } : f;
  return {
    ...plan,
    expenses: plan.expenses.map((e) => flow(e, what === 'spending')),
    incomes: plan.incomes.map((i) =>
      flow(i, i.kind === (what === 'pay' ? 'employment' : 'pension') && what !== 'spending'),
    ),
  };
};

/** The ages between which the answer lies when the most important number is 5% off. */
export function ageRange(plan: Plan): AgeRange {
  const end = plan.planningAge * 12;
  const all = (['spending', 'pay', 'state pension'] as const).map((check) => {
    const better = check === 'spending' ? 1 - ERROR : 1 + ERROR;
    const worse = check === 'spending' ? 1 + ERROR : 1 - ERROR;
    const low = shortAt(scaled(plan, check, worse), false);
    const high = shortAt(scaled(plan, check, better), false);
    return { check, low, high, width: (high ?? end) - (low ?? end) };
  });
  const { check, low, high } = all.reduce((a, b) => (b.width > a.width ? b : a));
  return { check, low, high };
}

/** A plan that a small mistake in the numbers can break is on track, but not covered. */
export function standing(plan: Plan, evaluation: Evaluation): Outlook {
  const state = outlook(plan, evaluation);
  return state === 'holds' && ageRange(plan).low !== null ? 'tight' : state;
}
