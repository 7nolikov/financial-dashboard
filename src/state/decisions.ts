import type { Plan } from '../engine';
import { money } from '../ui/format';
import {
  PENSION_LOSS_PER_YEAR,
  applyTrial,
  changeSpending,
  facts,
  leverLimits,
  settle,
  type Trial,
} from './trial';
import type { Decision } from './validate';

/**
 * What someone has decided to do (ADR-0007). A decision that changes numbers is already
 * counted in the plan; this list says so, asks later whether it happened, and stops the
 * app from giving the same advice twice.
 */

const cents = (n: number) => Math.round(n * 100) / 100;

export function describeDecision(d: Decision): string {
  switch (d.kind) {
    case 'buffer':
      return `Build a buffer of ${money(d.amount)}`;
    case 'spend':
      return `Spend ${money(d.amount)} less a month`;
    case 'earn':
      return `Bring in ${money(d.amount)} more a month`;
    case 'job':
      return `Find a job that pays ${money(d.amount)} a month`;
    case 'invest':
      return `Invest ${money(d.amount)} a month`;
    case 'cash':
      return `Invest ${money(d.amount)} of cash`;
    case 'retire':
      return `Stop working at ${d.amount}`;
    case 'debt':
      return `Pay ${money(d.amount)} more a month on “${d.label ?? 'debt'}”`;
    case 'clear':
      return `Repay ${money(d.amount)} of “${d.label ?? 'debt'}”`;
    case 'pension':
      return 'Find out my state pension';
    case 'ask':
      return `Ask for a lower rate on “${d.label ?? 'debt'}”`;
  }
}

/** A repeated decision of the same kind replaces the first and adds to it. */
export function addDecision(list: Decision[], d: Decision): Decision[] {
  const same = list.find((x) => x.kind === d.kind && x.ref === d.ref);
  if (!same || !['spend', 'debt', 'retire', 'buffer', 'ask', 'pension'].includes(d.kind))
    return [...list, d];
  const adds = d.kind === 'spend' || d.kind === 'debt';
  const merged: Decision = {
    ...d,
    amount: adds ? same.amount + d.amount : d.amount,
    ...(same.before === undefined ? {} : { before: same.before }),
  };
  return list.map((x) => (x === same ? merged : x));
}

/** Puts a trial into the plan, and names each thing that now has to be done. */
export function decide(
  plan: Plan,
  trial: Trial,
  today: string,
): { plan: Plan; decisions: Decision[] } {
  const f = facts(plan);
  const limits = leverLimits(plan, trial);
  const { plan: next, ids } = settle(applyTrial(plan, trial));
  const decisions: Decision[] = [];
  const add = (kind: Decision['kind'], amount: number, more: Partial<Decision> = {}) =>
    decisions.push({ kind, amount, since: today, done: false, ...more });
  const ref = (id: string) => {
    const known = ids.get(`whatif-${id}`);
    return known ? { ref: known } : {};
  };

  if (trial.spend < 0) add('spend', Math.min(-trial.spend, limits.spend));
  if (trial.earn > 0) add(f.betweenJobs ? 'job' : 'earn', trial.earn, ref('earn'));
  if (f.costliest) {
    const debt = { ref: f.costliest.id, label: f.costliest.label };
    if (trial.clearDebt && limits.clearDebt > 0) add('clear', limits.clearDebt, debt);
    const extra = Math.min(trial.payDebt, limits.payDebt);
    if (extra > 0) add('debt', extra, debt);
  }
  const invest = Math.min(trial.invest, limits.invest);
  if (invest > 0) add('invest', invest, ref('invest'));
  if (trial.investCash && limits.cash > 0) add('cash', limits.cash);
  if (trial.retireAt !== undefined && next.retirementAge !== plan.retirementAge) {
    add('retire', next.retirementAge, { before: plan.retirementAge });
  }
  return { plan: next, decisions };
}

/** Takes a decision out of the plan again, as far as it has not happened. */
export function withdraw(plan: Plan, d: Decision): Plan {
  switch (d.kind) {
    case 'spend':
      return changeSpending(plan, d.amount);
    case 'earn':
    case 'job':
      return { ...plan, incomes: plan.incomes.filter((i) => i.id !== d.ref) };
    case 'invest':
      return {
        ...plan,
        investments: plan.investments
          .map((i) => (i.id === d.ref ? { ...i, contribution: 0 } : i))
          .filter((i) => i.id !== d.ref || i.balance > 0),
      };
    case 'debt':
      return {
        ...plan,
        debts: plan.debts.map((x) =>
          x.id === d.ref ? { ...x, payment: Math.max(0, cents(x.payment - d.amount)) } : x,
        ),
      };
    case 'retire': {
      const before = d.before ?? plan.retirementAge;
      const lost = Math.max(0, before - d.amount) * PENSION_LOSS_PER_YEAR;
      return {
        ...plan,
        retirementAge: before,
        incomes: plan.incomes.map((i) =>
          i.kind === 'pension' && lost > 0 && lost < 1
            ? { ...i, amount: cents(i.amount / (1 - lost)) }
            : i,
        ),
      };
    }
    default:
      return plan;
  }
}

/** Whether taking it back changes the plan. Money already moved cannot be un-moved here. */
export const isCounted = (d: Decision) => !['buffer', 'ask', 'pension'].includes(d.kind);
export const canWithdraw = (d: Decision) => !['clear', 'cash'].includes(d.kind);

/** Decisions the plan counts on although they have not happened. */
export const pending = (decisions: Decision[]) => decisions.filter((d) => !d.done && isCounted(d));

/** The plan as things are today, without what is only intended. */
export const asThingsAre = (plan: Plan, decisions: Decision[]) =>
  pending(decisions).filter(canWithdraw).reduceRight(withdraw, plan);

/** How far suggestions have already gone, so that they do not add up without end. */
export function alreadyDecided(decisions: Decision[]) {
  const total = (kind: Decision['kind']) =>
    decisions.filter((d) => d.kind === kind).reduce((sum, d) => sum + d.amount, 0);
  return { cut: total('spend'), earn: total('earn') };
}
