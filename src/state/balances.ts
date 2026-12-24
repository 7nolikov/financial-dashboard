import { eventMonth, monthsBetween, type Plan } from '../engine';

/**
 * Moving a plan to a new month: today's balances replace the old ones, and
 * whatever was planned for the time in between either happened or still will.
 */

export type DueEvent = {
  /** Stable within one plan, usable as a form field name. */
  key: string;
  kind: 'income' | 'expense' | 'debt' | 'buy' | 'sell';
  id: string;
  label: string;
  amount: number;
  /** False when it is planned for this very month and may still be to come. */
  overdue: boolean;
};

/** One-time events the old plan had placed before this month, or in it. */
export function dueEvents(plan: Plan, today: string): DueEvent[] {
  const before = monthsBetween(plan.birthDate, plan.asOf);
  const now = monthsBetween(plan.birthDate, today);
  const monthOf = (age: number) => eventMonth(age, before) ?? before - 1;
  const due = (age: number | undefined): age is number => age !== undefined && monthOf(age) <= now;
  const events: DueEvent[] = [];
  const add = (kind: DueEvent['kind'], id: string, label: string, amount: number, age: number) =>
    events.push({
      key: `done-${kind}-${id}`,
      kind,
      id,
      label,
      amount,
      overdue: monthOf(age) < now,
    });

  for (const i of plan.incomes)
    if (i.frequency === 'once' && due(i.fromAge)) add('income', i.id, i.label, i.amount, i.fromAge);
  for (const e of plan.expenses)
    if (e.frequency === 'once' && due(e.fromAge))
      add('expense', e.id, e.label, e.amount, e.fromAge);
  for (const d of plan.debts)
    if (due(d.startAge)) add('debt', d.id, d.label, d.balance, d.startAge);
  if (plan.home && due(plan.home.buyAge))
    add('buy', 'home', 'Buying a home', plan.home.value, plan.home.buyAge);
  if (plan.home && due(plan.home.sellAge))
    add('sell', 'home', 'Selling your home', plan.home.value, plan.home.sellAge);
  return events;
}

export const amountKey = (kind: 'income' | 'expense', id: string) => `amount-${kind}-${id}`;

export type NewBalances = {
  cash: number;
  /** By id of the investment or debt. Missing means unchanged. */
  byId: Record<string, number>;
  home?: number;
  /** Today's pay, pensions and spending, by `amountKey`. Missing means unchanged. */
  amounts?: Record<string, number>;
  /** Keys of due events that have happened. The others are moved to now. */
  done: Set<string>;
};

export function moveToMonth(plan: Plan, today: string, balances: NewBalances): Plan {
  const ageNow = Math.floor(monthsBetween(plan.birthDate, today) / 12);
  const due = new Map(dueEvents(plan, today).map((e) => [`${e.kind}-${e.id}`, e.key]));
  /** 'done', 'late' (was due, has not happened) or 'ahead'. */
  const status = (kind: DueEvent['kind'], id: string) => {
    const key = due.get(`${kind}-${id}`);
    return key === undefined ? 'ahead' : balances.done.has(key) ? 'done' : 'late';
  };
  const flows = <T extends Plan['expenses'][number]>(kind: 'income' | 'expense', items: T[]) =>
    items
      .filter((f) => status(kind, f.id) !== 'done')
      .map((f) => (status(kind, f.id) === 'late' ? { ...f, fromAge: ageNow } : f))
      .map((f) => ({ ...f, amount: balances.amounts?.[amountKey(kind, f.id)] ?? f.amount }));

  const next: Plan = {
    ...plan,
    asOf: today,
    cash: balances.cash,
    incomes: flows('income', plan.incomes),
    expenses: flows('expense', plan.expenses),
    investments: plan.investments.map((i) => ({ ...i, balance: balances.byId[i.id] ?? i.balance })),
    debts: plan.debts
      .map((d) => {
        const s = status('debt', d.id);
        if (s === 'late') return { ...d, startAge: ageNow };
        if (s === 'ahead' && d.startAge !== undefined) return d;
        const taken = { ...d, balance: balances.byId[d.id] ?? d.balance };
        delete taken.startAge;
        return taken;
      })
      .filter((d) => d.balance > 0),
  };
  if (plan.home) {
    const home = { ...plan.home };
    const bought = status('buy', 'home');
    const sold = status('sell', 'home');
    if (bought === 'done') delete home.buyAge;
    if (bought === 'late') home.buyAge = ageNow;
    if (sold === 'late') home.sellAge = ageNow;
    if (home.buyAge === undefined && balances.home !== undefined) home.value = balances.home;
    if (!next.debts.some((d) => d.id === home.debtId)) delete home.debtId;
    if (sold === 'done' || home.value <= 0) delete next.home;
    else next.home = home;
  }
  return next;
}

/** What is probably still owed on a loan taken as planned, to prefill the form. */
export function estimateOwed(plan: Plan, debtId: string, today: string): number {
  const debt = plan.debts.find((d) => d.id === debtId);
  if (!debt) return 0;
  const from = Math.max((debt.startAge ?? 0) * 12, monthsBetween(plan.birthDate, plan.asOf));
  let owed = debt.balance;
  for (let m = from; m < monthsBetween(plan.birthDate, today) && owed > 0; m++) {
    owed = Math.max(0, owed * (1 + debt.rate / 12) - debt.payment);
  }
  return Math.round(owed);
}
