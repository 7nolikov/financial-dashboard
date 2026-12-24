import type { Debt, Expense, Income, Investment, Plan } from '../../src/engine';

/** A plan with no inflation or growth, so expected values are plain arithmetic. */
export function plan(over: Partial<Plan> = {}): Plan {
  return {
    asOf: '2026-01',
    birthDate: '1986-01-15', // exactly 40
    retirementAge: 67,
    planningAge: 95,
    inflation: 0,
    cash: 0,
    cashRate: 0,
    bufferTarget: 3,
    incomes: [],
    expenses: [],
    investments: [],
    debts: [],
    ...over,
  };
}

let n = 0;
const id = () => `t${++n}`;

export const income = (amount: number, over: Partial<Income> = {}): Income => ({
  id: id(),
  label: 'Income',
  amount,
  frequency: 'monthly',
  kind: 'employment',
  ...over,
});
export const expense = (amount: number, over: Partial<Expense> = {}): Expense => ({
  id: id(),
  label: 'Expense',
  amount,
  frequency: 'monthly',
  ...over,
});
export const investment = (balance: number, over: Partial<Investment> = {}): Investment => ({
  id: id(),
  label: 'Fund',
  balance,
  contribution: 0,
  rate: 0,
  ...over,
});
export const debt = (
  balance: number,
  rate: number,
  payment: number,
  over: Partial<Debt> = {},
): Debt => ({ id: id(), label: 'Loan', balance, rate, payment, ...over });
