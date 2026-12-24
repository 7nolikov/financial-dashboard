import { type Evaluation, type Outlook, type Plan } from '../engine';
import { hasPension } from './next-steps';
import { standing } from './range';

export type Verdict = Outlook | 'noPension' | 'planned';

/** After work ends, a missing pension explains a shortfall better than the person's money does. */
export function verdict(plan: Plan, evaluation: Evaluation): Verdict {
  const gap = evaluation.expected.results.shortfalls[0];
  if (gap && !hasPension(plan) && gap.startAgeMonths >= plan.retirementAge * 12) return 'noPension';
  const state = standing(plan, evaluation);
  // A small gap is only "nearly there" while there is time to close it.
  const soon = gap && gap.startAgeMonths - evaluation.expected.results.ageMonths < 60;
  return state === 'nearly' && soon ? 'short' : state;
}
