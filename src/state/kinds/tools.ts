import { type Income, type Plan } from '../../engine';
import { money } from '../../ui/format';
import {
  PENSION_LOSS_PER_YEAR,
  cents,
  changeSpending,
  clamp,
  facts,
  isPartner,
  isPensionAhead,
  perMonth,
  sum,
  type Flow,
} from '../changes';

/** What the descriptions of big decisions are made of. */

export type Values = Record<string, number>;

export type Param = {
  name: string;
  label: string;
  unit: 'age' | 'money' | 'change' | 'percent' | 'years' | 'older';
  min: number;
  max: number;
  step: number;
  start: number;
  /** Few people need it, so it is folded. */
  more?: boolean;
  /** Taken from the plan as long as nobody changes it. */
  follows?: boolean;
};
export type Facts = ReturnType<typeof facts>;
export type Group = 'Family' | 'Home' | 'Work' | 'Money' | 'If things go wrong';
export type Kind = {
  title: string;
  group: Group;
  note: string;
  /** Bad luck is tested, not decided. */
  test?: true;
  /** Why it cannot happen in this life, or null. */
  blocked?: (plan: Plan, f: Facts) => string | null;
  params: (plan: Plan, f: Facts) => Param[];
  /** The main figure, beside the age. */
  detail: (v: Values) => string;
  apply: (plan: Plan, v: Values, id: string, f: Facts) => Plan;
};

export const param = (
  name: string,
  label: string,
  unit: Param['unit'],
  [min, max, step]: [number, number, number],
  start: number,
  extra: Partial<Param> = {},
): Param => ({
  name,
  label,
  unit,
  min,
  max: Math.max(min, max),
  step,
  start: clamp(start, min, max),
  ...extra,
});
export const euro = (
  name: string,
  label: string,
  max: number,
  step: number,
  start: number,
  extra = {},
) => param(name, label, 'money', [0, max, step], start, extra);
export const ageParam = (min: number, max: number, start = min, label = 'Your age then') =>
  param('age', label, 'age', [min, max, 1], start);

/** Work that starts only after the age to stop: it counts once that age is moved. */
export const hasLateWork = (plan: Plan) =>
  plan.incomes.some(
    (i) =>
      i.kind === 'employment' && i.frequency !== 'once' && (i.fromAge ?? 0) >= plan.retirementAge,
  );

export const NO_WORK = 'There is no pay from work ahead in your plan.';
export const LAST_START = 100;
export const ahead = (plan: Plan, f: Facts) => f.age + 1 < plan.retirementAge;
export const needsWork = (plan: Plan, f: Facts) =>
  (f.working || f.jobAhead) && ahead(plan, f) ? null : NO_WORK;
export const workAge = (plan: Plan, f: Facts, start = f.age + 1) =>
  ageParam(f.age + 1, plan.retirementAge - 1, start);

export type NewFlow = Omit<Flow, 'frequency'>;
export const spend = (plan: Plan, e: NewFlow, frequency: Flow['frequency'] = 'monthly'): Plan =>
  e.amount > 0 ? { ...plan, expenses: [...plan.expenses, { ...e, frequency }] } : plan;
export const receive = (
  plan: Plan,
  e: NewFlow,
  kind: Income['kind'],
  frequency: Flow['frequency'] = 'monthly',
): Plan =>
  e.amount > 0 && (e.toAge === undefined || e.toAge > (e.fromAge ?? 0))
    ? { ...plan, incomes: [...plan.incomes, { ...e, kind, frequency }] }
    : plan;

/** Pay from work a month at an age, with everything decided before it. */
export const payAt = (plan: Plan, age: number) =>
  age >= plan.retirementAge
    ? 0
    : sum(
        plan.incomes
          .filter((i) => i.kind === 'employment' && i.frequency !== 'once')
          .filter((i) => (i.fromAge ?? 0) <= age && (i.toAge ?? Infinity) > age)
          .map(perMonth),
      );

/** Regular income a month at an age, from work and everything else. */
export const incomeAt = (plan: Plan, age: number) =>
  payAt(plan, age) +
  sum(
    plan.incomes
      .filter((i) => i.kind !== 'employment' && i.frequency !== 'once')
      .filter((i) => (i.fromAge ?? 0) <= age && (i.toAge ?? Infinity) > age)
      .map(perMonth),
  );

/** Years without full pay build up less of a state pension that has not started. */
export const lessPension = (plan: Plan, years: number, f: Facts): Plan => ({
  ...plan,
  incomes: plan.incomes.map((i) =>
    isPensionAhead(i, f.age * 12)
      ? { ...i, amount: cents(i.amount * Math.max(0, 1 - years * PENSION_LOSS_PER_YEAR)) }
      : i,
  ),
});

export const endAt = <T extends Flow>(flows: T[], hit: (f: T) => boolean, age: number): T[] =>
  flows.flatMap((f) => {
    if (!hit(f) || (f.toAge ?? Infinity) <= age) return [f];
    return (f.fromAge ?? 0) >= age ? [] : [{ ...f, toAge: age }];
  });

export const running = (f: Flow) => f.toAge === undefined && f.fromAge === undefined;
export const isRent = (f: Flow) => /\brent\b/i.test(f.label) && running(f);
/** From `age` on, everyday life costs less: until then the difference is an entry of its own. */
export function spendLessFrom(
  plan: Plan,
  age: number,
  less: number,
  id: string,
  label: string,
): Plan {
  const named = plan.expenses.find(isRent);
  const cut = Math.min(less, facts(plan).everyday);
  const next = changeSpending(plan, -cut, named && named.amount >= cut ? isRent : undefined);
  return spend(next, { id, label, amount: cents(cut), toAge: age });
}
/** Housing costs that an earlier decision started. They end with the next home. */
export const isHousing = (f: Flow) => f.id.endsWith('-housing');
/** The label is for plans whose check-in came before ids kept their ending. */
export const isUpkeep = (f: Flow) => f.id.endsWith('-upkeep') || f.label === 'Upkeep of the home';

export const needsPartner = (plan: Plan) =>
  plan.incomes.some(isPartner)
    ? null
    : 'First add “Live with a partner”, from your age today if you already do.';
export const alone = (plan: Plan, age: number): Plan => ({
  ...plan,
  incomes: endAt(plan.incomes, isPartner, age),
  expenses: endAt(plan.expenses, isPartner, age),
});

/** Fixed monthly payment that repays `amount` over the term. */
export function loanPayment(amount: number, rate: number, years: number): number {
  const r = rate / 12;
  return r === 0 ? amount / (years * 12) : amount * (r / (1 - Math.pow(1 + r, -years * 12)));
}

export const monthly = (n: number) => `${money(n)} a month`;
export const span = (n: number) => `${n} year${n === 1 ? '' : 's'}`;

export const kind = (k: Kind) => k;
