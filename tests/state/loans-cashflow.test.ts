import { describe, it, expect } from 'vitest';
import { computeSeries, type ComputationInput } from '../../src/state/selectors';
import type { Loan } from '../../src/state/store';

/**
 * Loan payments must flow through cash — the Loan form promises "monthly
 * payment is subtracted from cash flow each month the loan is active", and the
 * presets rely on it (they no longer duplicate payments as expense lines).
 */

function baseState(loans: Loan[]): ComputationInput {
  return {
    dobISO: '1990-01-01',
    incomes: [
      {
        id: 'inc',
        label: 'Salary',
        amount: 2000,
        recurrence: {
          kind: 'recurring',
          start: { ageYears: 20, monthIndex: 240 },
          everyMonths: 1,
        },
        category: 'employment',
      },
    ],
    expenses: [],
    investments: [],
    loans,
    safetySavings: [],
    retirement: undefined,
    inflation: {
      mode: 'single',
      baseYear: 2024,
      singleRate: 0, // zero inflation → exact euro arithmetic
      yearlyRates: undefined,
      display: { seriesMode: 'nominal' },
    },
  };
}

function zeroInterestLoan(): Loan {
  return {
    id: 'loan',
    label: 'Zero-interest loan',
    principal: 1200,
    monthlyPayment: 100,
    recurrence: {
      kind: 'recurring',
      start: { ageYears: 25, monthIndex: 300 },
      end: { ageYears: 30, monthIndex: 360 }, // window far longer than payoff
      everyMonths: 1,
    },
    interestRate: 0,
    category: 'other',
  };
}

describe('loan payments in cash flow', () => {
  it('subtracts the payment from cash flow while the loan is active', () => {
    const s = computeSeries(baseState([zeroInterestLoan()]));
    expect(s[299]!.cashFlow).toBe(2000); // before the loan
    expect(s[300]!.cashFlow).toBe(2000); // start month: principal, no payment yet
    expect(s[301]!.cashFlow).toBe(1900); // first payment
    expect(s[301]!.debtService).toBe(100);
  });

  it('stops payments at payoff even when the recurrence window runs longer', () => {
    const s = computeSeries(baseState([zeroInterestLoan()]));
    // 1200 / 100 = 12 payments: months 301..312, nothing afterwards.
    expect(s[312]!.cashFlow).toBe(1900);
    expect(s[313]!.cashFlow).toBe(2000);
    expect(s[313]!.debtService).toBe(0);
    expect(s[313]!.loans).toBe(0);
  });

  it('makes a partial final payment instead of overshooting the balance', () => {
    const loan = { ...zeroInterestLoan(), principal: 250 };
    const s = computeSeries(baseState([loan]));
    expect(s[301]!.debtService).toBe(100);
    expect(s[302]!.debtService).toBe(100);
    expect(s[303]!.debtService).toBe(50); // clears the remaining €50
    expect(s[304]!.debtService).toBe(0);
  });

  it('with interest, each payment covers at most balance plus one month of interest', () => {
    const loan: Loan = {
      ...zeroInterestLoan(),
      principal: 1000,
      monthlyPayment: 200,
      interestRate: 0.12, // 1% per month
    };
    const s = computeSeries(baseState([loan]));
    // Total paid must exceed principal (interest accrues) but stay bounded.
    let paid = 0;
    for (const p of s) paid += p.debtService;
    expect(paid).toBeGreaterThan(1000);
    expect(paid).toBeLessThan(1000 * 1.04); // ~5-6 payments → little interest
    // And the balance is fully cleared.
    expect(s[360]!.loans).toBe(0);
  });

  it('net worth equals cash + investments − outstanding debt', () => {
    const s = computeSeries(baseState([zeroInterestLoan()]));
    // At the loan start month the full principal is owed: net worth drops by
    // exactly the new debt relative to accumulated cash.
    const cashAt300 = 2000 * 61; // months 240..300 inclusive, no payments yet
    expect(s[300]!.netWorth).toBe(cashAt300 - 1200);
    // After payoff, net worth is pure cash again and debt no longer drags.
    const totalPaid = 1200;
    const cashAt313 = 2000 * 74 - totalPaid;
    expect(s[313]!.netWorth).toBe(cashAt313);
  });

  it('depletion flags key off cash, not off debt-driven negative net worth', () => {
    // Income comfortably covers the payment: cash stays positive even though
    // net worth is negative at the loan start (debt > savings). No depletion.
    const loan = { ...zeroInterestLoan(), principal: 500000, monthlyPayment: 1000 };
    const state = baseState([loan]);
    const s = computeSeries(state);
    expect(s[300]!.netWorth).toBeLessThan(0);
    expect(s.some((p) => p.savingsDepleted)).toBe(false);
  });
});
