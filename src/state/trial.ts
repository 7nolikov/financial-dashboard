import type { Debt, Plan } from '../engine';
import { money, percent } from '../ui/format';
import {
  PENSION_LOSS_PER_YEAR,
  PREFIX,
  cents,
  changeSpending,
  clamp,
  facts,
  floorTo,
  shortAt,
  stopWorkingAt,
  undoStopWorkingAt,
} from './changes';
import { applyLife, currentPath, layLife, splitDue, type Choice, type Life } from './life';
import { DEFAULTS, LIMITS, newId } from './validate';

export { PENSION_LOSS_PER_YEAR, changeSpending, facts, shortAt, workSpan } from './changes';

/**
 * "What if": changes tried on a plan without touching it (ADR-0005). A trial turns
 * one plan into another, so the engine that answers "will it last?" stays the only one.
 */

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
};

export const NO_TRIAL: Trial = {
  spend: 0,
  earn: 0,
  invest: 0,
  investCash: false,
  payDebt: 0,
  clearDebt: false,
};

export const isEmpty = (t: Trial) =>
  !t.spend &&
  !t.earn &&
  !t.invest &&
  !t.investCash &&
  !t.payDebt &&
  !t.clearDebt &&
  t.retireAt === undefined;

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

/** Small changes first, then the big decisions, which can depend on them. */
export const applyTrial = (plan: Plan, trial: Trial, path: Choice[] = []): Plan =>
  applyLife(applyLevers(plan, trial), path);

/** The tried plan as one that can be saved: its new entries get ids of their own. */
export function settle(plan: Plan): { plan: Plan; ids: Map<string, string> } {
  const ids = new Map<string, string>();
  const fresh = <T extends { id: string }>(items: T[]): T[] =>
    items.map((i) => {
      if (!i.id.startsWith(PREFIX)) return i;
      // What a later decision ends, it has to recognise after a check-in too.
      const id = newId() + (/-(housing|upkeep)$/.exec(i.id)?.[0] ?? '');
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
  /** Big decisions that stay as they are while ways are tried. */
  path: Choice[] = [],
  decided: Decided = { cut: 0, earn: 0 },
): { goal: Goal; ways: Way[] } {
  const build = (levers: Partial<Trial>) => applyTrial(plan, { ...NO_TRIAL, ...levers }, path);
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

/**
 * At a check-in, decisions whose age has come move into the plan as ordinary entries. The
 * path that is shown is the one that was lived; both keep what is still ahead.
 */
export function absorbDue(plan: Plan, life: Life, today: string): { plan: Plan; life: Life } {
  const { due } = splitDue(plan, currentPath(life), today);
  const paths = life.paths.map((p) => splitDue(plan, p, today).rest);
  if (paths.every((p, i) => p.length === life.paths[i]!.length)) return { plan, life };
  const retire = currentPath(life).find((c) => c.kind === 'retire' && !due.includes(c));
  if (!retire || due.length === 0)
    return { plan: settle(applyLife(plan, due)).plan, life: { ...life, paths } };
  // What is due was worked out with the end of work that was decided, so it is laid on that.
  // The decision itself is still ahead: it is taken out again and stays in its path.
  const { plan: lived, steps } = layLife(plan, [retire, ...due]);
  const stopAt = steps.find((s) => s.choice === retire)!;
  const back = stopAt.blocked ? lived : undoStopWorkingAt(lived, stopAt.values['age']!, plan);
  return { plan: settle(back).plan, life: { ...life, paths } };
}
