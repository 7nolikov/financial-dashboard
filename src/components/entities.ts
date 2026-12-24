import type { Debt, Expense, Home, Income, Investment, Plan } from '../engine';
import type { ListName } from '../state/store';
import { DEFAULTS, LIMITS, compact, newId } from '../state/validate';
import { money, percent } from '../ui/format';
import type { Draft, Errors, Field, Values } from '../ui/draft';

/** What each kind of entry asks for, how it reads in a list and how it is saved. */

const notOnce = (d: Draft) => d['frequency'] !== 'once';

const flowFields: Field[] = [
  { name: 'label', label: 'Name', type: 'text' },
  { name: 'amount', label: 'Amount', type: 'money' },
  {
    name: 'frequency',
    label: 'How often',
    type: 'select',
    options: [
      { value: 'monthly', label: 'Every month' },
      { value: 'yearly', label: 'Once a year' },
      { value: 'once', label: 'One time only' },
    ],
  },
  {
    name: 'fromAge',
    label: 'Starts at age',
    type: 'age',
    optional: true,
    hint: 'Leave empty if it has already started.',
    when: notOnce,
    more: (d) => d['kind'] !== 'pension',
  },
  { name: 'onceAge', label: 'Happens at age', type: 'age', when: (d) => !notOnce(d) },
  {
    name: 'toAge',
    label: 'Stops at age',
    type: 'age',
    optional: true,
    hint: 'Leave empty if it has no end.',
    when: notOnce,
    more: true,
  },
  { name: 'fixed', label: 'The amount never rises with prices', type: 'check', more: true },
];

const FIELDS: Record<ListName, Field[]> = {
  incomes: [
    flowFields[0]!,
    {
      name: 'kind',
      label: 'Type',
      type: 'select',
      options: [
        { value: 'employment', label: 'Work (stops when you retire)' },
        { value: 'pension', label: 'State pension' },
        { value: 'other', label: 'Other (benefits, rent, work after retiring…)' },
      ],
    },
    { ...flowFields[1]!, hint: 'After tax.' },
    ...flowFields.slice(2),
  ],
  expenses: flowFields,
  investments: [
    { name: 'label', label: 'Name', type: 'text' },
    { name: 'balance', label: 'Value today', type: 'money' },
    { name: 'contribution', label: 'You add each month', type: 'money' },
    {
      name: 'rate',
      label: 'Expected yearly return',
      type: 'percent',
      min: LIMITS.returns.min * 100,
      max: LIMITS.returns.max * 100,
      hint: 'After fees and tax. This is an assumption, not a forecast.',
    },
    {
      name: 'availableFromAge',
      label: 'Locked until age',
      type: 'age',
      optional: true,
      hint: 'For workplace pensions. Leave empty if you can use the money any time.',
    },
    {
      name: 'contributeFromAge',
      label: 'Start adding at age',
      type: 'age',
      optional: true,
      more: true,
    },
    {
      name: 'contributeToAge',
      label: 'Stop adding at age',
      type: 'age',
      optional: true,
      hint: 'Leave empty to stop when you retire.',
      more: true,
    },
  ],
  debts: [
    { name: 'label', label: 'Name', type: 'text' },
    { name: 'balance', label: 'Amount still owed', type: 'money' },
    {
      name: 'rate',
      label: 'Yearly interest rate',
      type: 'percent',
      max: LIMITS.debtRate.max * 100,
    },
    {
      name: 'payment',
      label: 'Monthly payment',
      type: 'money',
      hint: 'We work out when it is paid off.',
    },
    {
      name: 'startAge',
      label: 'Borrowed at age',
      type: 'age',
      optional: true,
      hint: 'Only for a loan you plan to take later. The money is added to your cash at that age.',
      more: true,
    },
  ],
};

/** Asked once, for a new debt: its payment may already be counted as spending. */
export const IN_SPENDING: Field = {
  name: 'inSpending',
  label: 'This payment is already in my spending',
  type: 'check',
  hint: 'We take it out there, so it is not counted twice.',
  when: (d) => !d['startAge'],
};

export const ENTITY: Record<
  ListName,
  { title: string; add: string; edit: string; empty: string; fields: Field[] }
> = {
  incomes: {
    title: 'Income',
    add: 'Add income',
    edit: 'Edit income',
    empty: 'Pay, pension, benefits. Enter what reaches your account.',
    fields: FIELDS.incomes,
  },
  expenses: {
    title: 'Spending',
    add: 'Add spending',
    edit: 'Edit spending',
    empty: 'Rent, food, bills. Loan payments go under Debts.',
    fields: FIELDS.expenses,
  },
  investments: {
    title: 'Savings and investments',
    add: 'Add savings or investment',
    edit: 'Edit savings or investment',
    empty: 'Funds, savings plans and workplace pensions.',
    fields: FIELDS.investments,
  },
  debts: {
    title: 'Debts',
    add: 'Add debt',
    edit: 'Edit debt',
    empty: 'Mortgage, car loan, student loan, credit card.',
    fields: FIELDS.debts,
  },
};

type Item = Income | Expense | Investment | Debt;

export const NEW_PENSION: Draft = {
  label: 'State pension',
  kind: 'pension',
  frequency: 'monthly',
  fromAge: String(DEFAULTS.pensionAge),
};

export function newItemDraft(list: ListName): Draft {
  if (list === 'incomes') return { frequency: 'monthly', kind: 'employment' };
  if (list === 'expenses') return { frequency: 'monthly' };
  if (list === 'investments') {
    return { balance: '0', contribution: '0', rate: String(DEFAULTS.investmentRate * 100) };
  }
  return {};
}

const show = (n: number) => String(Number(n.toFixed(2)));

/** Shows a saved entry as editable text. */
export function toDraft(fields: Field[], item: object): Draft {
  const source = item as Record<string, unknown>;
  const draft: Draft = {};
  for (const f of fields) {
    const v = source[f.name];
    if (typeof v === 'boolean') draft[f.name] = v;
    else if (typeof v === 'number') draft[f.name] = show(f.type === 'percent' ? v * 100 : v);
    else if (typeof v === 'string') draft[f.name] = v;
  }
  if (source['frequency'] === 'once') draft['onceAge'] = show(source['fromAge'] as number);
  return draft;
}

export function toItem(values: Values, id?: string): Item {
  const { onceAge, fixed, ...rest } = values;
  return compact({
    ...rest,
    id: id ?? newId(),
    ...(rest['frequency'] === 'once' ? { fromAge: onceAge } : {}),
    ...(fixed ? { fixed: true } : {}),
  }) as unknown as Item;
}

const n = (v: Values[string]) => (typeof v === 'number' ? v : undefined);

export function checkItem(
  list: ListName,
  values: Values,
  ageNow: number,
  everyday = Infinity,
  retirementAge = Infinity,
): Errors {
  const errors: Errors = {};
  const order = (from: string, to: string) => {
    const a = n(values[from]) ?? ageNow;
    const b = n(values[to]);
    if (b !== undefined && b <= a) errors[to] = `Enter an age after ${a}.`;
  };
  if (list === 'incomes' || list === 'expenses') {
    order('fromAge', 'toAge');
    const once = n(values['onceAge']);
    if (once !== undefined && once < ageNow) errors['onceAge'] = `Enter ${ageNow} or more.`;
    if (n(values['amount']) === 0) errors['amount'] = 'Enter more than 0.';
    // Pay stops at retirement, so work after it would be saved and never counted.
    if (values['kind'] === 'employment') {
      const from = once ?? n(values['fromAge']) ?? ageNow;
      if (from >= retirementAge || (n(values['toAge']) ?? 0) > retirementAge) {
        errors['kind'] =
          `Pay of this type stops when you retire at ${retirementAge}. For work after that, choose “Other”.`;
      }
    }
  }
  if (list === 'investments') order('contributeFromAge', 'contributeToAge');
  if (list === 'debts') {
    const payment = n(values['payment'])!;
    if (values['inSpending'] === true && payment > everyday) {
      errors['inSpending'] =
        `Your everyday spending is only ${money(everyday)} a month, so this payment cannot be part of it.`;
    }
    const balance = n(values['balance'])!;
    const interest = (balance * n(values['rate'])!) / 12;
    if (balance === 0) errors['balance'] = 'Enter more than 0.';
    else if (payment <= interest) {
      errors['payment'] =
        `Interest alone is ${money(interest)} a month, so this debt would never be paid off. Enter a higher payment.`;
    }
    const start = n(values['startAge']);
    if (start !== undefined && start < ageNow) {
      errors['startAge'] = `Enter ${ageNow} or more, or leave it empty.`;
    }
  }
  return errors;
}

export function describe(list: ListName, item: Item): string {
  if (list === 'debts') {
    const d = item as Debt;
    const when = d.startAge === undefined ? 'owed' : `borrowed at ${d.startAge}`;
    return `${money(d.balance)} ${when} at ${percent(d.rate)}, paying ${money(d.payment)} a month`;
  }
  if (list === 'investments') {
    const i = item as Investment;
    const locked = i.availableFromAge === undefined ? '' : `, locked until ${i.availableFromAge}`;
    const adding = i.contribution > 0 ? `, adding ${money(i.contribution)} a month` : '';
    return `${money(i.balance)} today${adding}${locked}`;
  }
  const f = item as Expense;
  if (f.frequency === 'once') return `${money(f.amount)} once, at ${f.fromAge}`;
  const every = f.frequency === 'monthly' ? 'a month' : 'a year';
  const from = f.fromAge === undefined ? '' : `, from ${f.fromAge}`;
  const to = f.toAge === undefined ? '' : `, until ${f.toAge}`;
  return `${money(f.amount)} ${every}${from}${to}`;
}

export function homeFields(debts: Debt[]): Field[] {
  return [
    {
      name: 'value',
      label: 'Value',
      type: 'money',
      hint: "Today's value, or today's price if you plan to buy.",
    },
    {
      name: 'debtId',
      label: 'Mortgage on this home',
      type: 'select',
      optional: true,
      options: [
        { value: '', label: 'None' },
        ...debts.map((d) => ({ value: d.id, label: d.label })),
      ],
      hint: 'Add the mortgage under Debts first. It is repaid if you sell.',
    },
    {
      name: 'buyAge',
      label: 'Buy at age',
      type: 'age',
      optional: true,
      hint: 'Leave empty if you already own it.',
    },
    { name: 'sellAge', label: 'Sell at age', type: 'age', optional: true, more: true },
    {
      name: 'growth',
      label: 'Yearly change in value',
      type: 'percent',
      optional: true,
      min: LIMITS.returns.min * 100,
      max: LIMITS.returns.max * 100,
      hint: 'Leave empty to rise with prices.',
      more: true,
    },
  ];
}

export const toHome = (values: Values): Home =>
  compact({ ...values, debtId: values['debtId'] || undefined }) as unknown as Home;

export function checkHome(values: Values, ageNow: number): Errors {
  const errors: Errors = {};
  if (values['value'] === 0) errors['value'] = 'Enter more than 0.';
  const buy = n(values['buyAge']);
  const sell = n(values['sellAge']);
  if (buy !== undefined && buy < ageNow) errors['buyAge'] = `Enter ${ageNow} or more.`;
  if (sell !== undefined && sell <= (buy ?? ageNow - 1)) {
    errors['sellAge'] = `Enter an age after ${buy ?? ageNow - 1}.`;
  }
  return errors;
}

const BASIC_FIELDS: Field[] = [
  { name: 'birthDate', label: 'Date of birth', type: 'date' },
  {
    name: 'retirementAge',
    label: 'Age you stop working',
    type: 'age',
    min: LIMITS.retirement.min,
    max: LIMITS.retirement.max,
    hint: 'If you stop earlier, your state pension is usually lower. Change that amount too, or try it as a big decision, which lowers it for you.',
  },
  {
    name: 'planningAge',
    label: 'Plan until age',
    type: 'age',
    min: LIMITS.planning.min,
    max: LIMITS.planning.max,
    hint: 'Longer than most people live, so the plan covers a long life.',
  },
];

const CASH_FIELDS: Field[] = [
  { name: 'cash', label: 'Cash and current accounts', type: 'money' },
  {
    name: 'bufferTarget',
    label: 'Months of spending to keep as a buffer',
    type: 'number',
    min: LIMITS.buffer.min,
    max: LIMITS.buffer.max,
  },
];

const ASSUMPTION_FIELDS: Field[] = [
  {
    name: 'inflation',
    label: 'Yearly rise in prices',
    type: 'percent',
    max: LIMITS.inflation.max * 100,
    hint: 'The European Central Bank aims for 2%.',
  },
  {
    name: 'cashRate',
    label: 'Yearly interest on cash',
    type: 'percent',
    max: LIMITS.returns.max * 100,
    hint: 'After tax. Many current accounts pay nothing.',
  },
];

/** Whether the plan still reaches past today with these dates. */
export function checkBasics(values: Values, plan: Plan): Errors {
  const birth = values['birthDate'] as string;
  if (birth.slice(0, 7) > plan.asOf) return { birthDate: 'Enter a date in the past.' };
  const age = Number(plan.asOf.slice(0, 4)) - Number(birth.slice(0, 4));
  if (age > 99) return { birthDate: 'Check the year.' };
  if (age >= (values['planningAge'] as number)) {
    return { planningAge: `Enter an age after ${age}.` };
  }
  return {};
}

export const SETTINGS = { basics: BASIC_FIELDS, cash: CASH_FIELDS, assumptions: ASSUMPTION_FIELDS };
export type SettingsName = keyof typeof SETTINGS;

export const isSettingsName = (s: string | undefined): s is SettingsName => !!s && s in SETTINGS;

export const isListName = (s: string | undefined): s is ListName => !!s && s in ENTITY;
