/**
 * The plan a person enters, and what the engine derives from it.
 * Rules: docs/adr/0003-financial-calculation-model.md
 *
 * Amounts are euros of the as-of month, net of tax. Rates are yearly fractions
 * (0.04 = 4%). Ages are whole years; `fromAge` is inclusive, `toAge` exclusive.
 */

export type Frequency = 'monthly' | 'yearly' | 'once';

type Flow = {
  id: string;
  label: string;
  amount: number;
  frequency: Frequency;
  /** Missing = already running. For `once` it is the age of the event. */
  fromAge?: number;
  /** Missing = continues for the whole plan. */
  toAge?: number;
  /** True when the euro amount never rises with prices. */
  fixed?: boolean;
};

/** `employment` stops at retirement; `pension` marks the state pension. */
export type IncomeKind = 'employment' | 'pension' | 'other';
export type Income = Flow & { kind: IncomeKind };
export type Expense = Flow;

export type Investment = {
  id: string;
  label: string;
  balance: number;
  /** Planned saving per month. */
  contribution: number;
  contributeFromAge?: number;
  /** Missing = until retirement. */
  contributeToAge?: number;
  rate: number;
  /** Money cannot be spent before this age (workplace pensions). */
  availableFromAge?: number;
};

export type Debt = {
  id: string;
  label: string;
  /** Owed today, or the amount borrowed for a future loan. */
  balance: number;
  rate: number;
  payment: number;
  /** Missing = the debt already exists. */
  startAge?: number;
};

export type Home = {
  value: number;
  /** Missing = grows with inflation. */
  growth?: number;
  /** Missing = already owned. */
  buyAge?: number;
  sellAge?: number;
  /** Debt repaid first from the sale. */
  debtId?: string;
};

export type Plan = {
  /** `YYYY-MM`: the month all balances and amounts refer to. */
  asOf: string;
  /** `YYYY-MM-DD` calendar date. */
  birthDate: string;
  retirementAge: number;
  planningAge: number;
  inflation: number;
  cash: number;
  cashRate: number;
  bufferTarget: number;
  incomes: Income[];
  expenses: Expense[];
  investments: Investment[];
  debts: Debt[];
  home?: Home;
};

/** State at the end of one month, with the flows that led to it (nominal €). */
export type MonthPoint = {
  /** 0 = opening balances, 1 = first projected month. */
  t: number;
  /** Age in months at the end of this month. */
  ageMonths: number;
  /** Price level relative to the as-of month. */
  index: number;
  cash: number;
  accessible: number;
  locked: number;
  home: number;
  debt: number;
  /** cash + accessible investments. */
  spendable: number;
  netWorth: number;

  interest: number;
  /** How much an earlier shortfall grew with prices this month. */
  shortfallGrowth: number;
  income: number;
  expenses: number;
  /** One-off parts of `income` and `expenses`. */
  oneOffIncome: number;
  oneOffExpenses: number;
  /** Regular payments. Early repayment from a home sale is separate. */
  debtPayments: number;
  debtRepaidFromSale: number;
  plannedContributions: number;
  contributions: number;
  withdrawals: number;
  loanProceeds: number;
  homeSale: number;
  homePurchase: number;
};
