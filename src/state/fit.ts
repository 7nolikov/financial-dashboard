import { projectPlan, type MonthPoint, type Plan } from '../engine';
import { money, roughMoney } from '../ui/format';
import { refusedPayment } from './answer';
import {
  KINDS,
  layLife,
  paramsFor,
  valuesOf,
  type Choice,
  type ChoiceKind,
  type Path,
  type Values,
} from './life';

/**
 * Whether a decision can be paid for when it is made, and if not, when or at what price it
 * can (ADR-0011). A life after a purchase that never happened says nothing.
 */

const SHORT = -0.005;

/** The amount that turns waiting or a smaller sum into an answer, by kind. */
const SIZE: Partial<Record<ChoiceKind, string | null>> = {
  home: 'price',
  business: 'cost',
  cost: 'cost',
  move: 'cost',
  break: null,
};

/** Until when a decision has to hold to be called possible: the end of work, or two years. */
const holdsUntil = (plan: Plan, age: number) => Math.max(plan.retirementAge * 12, age * 12 + 24);

type Shortage = { ageMonths: number; missing: number; atOnce: boolean };

/** The life with a decision, for as long as it has to hold; null when it cannot happen. */
function lifeWith(base: Plan, others: Path, c: Choice) {
  const { plan, steps } = layLife(base, [...others, c]);
  const step = steps.find((s) => s.choice.id === c.id)!;
  if (step.blocked) return null;
  const from = step.values['age']! * 12;
  const until = Math.min(plan.planningAge * 12, holdsUntil(plan, step.values['age']!));
  const points = projectPlan({ ...plan, planningAge: Math.ceil(until / 12) });
  return { points, within: (p: MonthPoint) => p.ageMonths > from && p.ageMonths <= until };
}

/** The first month in which a decision leaves less than nothing, or makes a shortage worse. */
function firstShortage(base: Plan, before: MonthPoint[], others: Path, c: Choice): Shortage | null {
  const life = lifeWith(base, others, c);
  if (!life) return null;
  const { points, within } = life;
  const i = points.findIndex(
    (p, t) => within(p) && p.cash < SHORT && p.cash < Math.min(0, before[t]!.cash) + SHORT,
  );
  if (i < 0) return null;
  const refused = refusedPayment(before, points);
  if (refused?.index === i)
    return { ageMonths: points[i]!.ageMonths - 1, missing: refused.missing, atOnce: true };
  const p = points[i]!;
  return { ageMonths: p.ageMonths - 1, missing: -p.cash / p.index, atOnce: false };
}

export type Fit = {
  shortage: Shortage;
  /** The earliest age at which nothing falls short, with the same amounts. */
  age: number | null;
  /** The largest amount for which nothing falls short, at the same age, and what goes with it. */
  size: { value: number; change: Values } | null;
  /** What `age` and `size` promise. */
  promise: string;
};

const setUp = (base: Plan, path: Path, choice: Choice) => {
  const others = path.filter((c) => c.id !== choice.id);
  const earlier = others.filter(
    (c) => c.kind === 'retire' || c.values['age']! <= (choice.values['age'] ?? Infinity),
  );
  const plan = layLife(base, others).plan;
  const params = paramsFor(layLife(base, earlier).plan, choice.kind);
  const values = valuesOf(params, choice.values);
  const before = projectPlan(plan);
  const works = (change: Record<string, number>) => {
    const c = { ...choice, values: { ...values, ...change } };
    const life = lifeWith(base, others, c);
    // Also a shortage that was there before: "nothing falls short" has to be true.
    const months = life?.points.filter(life.within) ?? [];
    return months.length > 0 && months.every((p) => p.cash >= SHORT);
  };
  return { others, plan, params, values, before, works };
};

/** The first age at which a decision can be paid for, or null. */
export function earliestAge(base: Plan, path: Path, choice: Choice): number | null {
  const { params, plan, works } = setUp(base, path, choice);
  const { min, max } = params.find((p) => p.name === 'age')!;
  // After work ends, savings only shrink, so waiting longer than that does not help.
  for (let age = min; age <= Math.min(max, Math.max(min + 5, plan.retirementAge)); age++)
    if (works({ age })) return age;
  return null;
}

/** Null when a decision can be paid for as planned. */
export function fitOf(base: Plan, path: Path, choice: Choice): Fit | null {
  if (!(choice.kind in SIZE)) return null;
  const { others, plan, params, values, before, works } = setUp(base, path, choice);
  const full = { ...choice, values };
  const shortage = firstShortage(base, before, others, full);
  if (!shortage) return null;
  const name = SIZE[choice.kind];
  const size = name ? params.find((p) => p.name === name)! : null;
  // A home at a lower price keeps the share that is paid from savings.
  const change = (value: number): Values => {
    const deposit = params.find((p) => p.name === 'deposit');
    if (!deposit) return { [size!.name]: value };
    const share = Math.min(1, values['deposit']! / values['price']!);
    return {
      price: value,
      deposit: Math.floor((value * share) / deposit.step) * deposit.step,
    };
  };
  let best = 0;
  if (size) {
    // The largest step that works. More never makes a purchase easier.
    let [low, high] = [0, Math.ceil(values[size.name]! / size.step)];
    while (high - low > 1) {
      const middle = Math.floor((low + high) / 2);
      if (works(change(middle * size.step))) low = middle;
      else high = middle;
    }
    best = low * size.step;
  }
  return {
    shortage,
    age: earliestAge(base, path, full),
    // Less than half of what someone wants is another decision, not a way out of this one.
    size:
      size && best > 0 && best >= values[size.name]! / 2
        ? { value: best, change: change(best) }
        : null,
    promise:
      plan.retirementAge > values['age']! + 2
        ? 'nothing falls short before you stop working'
        : 'nothing falls short in the first two years',
  };
}

export const shortageText = ({ shortage: { ageMonths, missing, atOnce } }: Fit) =>
  atOnce
    ? `At ${Math.floor(ageMonths / 12)} about ${roughMoney(missing)} is missing at once.`
    : `At ${Math.floor(ageMonths / 12)} money starts to fall short.`;

/** What would work instead, as one sentence; empty when nothing does. */
export function wayOut(kind: ChoiceKind, { age, size, promise }: Fit): string {
  const ways = [
    age !== null && `from ${age}`,
    size &&
      (kind === 'home'
        ? `with a price of up to ${money(size.value)} and ${money(size.change['deposit']!)} from savings`
        : `with an amount of up to ${money(size.value)}`),
  ].filter(Boolean);
  if (ways.length === 0) return `No age or amount we tried works for “${KINDS[kind].title}”.`;
  const text = `${ways.join(', or ')}, ${promise}.`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}
