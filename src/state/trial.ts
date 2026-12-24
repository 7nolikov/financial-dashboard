import {
  cautiousPlan,
  monthsBetween,
  projectPlan,
  summarize,
  type Debt,
  type Plan,
} from '../engine';
import { money, percent } from '../ui/format';
import { DEFAULTS, LIMITS, newId } from './validate';

/**
 * "What if": changes tried on a plan without touching it (ADR-0005). A trial turns
 * one plan into another, so the engine that answers "will it last?" stays the only one.
 */

export type EventId = 'child' | 'home' | 'job' | 'part-time' | 'cost' | 'care';
export type EventValues = Record<string, number>;

export type Trial = {
  /** Change in monthly spending, for life. Negative means spending less. */
  spend: number;
  /** Extra monthly income after tax, or the pay of a new job. */
  earn: number;
  /** Invested each month on top of the plan, from money that is left over. */
  invest: number;
  /** Missing = as in the plan. */
  retireAt?: number;
  /** Invest the cash above the safety buffer. */
  investCash: boolean;
  /** Paid each month on top, on the most expensive debt. */
  payDebt: number;
  /** Use the cash above the safety buffer to repay that debt. */
  clearDebt: boolean;
  events: Partial<Record<EventId, EventValues>>;
};

export const NO_TRIAL: Trial = {
  spend: 0,
  earn: 0,
  invest: 0,
  investCash: false,
  payDebt: 0,
  clearDebt: false,
  events: {},
};

export const isEmpty = (t: Trial) =>
  !t.spend &&
  !t.earn &&
  !t.invest &&
  !t.investCash &&
  !t.payDebt &&
  !t.clearDebt &&
  t.retireAt === undefined &&
  !Object.keys(t.events).length;

const clamp = (n: number, min: number, max: number) =>
  Math.min(Math.max(min, max), Math.max(min, n));
const cents = (n: number) => Math.round(n * 100) / 100;
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const floorTo = (n: number, step: number) => Math.max(0, Math.floor(n / step) * step);

export const ageOf = (plan: Plan) => Math.floor(monthsBetween(plan.birthDate, plan.asOf) / 12);

type Flow = Plan['expenses'][number];
const runsNow = (f: Flow, months: number) =>
  f.frequency !== 'once' && (f.fromAge ?? 0) * 12 <= months && (f.toAge ?? Infinity) * 12 > months;
const perMonth = (f: Flow) => (f.frequency === 'yearly' ? f.amount / 12 : f.amount);

/** Everyday spending without an end: the only kind a lasting change can apply to. */
const isEveryday = (f: Flow, months: number) =>
  f.frequency === 'monthly' && !f.fixed && f.toAge === undefined && runsNow(f, months);

/** What the plan says about now and the coming year, which decides what can be changed. */
export function facts(plan: Plan) {
  const months = monthsBetween(plan.birthDate, plan.asOf);
  const age = Math.floor(months / 12);
  const retired = months >= plan.retirementAge * 12;
  const pay = retired
    ? 0
    : sum(plan.incomes.filter((i) => i.kind === 'employment' && runsNow(i, months)).map(perMonth));
  const jobAhead = plan.incomes.some(
    (i) =>
      i.kind === 'employment' &&
      i.frequency !== 'once' &&
      (i.fromAge ?? 0) * 12 > months &&
      i.fromAge! < plan.retirementAge,
  );
  // The engine's own first year, so these are the same amounts as in the result.
  const near = { ...plan, planningAge: age + 2 };
  const points = projectPlan(near);
  const year = points.slice(1, 13);
  const average = (of: (p: (typeof year)[number]) => number) =>
    sum(year.map((p) => of(p) / p.index)) / year.length;
  const out = average((p) => p.expenses - p.oneOffExpenses + p.debtPayments);
  const saving = average((p) => p.plannedContributions);
  const otherIncome = sum(
    plan.incomes.filter((i) => i.kind !== 'employment' && runsNow(i, months)).map(perMonth),
  );
  const stopsSoon = pay > 0 && plan.retirementAge * 12 - months < 12;
  const margin = summarize(near, points).monthlyMargin;
  const spareCash = floorTo(plan.cash - plan.bufferTarget * out, 100);
  const costliest = plan.debts
    .filter((d) => d.startAge === undefined && d.balance > 0 && d.rate > 0)
    .sort((a, b) => b.rate - a.rate)[0] as Debt | undefined;
  return {
    age,
    retired,
    working: pay > 0,
    /** Of working age without pay, now or planned: a job changes more than any saving can. */
    betweenJobs: !retired && pay === 0 && !jobAhead,
    jobAhead,
    pay,
    otherIncome,
    /** Pay ends within the coming year, so that year's average says nothing about today. */
    stopsSoon,
    /** What today's income leaves uncovered each month; 0 when it covers everything. */
    deficit: Math.max(0, stopsSoon ? out - pay - otherIncome : -margin),
    everyday: sum(plan.expenses.filter((e) => isEveryday(e, months)).map((e) => e.amount)),
    out,
    saving,
    /** Left each month after planned saving. */
    room: margin - saving,
    /** Cash beyond the safety buffer. */
    spareCash,
    costliest,
    /** How much of the costliest debt that cash could repay today. */
    clearable: costliest ? Math.min(costliest.balance, spareCash) : 0,
  };
}

/** From when until when this person is paid for work, in months of age; null without work. */
export function workSpan(plan: Plan): { from: number; to: number } | null {
  const now = monthsBetween(plan.birthDate, plan.asOf);
  const jobs = plan.incomes.filter(
    (i) => i.kind === 'employment' && i.frequency !== 'once' && i.amount > 0,
  );
  const from = Math.max(now, Math.min(...jobs.map((i) => (i.fromAge ?? 0) * 12)));
  const to = Math.min(
    plan.retirementAge * 12,
    Math.max(...jobs.map((i) => (i.toAge ?? Infinity) * 12)),
  );
  return jobs.length > 0 && to > from ? { from, to } : null;
}

/** How long repaying takes, and what it costs in interest; null when it never ends. */
export function payoff(d: Pick<Debt, 'balance' | 'rate' | 'payment'>) {
  let [owed, months, interest] = [d.balance, 0, 0];
  while (owed > 0) {
    if (++months > 1200) return null;
    const cost = (owed * d.rate) / 12;
    interest += cost;
    owed = owed + cost - d.payment;
  }
  return { months, interest };
}

/** Bad luck is worth testing, but nobody decides to have it. */
const TESTS: EventId[] = ['job', 'care'];

/** The part of a trial that someone can decide on. */
export function keepable(trial: Trial): { trial: Trial; testsLeftOut: boolean } {
  const events = { ...trial.events };
  for (const id of TESTS) delete events[id];
  const testsLeftOut = TESTS.some((id) => trial.events[id] !== undefined);
  return { trial: { ...trial, events }, testsLeftOut };
}

/** Raises or lowers everyday spending, shared in proportion over its entries. */
export function changeSpending(plan: Plan, change: number, only?: (f: Flow) => boolean): Plan {
  const months = monthsBetween(plan.birthDate, plan.asOf);
  const fits = (e: Flow) => isEveryday(e, months) && (!only || only(e));
  const total = sum(plan.expenses.filter(fits).map((e) => e.amount));
  if (total <= 0) return plan;
  const factor = Math.max(0, total + change) / total;
  return {
    ...plan,
    expenses: plan.expenses.map((e) => (fits(e) ? { ...e, amount: cents(e.amount * factor) } : e)),
  };
}

/** From `age` on (until `until`), work pays `share` of what it did. */
function changePay(plan: Plan, age: number, share: number, until?: number): Plan {
  return {
    ...plan,
    incomes: plan.incomes.flatMap((i) => {
      const [from, to] = [i.fromAge ?? 0, i.toAge ?? Infinity];
      if (i.kind !== 'employment' || i.frequency === 'once' || to <= age) return [i];
      if (from >= (until ?? Infinity)) return [i];
      const parts = [];
      if (from < age) parts.push({ ...i, toAge: age });
      if (share > 0) {
        const part = {
          ...i,
          id: `${PREFIX}${i.id}-less`,
          amount: cents(i.amount * share),
          fromAge: Math.max(from, age),
        };
        const end = Math.min(to, until ?? Infinity);
        parts.push(end === Infinity ? part : { ...part, toAge: end });
      }
      if (until !== undefined && to > until)
        parts.push({ ...i, id: `${PREFIX}${i.id}-after`, fromAge: until });
      return parts;
    }),
  };
}

const PREFIX = 'whatif-';

export type Param = {
  name: string;
  label: string;
  unit: 'age' | 'money' | 'percent';
  min: number;
  max: number;
  step: number;
  start: number;
};
type Facts = ReturnType<typeof facts>;
type LifeEventType = {
  id: EventId;
  title: string;
  note: string;
  offered: (plan: Plan, f: Facts) => boolean;
  params: (plan: Plan, f: Facts) => Param[];
  apply: (plan: Plan, v: EventValues, f: Facts) => Plan;
};

const ageParam = (label: string, min: number, max: number, start = min): Param => ({
  name: 'age',
  label,
  unit: 'age',
  min,
  max: Math.max(min, max),
  step: 1,
  start: clamp(start, min, max),
});
const euro = (name: string, label: string, max: number, step: number, start: number): Param => ({
  name,
  label,
  unit: 'money',
  min: 0,
  max,
  step,
  start,
});

const LOAN = { rate: 0.035, years: 25 };
/** Fixed monthly payment that repays `amount` over the term. */
export function loanPayment(amount: number, rate: number, years: number): number {
  const r = rate / 12;
  return amount * (r / (1 - Math.pow(1 + r, -years * 12)));
}

const isRent = (f: Flow) => /\brent\b/i.test(f.label);
const addExpense = (plan: Plan, e: Omit<Flow, 'frequency'>, frequency: Flow['frequency']) => ({
  ...plan,
  expenses: [...plan.expenses, { ...e, frequency }],
});

/** Starting numbers are round illustrations to adjust, not statistics. */
export const LIFE_EVENTS: LifeEventType[] = [
  {
    id: 'child',
    title: 'Have a child',
    note: 'Extra costs for 18 years.',
    offered: (_, f) => f.age < 50,
    params: (_, f) => [
      ageParam('Your age then', f.age + 1, 55),
      euro('cost', 'Extra cost a month', 1500, 50, 500),
    ],
    apply: (plan, v) =>
      addExpense(
        plan,
        {
          id: `${PREFIX}child`,
          label: 'Child',
          amount: v['cost']!,
          fromAge: v['age']!,
          toAge: v['age']! + 18,
        },
        'monthly',
      ),
  },
  {
    id: 'home',
    title: 'Buy a home',
    note: `The rest is borrowed at ${percent(LOAN.rate)} over ${LOAN.years} years. Fees and upkeep are not included.`,
    offered: (plan, f) => !plan.home && f.age < 70,
    params: (plan, f) => {
      // Without an entry called "Rent", a third of everyday spending is a place to start.
      const rent = plan.expenses.find(isRent)?.amount ?? f.everyday / 3;
      return [
        ageParam('Your age then', f.age + 1, 70, f.age + 3),
        euro('price', "Price, in today's money", 600_000, 10_000, 200_000),
        euro(
          'deposit',
          'Paid from savings',
          300_000,
          5000,
          clamp(floorTo(plan.cash, 5000), 0, 40_000),
        ),
        euro(
          'rent',
          'Rent that stops',
          Math.max(100, floorTo(f.everyday, 50)),
          50,
          floorTo(rent, 50),
        ),
      ];
    },
    apply: (plan, v, f) => {
      const [age, price] = [v['age']!, v['price']!];
      if (price === 0) return plan;
      const loan = Math.max(0, price - v['deposit']!);
      // An entry called "Rent" is the one that ends; otherwise it is part of everyday spending.
      const named = plan.expenses.find(isRent);
      const only = named && named.amount >= v['rent']! ? isRent : undefined;
      const rent = Math.min(v['rent']!, f.everyday);
      let next = changeSpending(plan, -rent, only);
      if (rent > 0) {
        next = addExpense(
          next,
          { id: `${PREFIX}rent`, label: 'Rent until you buy', amount: rent, toAge: age },
          'monthly',
        );
      }
      const id = `${PREFIX}mortgage`;
      return {
        ...next,
        debts: loan
          ? [
              ...next.debts,
              {
                id,
                label: 'Mortgage',
                balance: loan,
                rate: LOAN.rate,
                payment: cents(loanPayment(loan, LOAN.rate, LOAN.years)),
                startAge: age,
              },
            ]
          : next.debts,
        home: { value: price, buyAge: age, ...(loan ? { debtId: id } : {}) },
      };
    },
  },
  {
    id: 'job',
    title: 'Lose my job for a year',
    note: 'Your pay stops for a year and then returns.',
    offered: (plan, f) => f.working && f.age + 1 < plan.retirementAge,
    params: (plan, f) => [
      ageParam('Your age then', f.age + 1, plan.retirementAge - 1),
      euro('benefit', 'Benefits a month', Math.max(100, floorTo(f.pay, 50)), 50, 0),
    ],
    apply: (plan, v) => {
      const next = changePay(plan, v['age']!, 0, v['age']! + 1);
      if (!v['benefit']) return next;
      return {
        ...next,
        incomes: [
          ...next.incomes,
          {
            id: `${PREFIX}benefit`,
            label: 'Unemployment benefit',
            amount: v['benefit'],
            frequency: 'monthly',
            kind: 'other',
            fromAge: v['age']!,
            toAge: v['age']! + 1,
          },
        ],
      };
    },
  },
  {
    id: 'part-time',
    title: 'Work part-time',
    note: 'From then until you stop working. A lower state pension is not included.',
    offered: (plan, f) => f.working && f.age + 1 < plan.retirementAge,
    params: (plan, f) => [
      ageParam('From age', f.age + 1, plan.retirementAge - 1, Math.max(f.age + 1, 60)),
      {
        name: 'share',
        label: 'Pay you keep',
        unit: 'percent',
        min: 20,
        max: 95,
        step: 5,
        start: 60,
      },
    ],
    apply: (plan, v) => changePay(plan, v['age']!, v['share']! / 100),
  },
  {
    id: 'cost',
    title: 'Pay a big one-time cost',
    note: 'A car, a repair, a wedding.',
    offered: () => true,
    params: (plan, f) => [
      ageParam('Your age then', f.age + 1, plan.planningAge - 1),
      euro('cost', "Cost, in today's money", 100_000, 1000, 10_000),
    ],
    apply: (plan, v) =>
      addExpense(
        plan,
        { id: `${PREFIX}cost`, label: 'Big one-time cost', amount: v['cost']!, fromAge: v['age']! },
        'once',
      ),
  },
  {
    id: 'care',
    title: 'Need care later',
    note: 'Extra costs until the end of the plan.',
    offered: () => true,
    params: (plan, f) => [
      ageParam('From age', Math.max(f.age + 1, 60), plan.planningAge - 1, 85),
      euro('cost', 'Extra cost a month', 4000, 100, 1000),
    ],
    apply: (plan, v) =>
      addExpense(
        plan,
        { id: `${PREFIX}care`, label: 'Care', amount: v['cost']!, fromAge: v['age']! },
        'monthly',
      ),
  },
];

/** Keeps values inside their limits, which can move when another change is made. */
export function eventValues(params: Param[], values: EventValues = {}): EventValues {
  return Object.fromEntries(
    params.map((p) => [p.name, clamp(values[p.name] ?? p.start, p.min, p.max)]),
  );
}

/** A state pension is built up over a career; this is one year of a 40-year one. */
export const PENSION_LOSS_PER_YEAR = 0.025;

export function leverLimits(plan: Plan, trial: Trial) {
  const f = facts(plan);
  const earns = f.working || f.jobAhead || (f.betweenJobs && trial.earn > 0);
  const free = earns ? floorTo(f.room - trial.spend + trial.earn, 10) : 0;
  // The same cash cannot both repay a debt and be invested.
  const idle = f.spareCash - (trial.clearDebt && f.clearable >= 100 ? f.clearable : 0);
  const payDebt = f.costliest ? Math.min(free, Math.ceil(f.costliest.balance / 10) * 10) : 0;
  return {
    spend: floorTo(f.everyday / 2, 10),
    earn: f.betweenJobs ? { max: 4000, step: 50 } : { max: 1000, step: 10 },
    /** Only money that is really left over can be invested or repaid. */
    payDebt,
    invest: floorTo(free - Math.min(trial.payDebt, payDebt), 10),
    retire:
      earns && f.age + 1 <= LIMITS.retirement.max
        ? {
            min: Math.min(plan.retirementAge, Math.max(f.age + 1, plan.retirementAge - 10, 40)),
            max: Math.max(75, plan.retirementAge),
          }
        : null,
    clearDebt: f.clearable >= 100 ? f.clearable : 0,
    cash: idle >= 1000 ? idle : 0,
  };
}

/** Stopping early means fewer years of contributions for a pension that has not started. */
function stopWorkingAt(plan: Plan, age: number): Plan {
  const lost = Math.max(0, plan.retirementAge - age) * PENSION_LOSS_PER_YEAR;
  const now = monthsBetween(plan.birthDate, plan.asOf);
  return {
    ...plan,
    retirementAge: age,
    incomes: plan.incomes.map((i) =>
      lost > 0 && i.kind === 'pension' && (i.fromAge ?? 0) * 12 > now
        ? { ...i, amount: cents(i.amount * (1 - lost)) }
        : i,
    ),
  };
}

/** Repays part of the costliest debt from cash and raises its payment. */
function repay(plan: Plan, debt: Debt, lump: number, extra: number): Plan {
  const debts = plan.debts
    .map((d) =>
      d.id === debt.id ? { ...d, balance: cents(d.balance - lump), payment: d.payment + extra } : d,
    )
    .filter((d) => d.balance > 0);
  const next = { ...plan, cash: plan.cash - lump, debts };
  if (plan.home?.debtId && !debts.some((d) => d.id === plan.home!.debtId)) {
    next.home = { ...plan.home };
    delete next.home.debtId;
  }
  return next;
}

export function applyEvents(plan: Plan, trial: Trial): Plan {
  return LIFE_EVENTS.reduce((p, e) => {
    const values = trial.events[e.id];
    const f = facts(p);
    if (!values || !e.offered(p, f)) return p;
    return e.apply(p, eventValues(e.params(p, f), values), f);
  }, plan);
}

function applyLevers(plan: Plan, trial: Trial): Plan {
  const f = facts(plan);
  const limits = leverLimits(plan, trial);
  let next = changeSpending(plan, clamp(trial.spend, -limits.spend, limits.spend));
  if (trial.retireAt !== undefined && limits.retire) {
    next = stopWorkingAt(next, clamp(trial.retireAt, limits.retire.min, limits.retire.max));
  }
  if (trial.earn > 0) {
    next = {
      ...next,
      incomes: [
        ...next.incomes,
        {
          id: `${PREFIX}earn`,
          label: f.betweenJobs ? 'Pay from a new job' : 'Extra income',
          amount: trial.earn,
          frequency: 'monthly',
          kind: f.retired ? 'other' : 'employment',
        },
      ],
    };
  }
  const invest = clamp(trial.invest, 0, limits.invest);
  const cleared = trial.clearDebt ? limits.clearDebt : 0;
  const extra = clamp(trial.payDebt, 0, limits.payDebt);
  if (f.costliest && (cleared > 0 || extra > 0)) next = repay(next, f.costliest, cleared, extra);
  const lump = trial.investCash ? limits.cash : 0;
  if (invest > 0 || lump > 0) {
    next = {
      ...next,
      cash: next.cash - lump,
      investments: [
        ...next.investments,
        {
          id: `${PREFIX}invest`,
          label: 'Extra investing',
          balance: lump,
          contribution: invest,
          rate: DEFAULTS.investmentRate,
        },
      ],
    };
  }
  return next;
}

export const applyTrial = (plan: Plan, trial: Trial): Plan =>
  applyEvents(applyLevers(plan, trial), trial);

/** The tried plan as one that can be saved: its new entries get ids of their own. */
export function settle(plan: Plan): { plan: Plan; ids: Map<string, string> } {
  const ids = new Map<string, string>();
  const fresh = <T extends { id: string }>(items: T[]): T[] =>
    items.map((i) => {
      if (!i.id.startsWith(PREFIX)) return i;
      const id = newId();
      ids.set(i.id, id);
      return { ...i, id };
    });
  const next: Plan = {
    ...plan,
    incomes: fresh(plan.incomes),
    expenses: fresh(plan.expenses),
    investments: fresh(plan.investments),
    debts: fresh(plan.debts),
  };
  const linked = plan.home?.debtId && ids.get(plan.home.debtId);
  return {
    plan: linked ? { ...next, home: { ...plan.home!, debtId: linked } } : next,
    ids,
  };
}

/** The levers of a trial in words: "invest €300 more a month and spend €80 less a month". */
export function describeLevers(t: Partial<Trial>, plan: Plan): string {
  const f = facts(plan);
  const parts = [
    t.investCash && 'invest the cash above your buffer',
    t.clearDebt && f.costliest && `repay “${f.costliest.label}” from savings`,
    t.payDebt && f.costliest && `pay ${money(t.payDebt)} more a month on “${f.costliest.label}”`,
    t.invest && `invest ${money(t.invest)} more a month`,
    t.spend && `spend ${money(Math.abs(t.spend))} ${t.spend < 0 ? 'less' : 'more'} a month`,
    t.earn &&
      (f.betweenJobs
        ? `earn ${money(t.earn)} a month in a job`
        : `bring in ${money(t.earn)} more a month`),
    t.retireAt !== undefined &&
      (t.retireAt >= plan.retirementAge
        ? `work until ${t.retireAt}`
        : `stop working at ${t.retireAt}`),
  ].filter((p): p is string => typeof p === 'string');
  const last = parts.pop() ?? '';
  const text = parts.length ? `${parts.join(', ')} and ${last}` : last;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export type Goal = 'expected' | 'cautious' | 'room';
export type Way = {
  id: 'mix' | 'spend' | 'retire' | 'earn' | 'invest' | 'cash' | 'together';
  levers: Partial<Trial>;
  title: string;
  /** What the calculation takes into account and nobody should overlook. */
  note?: string;
  /** Age in months when it still falls short in the case aimed at; null when it holds. */
  shortAt: number | null;
};

export const shortAt = (plan: Plan, cautious: boolean): number | null => {
  const month = projectPlan(cautious ? cautiousPlan(plan) : plan).find((p) => p.cash < -0.005);
  return month ? month.ageMonths - 1 : null;
};

/** Smallest multiple of `step` up to `max` that works, or null. More must never hurt. */
function smallest(max: number, step: number, works: (n: number) => boolean): number | null {
  let [low, high] = [0, Math.floor(max / step)];
  if (high < 1 || !works(high * step)) return null;
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (works(middle * step)) high = middle;
    else low = middle;
  }
  return high * step;
}

/**
 * Suggestions stop where they would no longer be good advice, well before the sliders do.
 * The limits hold for everything decided so far together, not for each step again.
 */
export const REALISTIC = { cut: 0.2, mixedCut: 0.12, earn: 500, workUntil: 70 };
export type Decided = { cut: number; earn: number };

/**
 * The gentlest way that is enough. A deep cut comes late, because many budgets have no
 * room for one, and investing a lump sum never comes: that is not a small step.
 */
export function gentlest(ways: Way[], everyday: number): Way | undefined {
  const deep = (w: Way) => w.id === 'spend' && -(w.levers.spend ?? 0) > everyday * 0.15;
  const enough = ways.filter((w) => w.shortAt === null && w.id !== 'cash');
  const order: Way['id'][] = ['mix', 'spend', 'earn', 'invest', 'retire', 'together'];
  const sorted = order.flatMap((id) => enough.filter((w) => w.id === id));
  return sorted.find((w) => !deep(w) && w.id !== 'together') ?? sorted.find(deep) ?? sorted[0];
}

/** Money needed within ten years is too soon to suggest investing it. */
export const INVESTING_YEARS = 10;

/**
 * Ways to reach the goal: first that the plan holds as expected, then also in the
 * cautious case. When it already does, how much room there is.
 */
export function findWays(
  plan: Plan,
  trial: Trial = NO_TRIAL,
  decided: Decided = { cut: 0, earn: 0 },
): { goal: Goal; ways: Way[] } {
  const events = { ...NO_TRIAL, events: trial.events };
  const build = (levers: Partial<Trial>) => applyTrial(plan, { ...events, ...levers });
  const base = build({});
  const goal: Goal =
    shortAt(base, false) !== null ? 'expected' : shortAt(base, true) !== null ? 'cautious' : 'room';
  const cautious = goal !== 'expected';
  const result = (levers: Partial<Trial>) => shortAt(build(levers), cautious);
  const holds = (levers: Partial<Trial>) => result(levers) === null;
  const f = facts(plan);
  const limits = leverLimits(plan, NO_TRIAL);
  const way = (id: Way['id'], levers: Partial<Trial>): Way => ({
    id,
    levers,
    title: describeLevers(levers, plan),
    shortAt: result(levers),
  });
  const ways: Way[] = [];

  if (goal === 'room') {
    const steps = limits.spend / 10;
    let [low, high] = [0, steps + 1];
    while (high - low > 1) {
      const middle = Math.floor((low + high) / 2);
      if (holds({ spend: middle * 10 })) low = middle;
      else high = middle;
    }
    if (low > 0) ways.push(way('spend', { spend: low * 10 }));
    if (limits.retire) {
      let age = plan.retirementAge;
      while (age - 1 >= limits.retire.min && holds({ retireAt: age - 1 })) age--;
      if (age < plan.retirementAge)
        ways.push({
          ...way('retire', { retireAt: age }),
          note: `Counts a state pension about ${percent((plan.retirementAge - age) * PENSION_LOSS_PER_YEAR)} lower`,
        });
    }
    return { goal, ways };
  }

  const longEnough = plan.retirementAge - f.age >= INVESTING_YEARS;
  const budget = f.everyday + decided.cut;
  const maxCut = floorTo(budget * REALISTIC.cut - decided.cut, 10);
  const mix = findMix();
  if (mix) ways.push(way('mix', mix));
  if (limits.invest >= 10 && longEnough) {
    ways.push(
      way('invest', {
        invest: smallest(limits.invest, 10, (n) => holds({ invest: n })) ?? limits.invest,
      }),
    );
  }
  if (maxCut > 0) {
    ways.push(
      way('spend', { spend: -(smallest(maxCut, 10, (n) => holds({ spend: -n })) ?? maxCut) }),
    );
  }
  if (limits.retire && plan.retirementAge < REALISTIC.workUntil) {
    let age = plan.retirementAge + 1;
    while (age < REALISTIC.workUntil && !holds({ retireAt: age })) age++;
    ways.push(way('retire', { retireAt: age }));
  }
  const { max: maxEarn, step } = limits.earn;
  const earn = f.betweenJobs ? maxEarn : floorTo(REALISTIC.earn - decided.earn, step);
  if (earn > 0)
    ways.push(way('earn', { earn: smallest(earn, step, (n) => holds({ earn: n })) ?? earn }));
  // Last, and only with years of work ahead: a large sum can fall just when it is needed.
  if (limits.cash && f.working && longEnough) ways.push(way('cash', { investCash: true }));
  if (!ways.some((w) => w.shortAt === null)) ways.unshift(together());
  const start = result({});
  return { goal, ways: ways.filter((w) => w.shortAt === null || w.shortAt > (start ?? 0) + 11) };

  /** Several larger changes at once: the smallest share of the limits that is enough. */
  function together(): Way {
    const levers = (tenths: number): Partial<Trial> => {
      const cut = floorTo((maxCut * tenths) / 10, 10);
      const more = Math.ceil((earn * tenths) / 10 / step) * step;
      const years = Math.ceil(
        (Math.max(0, REALISTIC.workUntil - plan.retirementAge) * tenths) / 10,
      );
      const free = f.retired || !longEnough ? 0 : floorTo((f.room + cut + more) * 0.6, 50);
      return {
        ...(free ? { invest: free } : {}),
        ...(cut ? { spend: -cut } : {}),
        ...(more ? { earn: more } : {}),
        ...(!f.retired && years > 0 ? { retireAt: plan.retirementAge + years } : {}),
      };
    };
    let tenths = 1;
    while (tenths < 10 && !holds(levers(tenths))) tenths++;
    return way('together', levers(tenths));
  }

  /** A little of each: part of what is left goes to investing, then the smallest cut. */
  function findMix(): Partial<Trial> | null {
    if (!f.working) return null;
    const gentle = Math.min(maxCut, floorTo(f.everyday * REALISTIC.mixedCut, 10));
    const most = Math.min(4, Math.max(0, REALISTIC.workUntil - plan.retirementAge));
    for (let later = 0; later <= most; later++) {
      const levers = (cut: number): Partial<Trial> => {
        const invest = longEnough ? floorTo((f.room + cut) * 0.6, 50) : 0;
        return {
          ...(invest ? { invest } : {}),
          ...(cut ? { spend: -cut } : {}),
          ...(later ? { retireAt: plan.retirementAge + later } : {}),
        };
      };
      const cut = holds(levers(0)) ? 0 : smallest(gentle, 10, (n) => holds(levers(n)));
      if (cut === null) continue;
      // One change alone is not a mix; it is listed on its own below.
      return Object.keys(levers(cut)).length > 1 ? levers(cut) : null;
    }
    return null;
  }
}
