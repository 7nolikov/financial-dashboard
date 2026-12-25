import {
  cautiousPlan,
  monthsBetween,
  projectPlan,
  summarize,
  type Debt,
  type Plan,
} from '../engine';

/** What a plan says about today, and the ways to turn one plan into another. */

export const clamp = (n: number, min: number, max: number) =>
  Math.min(Math.max(min, max), Math.max(min, n));
export const cents = (n: number) => Math.round(n * 100) / 100;
export const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
export const floorTo = (n: number, step: number) => Math.max(0, Math.floor(n / step) * step);

export const ageOf = (plan: Plan) => Math.floor(monthsBetween(plan.birthDate, plan.asOf) / 12);

export type Flow = Plan['expenses'][number];
export const runsNow = (f: Flow, months: number) =>
  f.frequency !== 'once' && (f.fromAge ?? 0) * 12 <= months && (f.toAge ?? Infinity) * 12 > months;
export const perMonth = (f: Flow) => (f.frequency === 'yearly' ? f.amount / 12 : f.amount);

/** Everyday spending without an end: the only kind a lasting change can apply to. */
export const isEveryday = (f: Flow, months: number) =>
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
export function changePay(plan: Plan, age: number, share: number, until?: number): Plan {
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

export const PREFIX = 'whatif-';

/** A state pension is built up over a career; this is one year of a 40-year one. */
export const PENSION_LOSS_PER_YEAR = 0.025;

/** Also entries someone named themselves, such as “Partner's salary”. */
export const isPartner = (f: { label: string }) => /^partner\b|for two$/i.test(f.label);

/** A state pension of my own that has not started: what I do at work still changes it. */
export const isPensionAhead = (i: Plan['incomes'][number], ageMonths: number) =>
  i.kind === 'pension' && !isPartner(i) && (i.fromAge ?? 0) * 12 > ageMonths;

/** The plan as it was before `stopWorkingAt(before, age)`, with what was added since. */
export function undoStopWorkingAt(plan: Plan, age: number, before: Plan): Plan {
  const lost = Math.max(0, before.retirementAge - age) * PENSION_LOSS_PER_YEAR;
  const now = monthsBetween(plan.birthDate, plan.asOf);
  return {
    ...plan,
    retirementAge: before.retirementAge,
    incomes: plan.incomes.map((i) =>
      lost > 0 && lost < 1 && isPensionAhead(i, now)
        ? { ...i, amount: cents(i.amount / (1 - lost)) }
        : i,
    ),
  };
}

/** Stopping early means fewer years of contributions for a pension that has not started. */
export function stopWorkingAt(plan: Plan, age: number): Plan {
  const lost = Math.max(0, plan.retirementAge - age) * PENSION_LOSS_PER_YEAR;
  const now = monthsBetween(plan.birthDate, plan.asOf);
  return {
    ...plan,
    retirementAge: age,
    incomes: plan.incomes.map((i) =>
      lost > 0 && isPensionAhead(i, now) ? { ...i, amount: cents(i.amount * (1 - lost)) } : i,
    ),
  };
}

export const shortAt = (plan: Plan, cautious: boolean): number | null => {
  const month = projectPlan(cautious ? cautiousPlan(plan) : plan).find((p) => p.cash < -0.005);
  return month ? month.ageMonths - 1 : null;
};
