import { parseYearMonth, type Expense, type Income, type Plan } from '../engine';
import type { Choice, ChoiceKind, Life, Values } from './life';
import { DEFAULTS } from './validate';

/**
 * Seven ordinary situations. The wage and pension anchors are Eurostat averages;
 * every other amount is a round illustration. See docs/DATA_DESIGN.md.
 */

/** Average EU net pay, single worker without children, 2025: €29,954 a year. */
export const AVERAGE_NET_PAY = 2500;
/** Average EU old-age pension per beneficiary, 2023: €17,327 a year (gross). */
export const AVERAGE_PENSION = 1440;

export type Example = {
  id: string;
  /** For the switch above the result. */
  short: string;
  title: string;
  summary: string;
  build: (asOf: string) => Plan;
  /** Big decisions ahead in this life. */
  life?: Life;
};

const DEFAULT_PLAN = {
  retirementAge: DEFAULTS.retirementAge,
  planningAge: DEFAULTS.planningAge,
  inflation: DEFAULTS.inflation,
  cashRate: DEFAULTS.cashRate,
  bufferTarget: DEFAULTS.bufferTarget,
  incomes: [],
  expenses: [],
  investments: [],
  debts: [],
};

function person(asOf: string, age: number, plan: Partial<Plan> & { cash: number }): Plan {
  const { year, month } = parseYearMonth(asOf)!;
  const birthDate = `${year - age}-${String(month).padStart(2, '0')}-01`;
  return { ...DEFAULT_PLAN, asOf, birthDate, ...plan };
}

const slug = (label: string) => label.toLowerCase().replace(/[^a-z]+/g, '-');
const pay = (amount: number, label = 'Salary'): Income => ({
  id: slug(label),
  label,
  amount,
  frequency: 'monthly',
  kind: 'employment',
});
const pension = (amount: number): Income => ({
  id: 'state-pension',
  label: 'State pension',
  amount,
  frequency: 'monthly',
  kind: 'pension',
  fromAge: DEFAULTS.pensionAge,
});
const cost = (label: string, amount: number, over: Partial<Expense> = {}): Expense => ({
  id: slug(label),
  label,
  amount,
  frequency: 'monthly',
  ...over,
});
const rate = DEFAULTS.investmentRate;
const choice = (kind: ChoiceKind, values: Values): Choice => ({ id: kind, kind, values });
const life = (path: Choice[], other?: Choice[], tests: Choice[] = []): Life => ({
  paths: other ? [path, other] : [path],
  at: 0,
  tests,
});

export const EXAMPLES: Example[] = [
  {
    id: 'renter',
    short: 'Renter',
    title: 'Renter on an average wage',
    summary: 'Age 28, rents alone and puts €350 a month aside',
    life: life(
      [
        choice('partner', { age: 31, pay: 2000, cost: 800, pension: 1100 }),
        choice('child', { age: 33, cost: 500 }),
        choice('home', { age: 36, price: 250_000, deposit: 40_000 }),
      ],
      undefined,
      [choice('job', { age: 38, years: 1, benefit: 1000 })],
    ),
    build: (asOf) =>
      person(asOf, 28, {
        cash: 6000,
        incomes: [pay(AVERAGE_NET_PAY), pension(AVERAGE_PENSION)],
        expenses: [
          cost('Rent', 850),
          cost('Groceries', 350),
          cost('Bills', 160),
          cost('Transport', 140),
          cost('Everything else', 650),
        ],
        investments: [{ id: 'fund', label: 'Savings fund', balance: 0, contribution: 200, rate }],
      }),
  },
  {
    id: 'homeowner',
    short: 'Homeowner',
    title: 'Homeowner with a mortgage',
    summary: 'Age 41, with almost 23 years of the mortgage left',
    life: life([choice('part-time', { age: 58, share: 60 })], undefined, [
      choice('illness', { age: 45, years: 2, share: 50 }),
    ]),
    build: (asOf) =>
      person(asOf, 41, {
        cash: 12_000,
        incomes: [pay(2900), pension(1500)],
        expenses: [
          cost('Home bills and upkeep', 380),
          cost('Groceries', 400),
          cost('Transport', 220),
          cost('Everything else', 500),
        ],
        debts: [{ id: 'mortgage', label: 'Mortgage', balance: 165_000, rate: 0.034, payment: 870 }],
        home: { value: 260_000, debtId: 'mortgage' },
        investments: [
          {
            id: 'work-pension',
            label: 'Workplace pension',
            balance: 28_000,
            contribution: 150,
            rate,
            availableFromAge: 67,
          },
        ],
      }),
  },
  {
    id: 'parent',
    short: 'Parent',
    title: 'Parent paying for childcare',
    summary: 'Age 36, one child aged 2, a tight budget until school starts',
    life: life([choice('newjob', { age: 41, pay: 3000 })]),
    build: (asOf) =>
      person(asOf, 36, {
        cash: 8000,
        incomes: [
          pay(2600),
          {
            id: 'child-benefit',
            label: 'Child benefit',
            amount: 250,
            frequency: 'monthly',
            kind: 'other',
            toAge: 52,
            fixed: true,
          },
          pension(AVERAGE_PENSION),
        ],
        expenses: [
          cost('Rent', 950),
          cost('Groceries', 480),
          cost('Bills', 200),
          cost('Transport', 160),
          cost('Childcare', 480, { toAge: 40 }),
          cost('Other costs for the child', 250, { toAge: 54 }),
          cost('Everything else', 300),
        ],
      }),
  },
  {
    id: 'no-job',
    short: 'Between jobs',
    title: 'Between jobs',
    summary: 'Age 45, lives on benefits and savings until there is new work',
    life: life([choice('newjob', { age: 46, pay: 2100 })]),
    build: (asOf) =>
      person(asOf, 45, {
        cash: 9000,
        incomes: [
          {
            id: 'benefit',
            label: 'Unemployment benefit',
            amount: 1300,
            frequency: 'monthly',
            kind: 'other',
            toAge: 46,
          },
          pension(1200),
        ],
        expenses: [
          cost('Rent', 700),
          cost('Groceries', 350),
          cost('Bills', 170),
          cost('Transport', 100),
          cost('Everything else', 330),
        ],
      }),
  },
  {
    id: 'debts',
    short: 'Costly debts',
    title: 'Paying off costly debts',
    summary: 'Age 50, a credit card and a car loan, almost no savings',
    life: life([choice('move', { age: 52, change: -200, cost: 1500 })]),
    build: (asOf) =>
      person(asOf, 50, {
        cash: 1500,
        incomes: [pay(2400), pension(1300)],
        expenses: [
          cost('Rent', 750),
          cost('Groceries', 350),
          cost('Bills', 180),
          cost('Transport', 180),
          cost('Everything else', 350),
        ],
        debts: [
          { id: 'card', label: 'Credit card', balance: 6000, rate: 0.19, payment: 200 },
          { id: 'car', label: 'Car loan', balance: 7000, rate: 0.069, payment: 220 },
        ],
      }),
  },
  {
    id: 'near-retirement',
    short: 'Near retirement',
    title: 'Aged 62, close to retirement',
    summary: 'Age 62, owns a home, stops work at 65, state pension from 67',
    life: life([choice('retire', { age: 63 })]),
    build: (asOf) =>
      person(asOf, 62, {
        cash: 35_000,
        retirementAge: 65,
        incomes: [pay(2700), pension(1500)],
        expenses: [
          cost('Home bills and upkeep', 450),
          cost('Groceries', 420),
          cost('Transport', 230),
          cost('Health', 150),
          cost('Everything else', 550),
        ],
        home: { value: 220_000 },
        investments: [
          {
            id: 'work-pension',
            label: 'Workplace pension',
            balance: 60_000,
            contribution: 200,
            rate,
            availableFromAge: 65,
          },
        ],
      }),
  },
  {
    id: 'pensioner',
    short: 'Pensioner',
    title: 'Retired, living on a pension',
    summary: 'Age 71, owns a home and tops up the pension from savings',
    life: life([choice('sell', { age: 78, price: 0, rent: 700 })], undefined, [
      choice('care', { age: 85, cost: 1000 }),
    ]),
    build: (asOf) =>
      person(asOf, 71, {
        cash: 45_000,
        incomes: [pension(AVERAGE_PENSION)],
        expenses: [
          cost('Home bills and upkeep', 380),
          cost('Groceries', 380),
          cost('Health', 160),
          cost('Transport', 120),
          cost('Everything else', 520),
        ],
        home: { value: 190_000 },
      }),
  },
];
