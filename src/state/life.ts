import { monthsBetween, projectPlan, type Income, type Plan } from '../engine';
import { money, percent } from '../ui/format';
import {
  PENSION_LOSS_PER_YEAR,
  PREFIX,
  cents,
  changePay,
  changeSpending,
  clamp,
  facts,
  floorTo,
  perMonth,
  stopWorkingAt,
  sum,
  type Flow,
} from './changes';
import { DEFAULTS, LIMITS, compact, isRecord, newId, num } from './validate';

/**
 * The big decisions of a life, and the bad luck worth testing (ADR-0010). They are kept
 * apart from the numbers of the plan and laid over them, so each can be moved, removed,
 * and compared. The engine only ever sees an ordinary plan.
 */

export type ChoiceKind = keyof typeof KINDS;
export type Values = Record<string, number>;
export type Choice = {
  id: string;
  kind: ChoiceKind;
  /** `age` is always there. Others are missing while they follow the plan. */
  values: Values;
};
/** Decisions of one possible life. */
export type Path = Choice[];
export type Life = {
  /** One path, or two to compare. */
  paths: Path[];
  /** The path the result shows. */
  at: number;
  /** Bad luck to test, the same for both paths. Never counted in the result. */
  tests: Choice[];
};
export const NO_LIFE: Life = { paths: [[]], at: 0, tests: [] };
export const currentPath = (life: Life): Path => life.paths[life.at] ?? [];
export const otherPath = (life: Life): Path | undefined => life.paths[1 - life.at];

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
type Facts = ReturnType<typeof facts>;
export type Group = 'Family' | 'Home' | 'Work' | 'Money' | 'If things go wrong';
type Kind = {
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

const param = (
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
const euro = (name: string, label: string, max: number, step: number, start: number, extra = {}) =>
  param(name, label, 'money', [0, max, step], start, extra);
const ageParam = (min: number, max: number, start = min, label = 'Your age then') =>
  param('age', label, 'age', [min, max, 1], start);

const NO_WORK = 'There is no pay from work ahead in your plan.';
const LAST_START = 100;
const ahead = (plan: Plan, f: Facts) => f.age + 1 < plan.retirementAge;
const needsWork = (plan: Plan, f: Facts) =>
  (f.working || f.jobAhead) && ahead(plan, f) ? null : NO_WORK;
const workAge = (plan: Plan, f: Facts, start = f.age + 1) =>
  ageParam(f.age + 1, plan.retirementAge - 1, start);

type NewFlow = Omit<Flow, 'frequency'>;
const spend = (plan: Plan, e: NewFlow, frequency: Flow['frequency'] = 'monthly'): Plan =>
  e.amount > 0 ? { ...plan, expenses: [...plan.expenses, { ...e, frequency }] } : plan;
const receive = (
  plan: Plan,
  e: NewFlow,
  kind: Income['kind'],
  frequency: Flow['frequency'] = 'monthly',
): Plan =>
  e.amount > 0 && (e.toAge === undefined || e.toAge > (e.fromAge ?? 0))
    ? { ...plan, incomes: [...plan.incomes, { ...e, kind, frequency }] }
    : plan;

/** Pay from work a month at an age, with everything decided before it. */
const payAt = (plan: Plan, age: number) =>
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
const lessPension = (plan: Plan, years: number, f: Facts): Plan => ({
  ...plan,
  incomes: plan.incomes.map((i) =>
    i.kind === 'pension' && (i.fromAge ?? 0) > f.age
      ? { ...i, amount: cents(i.amount * Math.max(0, 1 - years * PENSION_LOSS_PER_YEAR)) }
      : i,
  ),
});

const endAt = <T extends Flow>(flows: T[], hit: (f: T) => boolean, age: number): T[] =>
  flows.flatMap((f) => {
    if (!hit(f) || (f.toAge ?? Infinity) <= age) return [f];
    return (f.fromAge ?? 0) >= age ? [] : [{ ...f, toAge: age }];
  });

const running = (f: Flow) => f.toAge === undefined && f.fromAge === undefined;
const isRent = (f: Flow) => /\brent\b/i.test(f.label) && running(f);
/** From `age` on, everyday life costs less: until then the difference is an entry of its own. */
function spendLessFrom(plan: Plan, age: number, less: number, id: string, label: string): Plan {
  const named = plan.expenses.find(isRent);
  const cut = Math.min(less, facts(plan).everyday);
  const next = changeSpending(plan, -cut, named && named.amount >= cut ? isRent : undefined);
  return spend(next, { id, label, amount: cents(cut), toAge: age });
}
/** Housing costs that an earlier decision started. They end with the next home. */
const isHousing = (f: Flow) => f.id.endsWith('-housing');

/** Also entries someone named themselves, such as “Partner's salary”. */
const isPartner = (f: Flow) => /^partner\b|for two$/i.test(f.label);
const needsPartner = (plan: Plan) =>
  plan.incomes.some(isPartner)
    ? null
    : 'First add “Live with a partner”, from your age today if you already do.';
const alone = (plan: Plan, age: number): Plan => ({
  ...plan,
  incomes: endAt(plan.incomes, isPartner, age),
  expenses: endAt(plan.expenses, isPartner, age),
});

/** Fixed monthly payment that repays `amount` over the term. */
export function loanPayment(amount: number, rate: number, years: number): number {
  const r = rate / 12;
  return r === 0 ? amount / (years * 12) : amount * (r / (1 - Math.pow(1 + r, -years * 12)));
}

const monthly = (n: number) => `${money(n)} a month`;
const span = (n: number) => `${n} year${n === 1 ? '' : 's'}`;

const kind = (k: Kind) => k;
/** Starting numbers are round illustrations to adjust, not statistics. */
export const KINDS = {
  partner: kind({
    title: 'Live with a partner',
    group: 'Family',
    note: 'From then on the plan counts the money of both. If you already live together, choose your age today. Their state pension counts as 0 until you enter it.',
    blocked: (plan) =>
      plan.incomes.some(isPartner) ? 'A partner is already in your plan by then.' : null,
    params: (_, f) => [
      ageParam(f.age, Math.max(f.age, 80), f.age + 2),
      euro('pay', 'Their take-home pay a month', 8000, 50, 2000),
      euro('cost', 'Extra spending for two, a month', 4000, 50, 800),
      euro('pension', 'Their state pension a month', 4000, 50, 0),
      param('older', 'Their age', 'older', [-20, 20, 1], 0, { more: true }),
      param('stop', 'They stop working at', 'age', [50, 75, 1], DEFAULTS.retirementAge, {
        more: true,
      }),
      euro('savings', 'Savings they bring', 300_000, 5000, 0, { more: true }),
    ],
    detail: (v) => `${monthly(v['pay']!)} of pay`,
    apply: (plan, v, id) => {
      const from = v['age']!;
      const mine = (theirs: number) => theirs - v['older']!;
      let next = receive(
        plan,
        {
          id: `${id}-pay`,
          label: 'Partner’s pay',
          amount: v['pay']!,
          fromAge: from,
          toAge: mine(v['stop']!),
        },
        'other',
      );
      next = receive(
        next,
        {
          id: `${id}-pension`,
          label: 'Partner’s state pension',
          amount: v['pension']!,
          fromAge: Math.max(from, mine(DEFAULTS.pensionAge)),
        },
        'other',
      );
      next = receive(
        next,
        { id: `${id}-savings`, label: 'Savings brought in', amount: v['savings']!, fromAge: from },
        'other',
        'once',
      );
      return spend(next, {
        id: `${id}-cost`,
        label: 'Living costs for two',
        amount: v['cost']!,
        fromAge: from,
      });
    },
  }),
  child: kind({
    title: 'Have a child',
    group: 'Family',
    note: 'Enter what a child costs you after child benefit. For lower pay during leave, add “Take time off work”.',
    blocked: (_, f) => (f.age >= 60 ? 'Use “Support a relative” instead.' : null),
    params: (_, f) => [
      ageParam(f.age + 1, 60),
      euro('cost', 'Extra cost a month', 2500, 50, 500),
      euro('early', 'More in the first 3 years', 2500, 50, 0, { more: true }),
      param('years', 'Years you pay for', 'years', [16, 30, 1], 18, { more: true }),
    ],
    detail: (v) => `${monthly(v['cost']!)} for ${span(v['years']!)}`,
    apply: (plan, v, id) => {
      const from = v['age']!;
      const next = spend(plan, {
        id: `${id}-child`,
        label: 'Child',
        amount: v['cost']!,
        fromAge: from,
        toAge: from + v['years']!,
      });
      return spend(next, {
        id: `${id}-early`,
        label: 'Small child',
        amount: v['early']!,
        fromAge: from,
        toAge: from + 3,
      });
    },
  }),
  support: kind({
    title: 'Support a relative',
    group: 'Family',
    note: 'Regular help for a parent, a grown-up child or someone else.',
    params: (_, f) => [
      ageParam(f.age + 1, LAST_START - 1),
      euro('cost', 'Cost a month', 3000, 50, 300),
      param('years', 'For how long', 'years', [1, 30, 1], 5),
    ],
    detail: (v) => `${monthly(v['cost']!)} for ${span(v['years']!)}`,
    apply: (plan, v, id) =>
      spend(plan, {
        id: `${id}-support`,
        label: 'Support for a relative',
        amount: v['cost']!,
        fromAge: v['age']!,
        toAge: v['age']! + v['years']!,
      }),
  }),
  home: kind({
    title: 'Buy a home',
    group: 'Home',
    note: 'What savings do not pay is borrowed. Fees and upkeep differ a lot between countries, so check yours.',
    blocked: (plan) => (plan.home ? 'This works out one home, and your plan has one.' : null),
    params: (plan, f) => {
      // Without an entry called "Rent", a third of everyday spending is a place to start.
      const rent = plan.expenses.find(isRent)?.amount ?? f.everyday / 3;
      return [
        ageParam(f.age + 1, 85, f.age + 3),
        euro('price', "Price, in today's money", 1_000_000, 10_000, 200_000),
        euro('deposit', 'Paid from savings', 500_000, 5000, 40_000),
        euro(
          'rent',
          'Rent that stops, a month',
          Math.max(100, floorTo(f.everyday, 50)),
          50,
          floorTo(rent, 50),
          { follows: true },
        ),
        param('fees', 'Taxes and fees, share of the price', 'percent', [0, 20, 1], 8),
        param('upkeep', 'Upkeep a year, share of the price', 'percent', [0, 4, 0.5], 1, {
          more: true,
        }),
        param('rate', 'Interest on the loan', 'percent', [0, 10, 0.25], 3.5, { more: true }),
        param('years', 'Years to repay it', 'years', [5, 40, 1], 25, { more: true }),
      ];
    },
    detail: (v) => `${money(v['price']!)}, ${money(v['deposit']!)} from savings`,
    apply: (plan, v, id) => {
      const [age, price] = [v['age']!, v['price']!];
      if (price === 0) return plan;
      const loan = Math.max(0, price - v['deposit']!);
      const debtId = `${id}-mortgage`;
      let next: Plan = { ...plan, expenses: endAt(plan.expenses, isHousing, age) };
      next = spendLessFrom(next, age, v['rent']!, `${id}-rent`, 'Rent until you buy');
      next = spend(
        next,
        {
          id: `${id}-fees`,
          label: 'Taxes and fees for the home',
          amount: cents((price * v['fees']!) / 100),
          fromAge: age,
        },
        'once',
      );
      next = spend(next, {
        id: `${id}-upkeep`,
        label: 'Upkeep of the home',
        amount: cents((price * v['upkeep']!) / 100 / 12),
        fromAge: age,
      });
      if (loan > 0) {
        const rate = v['rate']! / 100;
        const debt = {
          id: debtId,
          label: 'Mortgage',
          balance: loan,
          rate,
          payment: cents(loanPayment(loan, rate, v['years']!)),
          startAge: age,
        };
        next = { ...next, debts: [...next.debts, debt] };
      }
      return { ...next, home: { value: price, buyAge: age, ...(loan > 0 ? { debtId } : {}) } };
    },
  }),
  move: kind({
    title: 'Move house',
    group: 'Home',
    note: 'To a cheaper or a dearer place, also in another town or country.',
    params: (_, f) => [
      ageParam(f.age + 1, LAST_START - 1),
      param(
        'change',
        'Living costs change by, a month',
        'change',
        [-Math.min(2000, floorTo(f.everyday, 50)), 2000, 50],
        -200,
      ),
      euro('cost', 'Cost of moving', 30_000, 500, 2000),
    ],
    detail: (v) =>
      `${money(Math.abs(v['change']!))} a month ${v['change']! < 0 ? 'cheaper' : 'dearer'}`,
    apply: (plan, v, id) => {
      const [age, change] = [v['age']!, v['change']!];
      const next = spend(
        plan,
        { id: `${id}-cost`, label: 'Moving house', amount: v['cost']!, fromAge: age },
        'once',
      );
      return change < 0
        ? spendLessFrom(next, age, -change, `${id}-before`, 'Dearer place until you move')
        : spend(next, {
            id: `${id}-housing`,
            label: 'Dearer place to live',
            amount: change,
            fromAge: age,
          });
    },
  }),
  sell: kind({
    title: 'Sell the home',
    group: 'Home',
    note: 'The loan on it is repaid first. A new home you pay for in full is a cost here and is not counted in net worth.',
    blocked: (plan) =>
      !plan.home
        ? 'There is no home in your plan by then.'
        : plan.home.sellAge !== undefined
          ? 'The home is already sold in your plan.'
          : null,
    params: (plan, f) => [
      ageParam(Math.max(f.age, plan.home?.buyAge ?? 0) + 1, LAST_START - 1, 70),
      euro('price', 'Price of the next home, 0 to rent', 1_000_000, 10_000, 0),
      euro('rent', 'Rent afterwards, a month', 4000, 50, 700),
      param('fees', 'Cost of selling, share of the value', 'percent', [0, 15, 1], 5, {
        more: true,
      }),
    ],
    detail: (v) =>
      v['price']! > 0 ? `next home ${money(v['price']!)}` : `then ${monthly(v['rent']!)} of rent`,
    apply: (plan, v, id) => {
      const [age, home] = [v['age']!, plan.home!];
      let next: Plan = {
        ...plan,
        home: { ...home, sellAge: age },
        expenses: endAt(plan.expenses, (f) => f.id.endsWith('-upkeep'), age),
      };
      next = spend(
        next,
        {
          id: `${id}-cost`,
          label: v['price']! > 0 ? 'Next home and selling costs' : 'Selling costs',
          amount: cents(v['price']! + (home.value * v['fees']!) / 100),
          fromAge: age,
        },
        'once',
      );
      return spend(next, {
        id: `${id}-housing`,
        label: 'Rent after selling',
        amount: v['rent']!,
        fromAge: age,
      });
    },
  }),
  newjob: kind({
    title: 'Change job or career',
    group: 'Work',
    note: 'From then until you stop working. It replaces the pay you have by then, including yearly extras.',
    blocked: (plan, f) => (ahead(plan, f) ? null : 'You stop working before that.'),
    params: (plan, f) => [
      workAge(plan, f),
      euro(
        'pay',
        'Take-home pay then, a month',
        15_000,
        50,
        Math.ceil(((payAt(plan, f.age + 1) || 1800) * 1.1) / 50) * 50,
      ),
    ],
    detail: (v) => monthly(v['pay']!),
    apply: (plan, v, id) =>
      receive(
        changePay(plan, v['age']!, 0),
        { id: `${id}-pay`, label: 'Pay from the new job', amount: v['pay']!, fromAge: v['age']! },
        'employment',
      ),
  }),
  business: kind({
    title: 'Start a business',
    group: 'Work',
    note: 'Your pay stops, and the first years bring in less. Enter what you take home after costs and tax.',
    blocked: (plan, f) => (ahead(plan, f) ? null : 'You stop working before that.'),
    params: (plan, f) => [
      workAge(plan, f),
      euro('cost', 'Money you put in', 300_000, 1000, 10_000),
      param('years', 'Years until it pays well', 'years', [1, 8, 1], 2),
      euro('early', 'What you take home until then, a month', 8000, 50, 500),
      euro(
        'pay',
        'And after that, a month',
        15_000,
        50,
        Math.ceil((payAt(plan, f.age + 1) || 2000) / 50) * 50,
      ),
    ],
    detail: (v) => `${span(v['years']!)} on ${monthly(v['early']!)}`,
    apply: (plan, v, id) => {
      const [age, later] = [v['age']!, v['age']! + v['years']!];
      let next = changePay(plan, age, 0);
      next = spend(
        next,
        {
          id: `${id}-cost`,
          label: 'Money for the business',
          amount: v['cost']!,
          fromAge: age,
        },
        'once',
      );
      next = receive(
        next,
        {
          id: `${id}-early`,
          label: 'First years of the business',
          amount: v['early']!,
          fromAge: age,
          toAge: later,
        },
        'employment',
      );
      return later >= plan.retirementAge
        ? next
        : receive(
            next,
            {
              id: `${id}-pay`,
              label: 'Income from the business',
              amount: v['pay']!,
              fromAge: later,
            },
            'employment',
          );
    },
  }),
  break: kind({
    title: 'Take time off work',
    group: 'Work',
    note: 'Parental leave, study, care for someone, or a long break. Your pay then returns. Counts a state pension about 2.5% lower for each year; some countries credit parental leave.',
    blocked: needsWork,
    params: (plan, f) => [
      workAge(plan, f),
      param('years', 'For how long', 'years', [1, 10, 1], 1),
      euro('benefit', 'Money you still get, a month', 5000, 50, 0),
      euro('cost', 'Cost of a course or trip', 100_000, 1000, 0, { more: true }),
    ],
    detail: (v) => `${span(v['years']!)} on ${monthly(v['benefit']!)}`,
    apply: (plan, v, id, f) => {
      const [age, until] = [v['age']!, v['age']! + v['years']!];
      const next = spend(
        lessPension(changePay(plan, age, 0, until), v['years']!, f),
        { id: `${id}-cost`, label: 'Course or trip', amount: v['cost']!, fromAge: age },
        'once',
      );
      return receive(
        next,
        {
          id: `${id}-benefit`,
          label: 'Money during time off',
          amount: v['benefit']!,
          fromAge: age,
          toAge: until,
        },
        'other',
      );
    },
  }),
  'part-time': kind({
    title: 'Work part-time',
    group: 'Work',
    note: 'Counts a state pension that is lower in proportion. Your pension office knows the real amount.',
    blocked: needsWork,
    params: (plan, f) => [
      workAge(plan, f, Math.max(f.age + 1, 60)),
      param('until', 'Until age', 'age', [f.age + 2, plan.retirementAge, 1], plan.retirementAge, {
        follows: true,
      }),
      param('share', 'Pay you keep', 'percent', [10, 95, 5], 60),
    ],
    detail: (v) => `${v['share']}% of your pay`,
    apply: (plan, v, _, f) => {
      const [age, share] = [v['age']!, v['share']! / 100];
      const until = Math.max(age + 1, v['until']!);
      return lessPension(changePay(plan, age, share, until), (until - age) * (1 - share), f);
    },
  }),
  retire: kind({
    title: 'Stop working earlier or later',
    group: 'Work',
    note: 'Stopping earlier counts a state pension about 2.5% lower for each year. Working longer leaves it the same.',
    blocked: (_, f) => (f.working || f.jobAhead ? null : NO_WORK),
    params: (plan, f) => [
      ageParam(
        clamp(f.age + 1, LIMITS.retirement.min, LIMITS.retirement.max),
        LIMITS.retirement.max,
        plan.retirementAge - 3,
        'You stop working at',
      ),
    ],
    detail: () => 'the end of your pay',
    apply: (plan, v) => stopWorkingAt(plan, v['age']!),
  }),
  cost: kind({
    title: 'Pay a big one-time cost',
    group: 'Money',
    note: 'A car, a renovation, a wedding, a course.',
    params: (_, f) => [
      ageParam(f.age + 1, LAST_START - 1),
      euro('cost', "Cost, in today's money", 200_000, 1000, 10_000),
    ],
    detail: (v) => money(v['cost']!),
    apply: (plan, v, id) =>
      spend(
        plan,
        { id: `${id}-cost`, label: 'Big one-time cost', amount: v['cost']!, fromAge: v['age']! },
        'once',
      ),
  }),
  gift: kind({
    title: 'Receive an inheritance or gift',
    group: 'Money',
    note: 'Enter what is left after tax. Count only on what is certain.',
    params: (_, f) => [
      ageParam(f.age + 1, LAST_START - 1),
      euro('amount', "Amount, in today's money", 1_000_000, 5000, 20_000),
    ],
    detail: (v) => money(v['amount']!),
    apply: (plan, v, id) =>
      receive(
        plan,
        {
          id: `${id}-gift`,
          label: 'Inheritance or gift',
          amount: v['amount']!,
          fromAge: v['age']!,
        },
        'other',
        'once',
      ),
  }),
  job: kind({
    title: 'Lose my job',
    group: 'If things go wrong',
    test: true,
    note: 'Your pay stops and later returns as it was.',
    blocked: needsWork,
    params: (plan, f) => [
      workAge(plan, f),
      param('years', 'Time without pay', 'years', [1, 5, 1], 1),
      euro('benefit', 'Benefits a month', 5000, 50, 0),
    ],
    detail: (v) => `${span(v['years']!)} without pay`,
    apply: (plan, v, id) => {
      const [age, until] = [v['age']!, v['age']! + v['years']!];
      return receive(
        changePay(plan, age, 0, until),
        {
          id: `${id}-benefit`,
          label: 'Unemployment benefit',
          amount: v['benefit']!,
          fromAge: age,
          toAge: until,
        },
        'other',
      );
    },
  }),
  illness: kind({
    title: 'Be ill for a long time',
    group: 'If things go wrong',
    test: true,
    note: 'Sick pay or a benefit replaces part of your pay, and there can be extra costs.',
    blocked: needsWork,
    params: (plan, f) => [
      workAge(plan, f),
      param('years', 'For how long', 'years', [1, 10, 1], 2),
      param('share', 'Pay you still get', 'percent', [0, 95, 5], 50),
      euro('cost', 'Extra cost a month', 3000, 50, 0),
    ],
    detail: (v) => `${span(v['years']!)} on ${v['share']}% of your pay`,
    apply: (plan, v, id) => {
      const [age, until] = [v['age']!, v['age']! + v['years']!];
      return spend(changePay(plan, age, v['share']! / 100, until), {
        id: `${id}-cost`,
        label: 'Costs of illness',
        amount: v['cost']!,
        fromAge: age,
        toAge: until,
      });
    },
  }),
  separate: kind({
    title: 'Separate from my partner',
    group: 'If things go wrong',
    test: true,
    note: 'Their income and the extra spending for two end. The home stays with you here, which is not always so.',
    blocked: needsPartner,
    params: (plan, f) => {
      const start = f.age + 5;
      const at = projectPlan({ ...plan, planningAge: start }).at(-1)!;
      const half = floorTo(Math.max(0, at.spendable) / at.index / 2, 1000);
      return [
        ageParam(f.age + 1, LAST_START - 1, start),
        euro('savings', 'Savings you give up, and other costs', 500_000, 1000, half, {
          follows: true,
        }),
        euro('cost', 'Extra living costs on your own, a month', 3000, 50, 0),
      ];
    },
    detail: (v) => `${money(v['savings']!)} given up`,
    apply: (plan, v, id) => {
      const next = spend(
        alone(plan, v['age']!),
        {
          id: `${id}-savings`,
          label: 'Savings given up',
          amount: v['savings']!,
          fromAge: v['age']!,
        },
        'once',
      );
      return spend(next, {
        id: `${id}-cost`,
        label: 'Living on my own',
        amount: v['cost']!,
        fromAge: v['age']!,
      });
    },
  }),
  widow: kind({
    title: 'Lose my partner',
    group: 'If things go wrong',
    test: true,
    note: 'Their income and the extra spending for two end. Many countries pay a survivor’s pension.',
    blocked: needsPartner,
    params: (_, f) => [
      ageParam(f.age + 1, LAST_START - 1, f.age + 10),
      euro('pension', 'Survivor’s pension or insurance, a month', 4000, 50, 0),
    ],
    detail: (v) => `${monthly(v['pension']!)} for survivors`,
    apply: (plan, v, id) =>
      receive(
        alone(plan, v['age']!),
        {
          id: `${id}-pension`,
          label: 'Survivor’s pension',
          amount: v['pension']!,
          fromAge: v['age']!,
        },
        'other',
      ),
  }),
  care: kind({
    title: 'Need care later',
    group: 'If things go wrong',
    test: true,
    note: 'Extra costs from then until the end of the plan.',
    params: (_, f) => [
      ageParam(Math.max(f.age + 1, 60), LAST_START - 1, 85),
      euro('cost', 'Extra cost a month', 6000, 100, 1000),
    ],
    detail: (v) => `${monthly(v['cost']!)} more`,
    apply: (plan, v, id) =>
      spend(plan, { id: `${id}-care`, label: 'Care', amount: v['cost']!, fromAge: v['age']! }),
  }),
};

export const isTest = (c: Pick<Choice, 'kind'>) => KINDS[c.kind].test === true;

/** Keeps values inside their limits, which can move when something else changes. */
export function valuesOf(params: Param[], values: Values = {}): Values {
  return Object.fromEntries(
    params.map((p) => [p.name, clamp(values[p.name] ?? p.start, p.min, p.max)]),
  );
}

export type Laid = {
  choice: Choice;
  /** Complete, and as they are counted. */
  values: Values;
  /** Why it is not counted, or null. */
  blocked: string | null;
};

/** In the order of life. The end of work comes first, because the others depend on it. */
const inOrder = (path: Path) =>
  [...path].sort(
    (a, b) =>
      Number(b.kind === 'retire') - Number(a.kind === 'retire') ||
      (a.values['age'] ?? 0) - (b.values['age'] ?? 0),
  );

/** Lays decisions over a plan one after the other, each on what the earlier ones made of it. */
export function layLife(plan: Plan, path: Path): { plan: Plan; steps: Laid[] } {
  const steps: Laid[] = [];
  let next = plan;
  for (const choice of inOrder(path)) {
    const k: Kind = KINDS[choice.kind];
    const f = facts(next);
    const blocked = k.blocked?.(next, f) ?? null;
    const values = valuesOf(k.params(next, f), choice.values);
    if (!blocked) next = k.apply(next, values, `${PREFIX}${choice.id}`, f);
    steps.push({ choice, values, blocked });
  }
  return { plan: next, steps };
}

export const applyLife = (plan: Plan, path: Path): Plan =>
  path.length === 0 ? plan : layLife(plan, path).plan;

/** Where the age to stop working comes from a decision, that is the age to start from. */
export function foldRetirement(plan: Plan, path: Path): { plan: Plan; path: Path } {
  const retire = path.filter((c) => c.kind === 'retire');
  return retire.length === 0
    ? { plan, path }
    : { plan: applyLife(plan, retire), path: path.filter((c) => c.kind !== 'retire') };
}

/** Decisions whose time has come by `today`: from then on they are ordinary entries. */
export function splitDue(plan: Plan, path: Path, today: string): { due: Path; rest: Path } {
  const now = monthsBetween(plan.birthDate, today);
  const isDue = (c: Choice) => (c.values['age'] ?? 0) * 12 <= now;
  return { due: path.filter(isDue), rest: path.filter((c) => !isDue(c)) };
}

/** Whether another one of this kind can be added at some point of this life. */
export function blockedNow(plan: Plan, which: ChoiceKind, path: Path): string | null {
  if (which === 'retire' && path.some((c) => c.kind === 'retire'))
    return 'It is already one of your decisions. Change the age there.';
  const k: Kind = KINDS[which];
  return k.blocked?.(plan, facts(plan)) ?? null;
}

export const describeKind = (which: ChoiceKind): Kind => KINDS[which];
export const paramsFor = (plan: Plan, which: ChoiceKind) =>
  describeKind(which).params(plan, facts(plan));

export function paramText(p: Param, n: number): string {
  switch (p.unit) {
    case 'money':
      return money(n);
    case 'change':
      return `${n > 0 ? '+' : n < 0 ? '−' : ''}${money(Math.abs(n))}`;
    case 'percent':
      return percent(n / 100);
    case 'years':
      return span(n);
    case 'older':
      return n === 0 ? 'the same as yours' : `${span(Math.abs(n))} ${n > 0 ? 'older' : 'younger'}`;
    case 'age':
      return String(n);
  }
}

const MAX_CHOICES = 20;
function readPath(raw: unknown, tests: boolean): Path {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  return raw.slice(0, MAX_CHOICES).flatMap((c): Choice[] => {
    if (!isRecord(c) || typeof c['kind'] !== 'string' || !isRecord(c['values'])) return [];
    if (!Object.hasOwn(KINDS, c['kind'])) return [];
    const which = c['kind'] as ChoiceKind;
    if (isTest({ kind: which }) !== tests) return [];
    const values = compact(
      Object.fromEntries(
        Object.entries(c['values'])
          .slice(0, 12)
          .map(([k, v]) => [k, num(v, -LIMITS.amount, LIMITS.amount)]),
      ),
    ) as Values;
    if (values['age'] === undefined) return [];
    const id = typeof c['id'] === 'string' && /^[\w-]{1,40}$/.test(c['id']) ? c['id'] : newId();
    if (seen.has(id)) return [];
    seen.add(id);
    return [{ id, kind: which, values }];
  });
}

/** The gate for decisions from storage, links and files. Never fails, at worst it is empty. */
export function readLife(raw: unknown): Life {
  if (!isRecord(raw)) return NO_LIFE;
  const paths = Array.isArray(raw['paths'])
    ? raw['paths'].slice(0, 2).map((p) => readPath(p, false))
    : [];
  return {
    paths: paths.length ? paths : [[]],
    at: raw['at'] === 1 && paths.length === 2 ? 1 : 0,
    tests: readPath(raw['tests'], true),
  };
}
