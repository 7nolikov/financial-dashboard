import { useMemo } from 'react';
import { evaluate, type Evaluation, type Plan } from '../engine';
import { impact, type Impact } from './answer';
import { currentPath, layLife, otherPath, type Choice, type Laid, type Path } from './life';
import { useShown } from './shown';

/** A plan together with the big decisions laid over it: what every screen shows. */
export type Lived = {
  /** The numbers someone entered. */
  base: Plan;
  path: Path;
  /** The path as it is counted, in the order of life. */
  steps: Laid[];
  /** `base` with the decisions in it. */
  plan: Plan;
  evaluation: Evaluation;
  /** The path to compare with, if there are two. */
  other: Evaluation | null;
};

export function useLived(): Lived | null {
  const { active, life } = useShown();
  return useMemo(() => {
    if (!active) return null;
    const path = currentPath(life);
    const { plan, steps } = layLife(active, path);
    const second = otherPath(life);
    return {
      base: active,
      path,
      steps,
      plan,
      evaluation: evaluate(plan),
      other: second ? evaluate(layLife(active, second).plan) : null,
    };
  }, [active, life]);
}

/** One piece of bad luck on top of the path that is shown. */
export function testLife(
  { base, path, plan, evaluation }: Pick<Lived, 'base' | 'path' | 'plan' | 'evaluation'>,
  test: Choice,
): { step: Laid; effect: Impact | null; evaluation: Evaluation } {
  const laid = layLife(base, [...path, test]);
  const step = laid.steps.find((s) => s.choice.id === test.id)!;
  const after = evaluate(laid.plan);
  return {
    step,
    evaluation: after,
    effect: step.blocked ? null : impact(evaluation, after, plan, true),
  };
}
