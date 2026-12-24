import type { Debt, Expense, Income, Plan } from '../../src/engine';

/**
 * Fifty invented people, far beyond the typical employee. `first` is what a sensible
 * friend would bring up first, written down before the app was run on them
 * (two were corrected afterwards, with the reason beside them).
 * They test the rules; they do not replace sessions with real people (W5).
 */
export type Step =
  | 'spending'
  | 'deficit'
  | 'work'
  | 'claim'
  | 'buffer'
  | 'debt'
  | 'pension'
  | 'gap'
  | 'room'
  | 'track';
export type Person = { who: string; first: Step; plan: Plan };

type Extra = Partial<Plan> & { more?: Income[]; costs?: Expense[]; pensionFrom?: number };

let people = 0;
/** Age, monthly pay, monthly spending, cash and expected state pension (null = unknown). */
function person(
  who: string,
  first: Step,
  [age, pay, spending, cash, pension]: [number, number, number, number, number | null],
  { more = [], costs = [], pensionFrom = 67, ...over }: Extra = {},
): Person {
  const monthly = { frequency: 'monthly' } as const;
  return {
    who,
    first,
    plan: {
      asOf: '2026-12',
      // Birthdays all over the year, so that ages change at different distances from now.
      birthDate: `${2026 - age}-${String(((people++ * 5) % 12) + 1).padStart(2, '0')}-15`,
      retirementAge: 67,
      planningAge: 95,
      inflation: 0.02,
      cash,
      cashRate: 0,
      bufferTarget: 3,
      incomes: [
        ...(pay
          ? [{ id: 'pay', label: 'Pay', amount: pay, kind: 'employment', ...monthly } as const]
          : []),
        ...(pension
          ? [
              {
                id: 'pension',
                label: 'State pension',
                amount: pension,
                kind: 'pension',
                fromAge: pensionFrom,
                ...monthly,
              } as const,
            ]
          : []),
        ...more,
      ],
      expenses: [
        ...(spending
          ? [{ id: 'living', label: 'Living costs', amount: spending, ...monthly }]
          : []),
        ...costs,
      ],
      investments: [],
      debts: [],
      ...over,
    },
  };
}

const other = (label: string, amount: number, over: Partial<Income> = {}): Income => ({
  id: label,
  label,
  amount,
  frequency: 'monthly',
  kind: 'other',
  ...over,
});
const cost = (label: string, amount: number, over: Partial<Expense> = {}): Expense => ({
  id: label,
  label,
  amount,
  frequency: 'monthly',
  ...over,
});
const owes = (
  label: string,
  balance: number,
  rate: number,
  payment: number,
  startAge?: number,
): Debt => ({
  id: label,
  label,
  balance,
  rate,
  payment,
  ...(startAge === undefined ? {} : { startAge }),
});
const fund = (balance: number, contribution: number, availableFromAge?: number) => ({
  id: 'fund',
  label: 'Fund',
  balance,
  contribution,
  rate: 0.04,
  ...(availableFromAge === undefined ? {} : { availableFromAge }),
});

export const PEOPLE: Person[] = [
  person('student with a side job', 'deficit', [21, 700, 750, 600, null]),
  person('first job', 'buffer', [24, 1800, 1400, 900, null]),
  person('nurse who rents', 'gap', [29, 2200, 1700, 6000, 1200]),
  person('warehouse worker', 'buffer', [35, 1600, 1550, 1000, 900]),
  person('unemployed, no benefits entered', 'work', [45, 0, 1200, 8000, 900]),
  person('unemployed with benefits', 'work', [27, 0, 1000, 2000, null], {
    more: [other('Benefit', 900)],
  }),
  person('no job, workplace pension locked until 60', 'work', [50, 0, 1500, 1000, 1000], {
    investments: [fund(200_000, 0, 60)],
  }),
  person('parent paying for childcare', 'buffer', [36, 2600, 1700, 5000, 1440], {
    costs: [cost('Childcare', 480, { toAge: 40 })],
  }),
  person('single parent', 'deficit', [33, 1700, 2000, 700, 1000], {
    more: [other('Child benefit', 250, { toAge: 45 })],
  }),
  person('card debt beside large savings', 'debt', [40, 2600, 1700, 20_000, 1400], {
    debts: [owes('Card', 6000, 0.2, 150)],
  }),
  person('card debt, some room', 'debt', [31, 2100, 1600, 2000, 1200], {
    debts: [owes('Card', 4000, 0.18, 200)],
  }),
  person('card debt, no room at all', 'debt', [38, 1800, 1600, 2500, 1000], {
    debts: [owes('Card', 5000, 0.19, 200)],
  }),
  person('payday loan', 'deficit', [26, 1500, 1400, 100, null], {
    debts: [owes('Payday loan', 2000, 0.35, 150)],
  }),
  person('family with a mortgage', 'room', [41, 2900, 1500, 12_000, 1500], {
    debts: [owes('Mortgage', 165_000, 0.034, 870)],
    home: { value: 260_000, debtId: 'Mortgage' },
  }),
  person('self-employed, one good season', 'gap', [45, 1900, 1950, 14_000, 800], {
    more: [other('Busy season', 5000, { frequency: 'yearly', kind: 'employment' })],
  }),
  person('two debts at once', 'debt', [50, 2300, 1700, 4000, 1250], {
    debts: [owes('Car loan', 7000, 0.069, 220), owes('Card', 3000, 0.19, 100)],
  }),
  person('stops at 65, pension at 67', 'gap', [62, 2700, 1950, 35_000, 1500], {
    retirementAge: 65,
    investments: [fund(60_000, 200, 65)],
  }),
  person('modest pensioner', 'gap', [72, 0, 1500, 60_000, 1300]),
  person('poor pensioner', 'claim', [72, 0, 1200, 2000, 700]),
  person('poor pensioner of 80', 'claim', [80, 0, 1000, 5000, 850]),
  person('drew a pension at 60', 'room', [61, 0, 1200, 40_000, 1200], {
    retirementAge: 60,
    pensionFrom: 60,
  }),
  person('widow with a pension that never rises', 'gap', [85, 0, 1400, 30_000, null], {
    more: [other('Pension', 1100, { kind: 'pension', fromAge: 67, fixed: true })],
  }),
  person('90 with enough', 'room', [90, 0, 1600, 20_000, 1500]),
  person('30 and investing already', 'room', [30, 3000, 1800, 6000, 1500], {
    investments: [fund(5000, 600)],
  }),
  person('high income, plans until 100', 'room', [45, 5000, 2300, 150_000, 2500], {
    planningAge: 100,
    cashRate: 0.02,
  }),
  person('50 with idle savings', 'track', [50, 3500, 2200, 90_000, 1600]),
  person('stopped at 58, pension at 67', 'gap', [60, 0, 1600, 100_000, 1500], {
    retirementAge: 58,
  }),
  person('laid off with large savings', 'work', [55, 0, 2000, 300_000, 1400]),
  person('carer supported by a partner', 'room', [48, 0, 1300, 5000, 600], {
    more: [other('From partner', 1500)],
  }),
  person('part-time worker', 'buffer', [52, 1200, 1100, 3000, 700]),
  person('young engineer', 'pension', [27, 4500, 2500, 10_000, null]),
  person('entered only zeros', 'spending', [20, 0, 0, 0, null]),
  person('entered only income', 'spending', [30, 2000, 0, 5000, null]),
  person('buys a home at 35', 'room', [32, 3000, 1700, 50_000, 1500], {
    debts: [owes('Mortgage', 210_000, 0.035, 1051, 35)],
    home: { value: 250_000, buyAge: 35, debtId: 'Mortgage' },
  }),
  person('farmer with a small pension', 'gap', [57, 1500, 1400, 25_000, 600]),
  person('lives with high inflation', 'buffer', [44, 1900, 1500, 3500, 900], { inflation: 0.08 }),
  person('does not know the pension', 'pension', [40, 2400, 1900, 9000, null]),
  person('graduate with a cheap student loan', 'buffer', [26, 2300, 1500, 3000, 1400], {
    debts: [owes('Student loan', 25_000, 0.02, 180)],
  }),
  person('car loan at 8.9%', 'debt', [34, 2200, 1500, 8000, 1300], {
    debts: [owes('Car loan', 9000, 0.089, 250)],
  }),
  person('works beside the pension', 'gap', [69, 1800, 1700, 12_000, 1200], { retirementAge: 72 }),
  // Corrected after a check by hand: at 3% inflation the cautious case needs about €670,000
  // of today's money at 67, and a million in cash is then worth about €440,000.
  person('inherited a million', 'track', [40, 3000, 2800, 1_000_000, 1500]),
  person('very low income', 'buffer', [39, 900, 900, 0, 500]),
  person('earns a lot, spends more', 'deficit', [47, 6000, 6500, 30_000, 2000]),
  person('unemployed at 63', 'work', [63, 0, 1300, 15_000, 1200]),
  person('lives on a disability pension', 'buffer', [42, 0, 1050, 2000, null], {
    more: [other('Disability pension', 1100)],
  }),
  // Corrected after a check by hand: €700 a month for 35 years covers €200 a month for 28.
  person('on parental leave, job waiting', 'room', [31, 0, 1500, 6000, 1300], {
    more: [
      other('Parental benefit', 1400, { toAge: 32 }),
      other('Salary', 2200, { kind: 'employment', fromAge: 32 }),
    ],
  }),
  person('retires next month', 'gap', [66, 2000, 1500, 30_000, 1200], { birthDate: '1960-01-20' }),
  person('will sell the home at 75', 'claim', [70, 0, 1600, 10_000, 1200], {
    home: { value: 200_000, sellAge: 75 },
  }),
  person('entered only a debt', 'spending', [40, 2000, 0, 5000, 1000], {
    debts: [owes('Loan', 9000, 0.05, 300)],
  }),
  person('94 with a little', 'room', [94, 0, 1000, 3000, 900]),
];
