import { outlook, type Evaluation, type Outlook, type Plan } from '../engine';
import { hasPension } from './next-steps';

export type Verdict = Outlook | 'noPension' | 'planned';

/** After work ends, a missing pension explains a shortfall better than the person's money does. */
export function verdict(plan: Plan, evaluation: Evaluation): Verdict {
  const gap = evaluation.expected.results.shortfalls[0];
  return gap && !hasPension(plan) && gap.startAgeMonths >= plan.retirementAge * 12
    ? 'noPension'
    : outlook(plan, evaluation);
}
