import { checkItem } from '../components/entities';
import type { Income, Plan } from '../engine';
import { currentMonth } from '../state/clock';
import type { StartDraft } from '../state/store';
import { compact, DEFAULTS, LIMITS, newId } from '../state/validate';
import {
  isVisible,
  readDraft,
  type Draft,
  type Errors,
  type Field,
  type Values,
} from '../ui/draft';
import { money, parseNumber, percent } from '../ui/format';

type Step = {
  title: string;
  help: string;
  fields: Field[]; /** The answers of earlier steps come second. */
  check?: (v: Values, all: Draft) => Errors;
};

const ageOf = (birthDate: unknown) =>
  Number(currentMonth().slice(0, 4)) - Number(String(birthDate).slice(0, 4));
const typed = (d: Draft, name: string) => parseNumber(String(d[name] ?? ''), true) ?? 0;
const ticked = (name: string) => (d: Draft) => d[name] === true;

export const STEPS: Step[] = [
  {
    title: 'When were you born?',
    help: 'Your age decides how far ahead we look.',
    fields: [{ name: 'birthDate', label: 'Date of birth', type: 'date' }],
    check: (v): Errors => {
      const age = ageOf(v['birthDate']);
      return age < 16 || age > 94 ? { birthDate: 'Enter an age between 16 and 94.' } : {};
    },
  },
  {
    title: 'What do you take home each month?',
    help: 'Pay after tax. Enter 0 if you do not work now. Rough numbers are fine.',
    fields: [
      { name: 'pay', label: 'Monthly take-home pay', type: 'money' },
      {
        name: 'extraPay',
        label: 'Extra pay in a year',
        type: 'money',
        optional: true,
        hint: 'After tax: a bonus, or a 13th and 14th salary together.',
      },
    ],
  },
  {
    title: 'What do you spend each month?',
    help: 'Everything: housing, food, bills, loan payments, fun. Leave out money you save.',
    fields: [{ name: 'spending', label: 'Monthly spending', type: 'money' }],
  },
  {
    title: 'How much do you have saved?',
    help: 'Cash and savings accounts. Investments come at the end.',
    fields: [{ name: 'savings', label: 'Savings', type: 'money' }],
  },
  {
    title: 'What state pension do you expect?',
    help: 'Your national pension statement usually shows it. Use the monthly amount after tax.',
    fields: [
      {
        name: 'pension',
        label: 'Monthly state pension',
        type: 'money',
        when: (d) => d['pensionUnknown'] !== true,
      },
      {
        name: 'pensionUnknown',
        label: "I don't know",
        type: 'check',
        hint: 'We will count it as 0 and say so in the result.',
      },
      {
        name: 'retirementAge',
        label: 'Age you stop working',
        type: 'age',
        min: LIMITS.retirement.min,
        max: LIMITS.retirement.max,
      },
      { name: 'pensionAge', label: 'Age the pension starts', type: 'age', min: 50, max: 80 },
    ],
    check: (v, all): Errors => {
      const [pay, stop, age] = [typed(all, 'pay'), v['retirementAge'], ageOf(all['birthDate'])];
      return pay > 0 && (stop as number) <= age
        ? { retirementAge: 'You entered pay, so enter the age at which you will stop.' }
        : {};
    },
  },
  {
    title: 'Does any of this apply to you?',
    help: 'Tick what fits. Each of these can move the answer by years. If nothing fits, go on.',
    fields: [
      { name: 'hasDebt', label: 'A mortgage, a loan or card debt', type: 'check' },
      {
        name: 'debtBalance',
        label: 'Amount still owed',
        type: 'money',
        hint: 'If you have several, enter the largest. You can add the others later.',
        when: ticked('hasDebt'),
      },
      {
        name: 'debtRate',
        label: 'Yearly interest rate',
        type: 'percent',
        max: LIMITS.debtRate.max * 100,
        when: ticked('hasDebt'),
      },
      {
        name: 'debtPayment',
        label: 'Monthly payment',
        type: 'money',
        hint: 'Part of the spending you entered. It ends when the debt is paid off.',
        when: ticked('hasDebt'),
      },
      {
        name: 'hasOther',
        label: 'Other income: benefits, rent, help from a partner',
        type: 'check',
      },
      {
        name: 'otherAmount',
        label: 'Other income each month',
        type: 'money',
        hint: 'After tax.',
        when: ticked('hasOther'),
      },
      {
        name: 'otherUntil',
        label: 'Other income stops at age',
        type: 'age',
        optional: true,
        hint: 'Leave empty if it has no end.',
        when: ticked('hasOther'),
      },
      { name: 'hasInvested', label: 'Investments or a workplace pension', type: 'check' },
      {
        name: 'investedBalance',
        label: 'Value today',
        type: 'money',
        hint: `We count ${percent(DEFAULTS.investmentRate)} growth a year. You can change that later.`,
        when: ticked('hasInvested'),
      },
      {
        name: 'investedMonthly',
        label: 'You add each month',
        type: 'money',
        optional: true,
        hint: 'From the pay you entered.',
        when: ticked('hasInvested'),
      },
      {
        name: 'investedLocked',
        label: 'Locked until age',
        type: 'age',
        optional: true,
        hint: 'For workplace pensions. Leave empty if you can use the money any time.',
        when: ticked('hasInvested'),
      },
      { name: 'hasTemporary', label: 'Costs that will end, such as childcare', type: 'check' },
      {
        name: 'temporaryAmount',
        label: 'These costs each month',
        type: 'money',
        hint: 'Part of the spending you entered.',
        when: ticked('hasTemporary'),
      },
      {
        name: 'temporaryUntil',
        label: 'You pay them until age',
        type: 'age',
        hint: 'Your own age when they stop.',
        when: ticked('hasTemporary'),
      },
    ],
    check: (v, all): Errors => {
      const errors: Errors = {};
      const age = ageOf(all['birthDate']);
      const spending = typed(all, 'spending');
      const payment = (v['debtPayment'] as number | undefined) ?? 0;
      const temporary = (v['temporaryAmount'] as number | undefined) ?? 0;
      if (v['hasDebt']) {
        const found = checkItem(
          'debts',
          { balance: v['debtBalance'], rate: v['debtRate'], payment },
          age,
        );
        if (found['balance']) errors['debtBalance'] = found['balance'];
        if (found['payment']) errors['debtPayment'] = found['payment'];
      }
      const tooMuch = `You entered spending of ${money(spending)} a month, so this cannot be part of it.`;
      if (payment > spending) errors['debtPayment'] ??= tooMuch;
      else if (payment + temporary > spending) errors['temporaryAmount'] = tooMuch;
      for (const name of ['otherUntil', 'temporaryUntil']) {
        const until = v[name] as number | undefined;
        if (until !== undefined && until <= age) errors[name] = `Enter an age after ${age}.`;
      }
      return errors;
    },
  },
];

export const PREFILLED: StartDraft = {
  retirementAge: String(DEFAULTS.retirementAge),
  pensionAge: String(DEFAULTS.pensionAge),
};

/** The first step without a saved answer, for people who come back halfway. */
export function nextStep(draft: StartDraft): number {
  const missing = (f: Field) =>
    f.type !== 'check' && !f.optional && isVisible(f, draft) && !draft[f.name];
  const open = STEPS.findIndex((s) =>
    s.fields.some((f) => missing(f) && PREFILLED[f.name] === undefined),
  );
  return open === -1 ? STEPS.length : open + 1;
}

/** The answers as a plan, or null when one is missing. */
export function buildPlan(draft: StartDraft, asOf: string): Plan | null {
  const { values: v, errors } = readDraft(
    STEPS.flatMap((s) => s.fields),
    draft,
  );
  if (Object.keys(errors).length) return null;
  const n = (name: string) => (v[name] as number | undefined) ?? 0;
  const age = (name: string) => v[name] as number | undefined;
  const income = (
    label: string,
    kind: Income['kind'],
    amount: number,
    more: Partial<Income> = {},
  ) =>
    amount > 0
      ? [compact({ id: newId(), label, amount, frequency: 'monthly' as const, kind, ...more })]
      : [];
  // Both are part of the spending someone entered, but unlike the rest they end.
  const living = n('spending') - n('debtPayment') - n('temporaryAmount');
  const cost = (label: string, amount: number, toAge?: number) =>
    amount > 0
      ? [compact({ id: newId(), label, amount, frequency: 'monthly' as const, toAge })]
      : [];
  return {
    asOf,
    birthDate: v['birthDate'] as string,
    retirementAge: n('retirementAge'),
    planningAge: DEFAULTS.planningAge,
    inflation: DEFAULTS.inflation,
    cash: n('savings'),
    cashRate: DEFAULTS.cashRate,
    bufferTarget: DEFAULTS.bufferTarget,
    incomes: [
      ...income('Pay', 'employment', n('pay')),
      ...income('Extra pay', 'employment', n('extraPay'), { frequency: 'yearly' }),
      ...income('State pension', 'pension', n('pension'), { fromAge: n('pensionAge') }),
      ...income('Other income', 'other', n('otherAmount'), { toAge: age('otherUntil') }),
    ],
    expenses: [
      ...cost('Living costs', living),
      ...cost('Temporary spending', n('temporaryAmount'), age('temporaryUntil')),
    ],
    investments:
      n('investedBalance') + n('investedMonthly') > 0
        ? [
            compact({
              id: newId(),
              label: age('investedLocked') === undefined ? 'Investments' : 'Workplace pension',
              balance: n('investedBalance'),
              contribution: n('investedMonthly'),
              rate: DEFAULTS.investmentRate,
              availableFromAge: age('investedLocked'),
            }),
          ]
        : [],
    debts: v['hasDebt']
      ? [
          {
            id: newId(),
            label: 'Mortgage or loan',
            balance: n('debtBalance'),
            rate: n('debtRate'),
            payment: n('debtPayment'),
          },
        ]
      : [],
  };
}
