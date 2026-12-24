import {
  isCalendarDate,
  monthsBetween,
  type Debt,
  type Expense,
  type Frequency,
  type Home,
  type Income,
  type IncomeKind,
  type Investment,
  type Plan,
} from '../engine';

/**
 * The single gate for plan data from outside the app: storage, links and files.
 * Anyone can edit those, so numbers are clamped, malformed entries are dropped
 * and a plan without usable dates is refused.
 */

export const LIMITS = {
  amount: 1e9,
  age: { min: 0, max: 120 },
  retirement: { min: 40, max: 80 },
  planning: { min: 85, max: 100 },
  inflation: { min: 0, max: 0.15 },
  returns: { min: -0.1, max: 0.2 },
  debtRate: { min: 0, max: 0.6 },
  buffer: { min: 1, max: 24 },
  entries: 200,
  label: 80,
} as const;

export const DEFAULTS = {
  retirementAge: 67,
  pensionAge: 67,
  planningAge: 95,
  inflation: 0.02,
  cashRate: 0,
  investmentRate: 0.04,
  bufferTarget: 3,
} as const;

type Raw = Record<string, unknown>;

export const isRecord = (v: unknown): v is Raw =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

export function num(v: unknown, min: number, max: number): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : undefined;
}

export const amount = (v: unknown) => num(v, 0, LIMITS.amount) ?? 0;

export function age(v: unknown): number | undefined {
  const n = num(v, LIMITS.age.min, LIMITS.age.max);
  return n === undefined ? undefined : Math.round(n);
}

export const text = (v: unknown, fallback: string) =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, LIMITS.label) : fallback;

export const newId = () => crypto.randomUUID();

/** Drops keys whose value is undefined, so optional fields stay truly absent. */
export function compact<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}

function list<T extends { id: string }>(v: unknown, read: (raw: Raw) => T | null): T[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  const out: T[] = [];
  for (const raw of v.slice(0, LIMITS.entries)) {
    const item = isRecord(raw) ? read(raw) : null;
    if (!item) continue;
    if (seen.has(item.id)) item.id = newId();
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

const FREQUENCIES: Frequency[] = ['monthly', 'yearly', 'once'];
const KINDS: IncomeKind[] = ['employment', 'pension', 'other'];

function readFlow(raw: Raw, fallback: string): Expense | null {
  const frequency = FREQUENCIES.find((f) => f === raw['frequency']) ?? 'monthly';
  const fromAge = age(raw['fromAge']);
  if (frequency === 'once' && fromAge === undefined) return null;
  return compact({
    id: text(raw['id'], newId()),
    label: text(raw['label'], fallback),
    amount: amount(raw['amount']),
    frequency,
    fromAge,
    toAge: frequency === 'once' ? undefined : age(raw['toAge']),
    fixed: raw['fixed'] === true ? true : undefined,
  });
}

function readIncome(raw: Raw): Income | null {
  const flow = readFlow(raw, 'Income');
  return flow && { ...flow, kind: KINDS.find((k) => k === raw['kind']) ?? 'other' };
}

function readInvestment(raw: Raw): Investment {
  return compact({
    id: text(raw['id'], newId()),
    label: text(raw['label'], 'Investment'),
    balance: amount(raw['balance']),
    contribution: amount(raw['contribution']),
    contributeFromAge: age(raw['contributeFromAge']),
    contributeToAge: age(raw['contributeToAge']),
    rate: num(raw['rate'], LIMITS.returns.min, LIMITS.returns.max) ?? 0,
    availableFromAge: age(raw['availableFromAge']),
  });
}

function readDebt(raw: Raw): Debt {
  return compact({
    id: text(raw['id'], newId()),
    label: text(raw['label'], 'Debt'),
    balance: amount(raw['balance']),
    rate: num(raw['rate'], LIMITS.debtRate.min, LIMITS.debtRate.max) ?? 0,
    payment: amount(raw['payment']),
    startAge: age(raw['startAge']),
  });
}

function readHome(raw: unknown, debts: Debt[]): Home | undefined {
  if (!isRecord(raw)) return undefined;
  const value = amount(raw['value']);
  if (value === 0) return undefined;
  return compact({
    value,
    growth: num(raw['growth'], LIMITS.returns.min, LIMITS.returns.max),
    buyAge: age(raw['buyAge']),
    sellAge: age(raw['sellAge']),
    debtId: debts.find((d) => d.id === raw['debtId'])?.id,
  });
}

/** Returns a safe plan, or null when the dates make a projection impossible. */
export function readPlan(raw: unknown): Plan | null {
  if (!isRecord(raw)) return null;
  const birthDate = raw['birthDate'];
  const asOf = raw['asOf'];
  if (typeof birthDate !== 'string' || !isCalendarDate(birthDate)) return null;
  if (typeof asOf !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(asOf)) return null;
  const ageMonths = monthsBetween(birthDate, asOf);
  if (ageMonths < 0 || ageMonths > LIMITS.age.max * 12) return null;

  const debts = list(raw['debts'], readDebt);
  return compact({
    asOf,
    birthDate,
    retirementAge: Math.round(
      num(raw['retirementAge'], LIMITS.retirement.min, LIMITS.retirement.max) ??
        DEFAULTS.retirementAge,
    ),
    planningAge: Math.round(
      num(raw['planningAge'], LIMITS.planning.min, LIMITS.planning.max) ?? DEFAULTS.planningAge,
    ),
    inflation:
      num(raw['inflation'], LIMITS.inflation.min, LIMITS.inflation.max) ?? DEFAULTS.inflation,
    cash: amount(raw['cash']),
    cashRate: num(raw['cashRate'], 0, LIMITS.returns.max) ?? DEFAULTS.cashRate,
    bufferTarget:
      num(raw['bufferTarget'], LIMITS.buffer.min, LIMITS.buffer.max) ?? DEFAULTS.bufferTarget,
    incomes: list(raw['incomes'], readIncome),
    expenses: list(raw['expenses'], (r) => readFlow(r, 'Expense')),
    investments: list(raw['investments'], readInvestment),
    debts,
    home: readHome(raw['home'], debts),
  });
}

/** How the plan stood before an update, to show progress since then. */
export type CheckIn = {
  asOf: string;
  /** Age in months when money first fell short; null when it never did. */
  shortAt: number | null;
  netWorth: number;
};

export function readCheckIns(raw: unknown): CheckIn[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(-MAX_CHECK_INS).flatMap((c): CheckIn[] => {
    if (!isRecord(c) || typeof c['asOf'] !== 'string') return [];
    const netWorth = num(c['netWorth'], -1e12, 1e12);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(c['asOf']) || netWorth === undefined) return [];
    return [{ asOf: c['asOf'], shortAt: num(c['shortAt'], 0, 1440) ?? null, netWorth }];
  });
}
export const MAX_CHECK_INS = 60;

const DECISIONS = [
  'buffer',
  'spend',
  'earn',
  'job',
  'invest',
  'cash',
  'retire',
  'debt',
  'clear',
  'ask',
  'pension',
] as const;

export type Decision = {
  kind: (typeof DECISIONS)[number];
  /** Euros, or an age for `retire`. */
  amount: number;
  /** `YYYY-MM` it was decided. */
  since: string;
  done: boolean;
  /** The entry of the plan it is about. */
  ref?: string;
  label?: string;
  /** The age to stop working before it was changed. */
  before?: number;
};

export function readDecisions(raw: unknown): Decision[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(-50).flatMap((d): Decision[] => {
    if (!isRecord(d)) return [];
    const kind = DECISIONS.find((k) => k === d['kind']);
    const size = num(d['amount'], 0, LIMITS.amount);
    if (!kind || size === undefined) return [];
    if (typeof d['since'] !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(d['since'])) return [];
    return [
      compact({
        kind,
        amount: size,
        since: d['since'],
        done: d['done'] === true,
        ref: typeof d['ref'] === 'string' ? d['ref'].slice(0, LIMITS.label) : undefined,
        label: typeof d['label'] === 'string' ? d['label'].slice(0, LIMITS.label) : undefined,
        before: num(d['before'], LIMITS.retirement.min, LIMITS.retirement.max),
      }),
    ];
  });
}
