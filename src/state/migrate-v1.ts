import {
  isCalendarDate,
  monthsBetween,
  type Debt,
  type Expense,
  type Income,
  type Plan,
} from '../engine';
import { DEFAULTS, amount, compact, isRecord, newId, num, readPlan, text } from './validate';

type Raw = Record<string, unknown>;

/**
 * Converts a version 1 plan (simulated from birth) to version 2 (starts today).
 * Version 1 never asked for current balances, so cash and investments become 0
 * and the caller must ask for them before showing results. Debt balances are
 * worked out from the schedule the user did enter, as a value to confirm.
 */
export function migrateV1(raw: unknown, asOf: string): Plan | null {
  if (!isRecord(raw)) return null;
  const dob = typeof raw['dobISO'] === 'string' ? raw['dobISO'].slice(0, 10) : '';
  if (!isCalendarDate(dob)) return null;
  const now = monthsBetween(dob, asOf);
  if (now < 0) return null;

  const retirement = isRecord(raw['retirement']) ? raw['retirement'] : {};
  const inflation = isRecord(raw['inflation']) ? raw['inflation'] : {};
  const incomes: Income[] = [];
  const expenses: Expense[] = [];

  for (const item of records(raw['incomes'])) {
    const flow = convertFlow(item, 'Income', now);
    if (!flow) continue;
    const category = item['category'];
    // The old form saved no category but promised that pay stops at retirement.
    const kind =
      category === 'government' || (category === undefined && (flow.fromAge ?? 0) >= 60)
        ? 'pension'
        : category === undefined || category === 'employment'
          ? 'employment'
          : 'other';
    incomes.push({ ...flow, kind });
  }
  for (const item of records(raw['expenses'])) {
    const flow = convertFlow(item, 'Expense', now);
    if (flow) expenses.push(flow);
  }

  const investments = records(raw['investments']).flatMap((item) => {
    const when = readWindow(item['recurrence']);
    if (!when) return [];
    const label = text(item['label'], 'Investment');
    if (when.once) {
      // A future windfall is money arriving, which version 2 records as income.
      if (when.start >= now && amount(item['principal']) > 0) {
        incomes.push({
          id: newId(),
          label,
          amount: amount(item['principal']),
          frequency: 'once',
          fromAge: toAge(when.start),
          kind: 'other',
        });
      }
      return [];
    }
    const model = isRecord(item['model']) ? item['model'] : {};
    const ended = when.end !== undefined && when.end <= now;
    return [
      compact({
        id: newId(),
        label,
        balance: 0,
        contribution: ended ? 0 : amount(item['recurringAmount']) / when.every,
        contributeFromAge: when.start > now ? toAge(when.start) : undefined,
        contributeToAge: ended || when.end === undefined ? undefined : toAge(when.end),
        rate: num(model['fixedRate'], -0.1, 0.2) ?? DEFAULTS.investmentRate,
      }),
    ];
  });

  const debts = records(raw['loans']).flatMap((item): Debt[] => {
    const when = readWindow(item['recurrence']);
    const principal = amount(item['principal']);
    const payment = amount(item['monthlyPayment']);
    if (!when || when.once || principal === 0) return [];
    const rate = num(item['interestRate'], 0, 0.6) ?? 0;
    const base = { id: newId(), label: text(item['label'], 'Debt'), rate, payment };
    if (when.start > now) return [{ ...base, balance: principal, startAge: toAge(when.start) }];
    let owed = principal;
    for (let m = when.start; m < now && owed > 0; m++) {
      owed = Math.max(0, owed * (1 + rate / 12) - payment);
    }
    return owed > 1 ? [{ ...base, balance: Math.round(owed) }] : [];
  });

  return readPlan({
    asOf,
    birthDate: dob,
    retirementAge: retirement['age'],
    inflation: inflation['singleRate'],
    cash: 0,
    incomes,
    expenses,
    investments,
    debts,
  });
}

const records = (v: unknown): Raw[] => (Array.isArray(v) ? v.slice(0, 200).filter(isRecord) : []);

/** Version 1 ends were inclusive and off by up to a month; ages were whole years. */
const toAge = (month: number) => Math.round(month / 12);

type Window = { once: boolean; start: number; end?: number; every: number };

function readWindow(v: unknown): Window | null {
  if (!isRecord(v)) return null;
  const month = (p: unknown) => (isRecord(p) ? num(p['monthIndex'], 0, 1200) : undefined);
  if (v['kind'] === 'one_time') {
    const at = month(v['at']);
    return at === undefined ? null : { once: true, start: at, every: 1 };
  }
  const start = month(v['start']);
  if (v['kind'] !== 'recurring' || start === undefined) return null;
  return { once: false, start, end: month(v['end']), every: num(v['everyMonths'], 1, 1200) ?? 1 };
}

function convertFlow(item: Raw, fallback: string, now: number): Expense | null {
  const when = readWindow(item['recurrence']);
  if (!when) return null;
  const over = when.once ? when.start < now : when.end !== undefined && when.end <= now;
  if (over) return null;
  const base = { id: newId(), label: text(item['label'], fallback) };
  const value = amount(item['amount']);
  if (when.once) return { ...base, amount: value, frequency: 'once', fromAge: toAge(when.start) };
  const yearly = when.every === 12;
  return compact({
    ...base,
    amount: yearly ? value : value / when.every,
    frequency: yearly ? ('yearly' as const) : ('monthly' as const),
    fromAge: when.start > now ? toAge(when.start) : undefined,
    toAge: when.end === undefined ? undefined : toAge(when.end),
  });
}
