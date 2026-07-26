import {
  InflationMode,
  deflateToReal,
  inflationFactorSinceBase,
  indexAmountNominal,
} from '../lib/calc/inflation';
import type { CoreState, Investment, Loan, Recurrence } from './store';

export type SeriesPoint = {
  m: number;
  income: number;
  expense: number;
  loans: number;
  invest: number;
  /** True net worth: liquid cash + investment balances − outstanding debt. */
  netWorth: number;
  safety: number;
  cashFlow: number;
  /** Loan payments made this month (principal + interest, contractual). */
  debtService: number;
  savingsDepleted: boolean;
  wealthWarning: boolean;
  investmentWithdrawal: number;
};

/**
 * Minimal input type for computeSeries — only the fields it actually reads.
 * This lets callers (and the SeriesContext) subscribe to only these fields,
 * so UI-only state changes (zoom, openShare) do NOT trigger recomputation.
 */
export type ComputationInput = Pick<
  CoreState,
  | 'dobISO'
  | 'incomes'
  | 'expenses'
  | 'investments'
  | 'loans'
  | 'safetySavings'
  | 'retirement'
  | 'inflation'
>;

export function computeSeries(state: ComputationInput): SeriesPoint[] {
  const months = 100 * 12;
  const points: SeriesPoint[] = [];
  // Track each investment's balance independently so each can grow at its own rate.
  const invBalances = new Map<string, number>();
  for (const inv of state.investments) invBalances.set(inv.id, 0);

  let loansTotal = 0;
  // Liquid cash accumulated from net cash flow. Displayed net worth is derived
  // from it (cash + investments − debt); depletion warnings key off cash alone.
  let cash = 0;
  let savingsDepleted = false;

  for (let m = 0; m < months; m++) {
    const calYear = new Date(state.dobISO).getFullYear() + Math.floor(m / 12);
    const inflFactor = inflationFactorSinceBase({
      mode: state.inflation.mode as InflationMode,
      baseYear: state.inflation.baseYear,
      calendarYear: calYear,
      singleRate: state.inflation.singleRate,
      yearlyRates: state.inflation.yearlyRates,
    });

    // Calculate base amounts (before inflation)
    const employmentBase = sumActiveBy(state.incomes, m, (i) => i.category === 'employment');
    const otherIncomeBase = sumActiveBy(state.incomes, m, (i) => i.category !== 'employment');
    const incomeBase = employmentBase + otherIncomeBase;
    const expenseBase = sumActive(state.expenses, m);

    // Apply inflation
    const income = indexAmountNominal(incomeBase, inflFactor);
    const expense = indexAmountNominal(expenseBase, inflFactor);

    // Calculate loan balance and this month's contractual debt payments.
    // Loan amounts are contractual (nominal) — they are NOT inflation-indexed,
    // which is exactly why inflation erodes debt in the nominal view.
    loansTotal = calculateLoanBalance(state, m);
    const debtService = loanPaymentsForMonth(state, m);

    // Grow and contribute each investment individually using its own rate.
    const ageYears = Math.floor(m / 12);
    let contrib = 0;
    for (const inv of state.investments) {
      const r_m = rateForInvestment(inv, ageYears) / 12;
      let bal = (invBalances.get(inv.id) ?? 0) * (1 + r_m);
      const rec = inv.recurrence;
      if (rec.kind === 'recurring') {
        if (m === rec.start.monthIndex) bal += inv.principal;
        if (
          m >= rec.start.monthIndex &&
          (rec.end?.monthIndex == null || m <= rec.end.monthIndex) &&
          (m - rec.start.monthIndex) % rec.everyMonths === 0
        ) {
          const monthContrib = indexAmountNominal(inv.recurringAmount ?? 0, inflFactor);
          bal += monthContrib;
          contrib += monthContrib;
        }
      } else if (rec.kind === 'one_time' && m === rec.at.monthIndex) {
        bal += inv.principal;
      }
      invBalances.set(inv.id, bal);
    }

    let investmentsTotal = 0;
    for (const b of invBalances.values()) investmentsTotal += b;

    // Calculate available funds for expenses
    let availableFunds = income;
    const totalExpenses = expense;
    let investmentWithdrawal = 0;

    // Check if we're in retirement and need to withdraw from investments
    const isRetired = ageYears >= (state.retirement?.age ?? 200);

    if (isRetired) {
      // Stop employment income during retirement
      const employmentIncome = indexAmountNominal(employmentBase, inflFactor);
      availableFunds = income - employmentIncome;

      // Calculate required withdrawal based on retirement withdrawal rate
      const withdrawalRate = state.retirement?.withdrawalRate ?? 0.04;
      const monthlyWithdrawal = (investmentsTotal * withdrawalRate) / 12;

      // Calculate shortfall (expenses + debt payments not covered by
      // non-employment income such as state pension or rental income)
      const uncoveredExpenses = Math.max(0, totalExpenses + debtService - availableFunds);

      // Withdraw from investments to cover shortfall
      investmentWithdrawal = Math.min(uncoveredExpenses, investmentsTotal);

      // Additional withdrawal for retirement income (if investments are sufficient)
      const remainingCapacity = investmentsTotal - investmentWithdrawal;
      investmentWithdrawal += Math.min(monthlyWithdrawal, remainingCapacity);

      // Update available funds
      availableFunds += investmentWithdrawal;
    } else {
      // During working years, check if expenses + debt payments exceed income
      const shortfall = Math.max(0, totalExpenses + debtService - availableFunds);

      // If there's a shortfall, try to cover it with investments
      if (shortfall > 0 && investmentsTotal > 0) {
        investmentWithdrawal = Math.min(shortfall, investmentsTotal);
        availableFunds += investmentWithdrawal;
      }
    }

    // Deduct withdrawal proportionally from each investment so per-investment
    // tracking stays consistent with the total.
    if (investmentWithdrawal > 0 && investmentsTotal > 0) {
      const ratio = Math.min(1, investmentWithdrawal / investmentsTotal);
      for (const [id, bal] of invBalances) {
        invBalances.set(id, bal * (1 - ratio));
      }
      investmentsTotal = Math.max(0, investmentsTotal - investmentWithdrawal);
    }

    // Net cash flow: money in minus money out — including contractual loan
    // payments (the loan form promises exactly this), excluding withdrawals.
    const netCashflow = income - expense - debtService - contrib;

    // Update cash: withdrawals ADD to cash because they cover expense
    // shortfalls. Subtracting them here (the old behavior) double-counted the
    // loss by charging the expense AND reducing cash by the amount withdrawn.
    cash += netCashflow + investmentWithdrawal;

    // Check if savings are depleted (negative cash and no investments left)
    const previousSavingsDepleted = savingsDepleted;
    savingsDepleted = cash < 0 && investmentsTotal <= 0;

    // Check for wealth warnings (negative cash with investments available)
    const wealthWarning = cash < 0 && investmentsTotal > 0;

    // True net worth: everything owned minus everything owed. Note that loan
    // proceeds are not credited to cash (what they bought is out of scope), so
    // taking on debt shows as a net-worth dip that repayment gradually closes.
    const netWorthTotal = cash + investmentsTotal - loansTotal;

    // If savings just got depleted, this is an extremum point
    const isExtremumPoint = !previousSavingsDepleted && savingsDepleted;

    // Calculate safety target
    const safetyTargetBase = safetyForMonth(state, m);
    const safetyTarget = indexAmountNominal(safetyTargetBase, inflFactor);

    // Prepare values for plotting
    let incomePlot = income;
    let expensePlot = expense;
    let loansPlot = loansTotal;
    let investPlot = investmentsTotal;
    let netPlot = netWorthTotal;
    let safetyPlot = safetyTarget;
    let cashFlowPlot = netCashflow;
    let debtServicePlot = debtService;

    // Apply real vs nominal conversion
    if (state.inflation.display.seriesMode === 'real') {
      incomePlot = deflateToReal(incomePlot, inflFactor);
      expensePlot = deflateToReal(expensePlot, inflFactor);
      loansPlot = deflateToReal(loansPlot, inflFactor);
      investPlot = deflateToReal(investPlot, inflFactor);
      netPlot = deflateToReal(netPlot, inflFactor);
      safetyPlot = deflateToReal(safetyPlot, inflFactor);
      cashFlowPlot = deflateToReal(cashFlowPlot, inflFactor);
      debtServicePlot = deflateToReal(debtServicePlot, inflFactor);
    }

    points.push({
      m,
      income: incomePlot,
      expense: expensePlot,
      loans: loansPlot,
      invest: investPlot,
      netWorth: netPlot,
      safety: safetyPlot,
      cashFlow: cashFlowPlot,
      debtService: debtServicePlot,
      savingsDepleted: isExtremumPoint,
      wealthWarning,
      investmentWithdrawal:
        state.inflation.display.seriesMode === 'real'
          ? deflateToReal(investmentWithdrawal, inflFactor)
          : investmentWithdrawal,
    });
  }

  return points;
}

function sumActive(
  items: { amount: number; recurrence: Recurrence; category?: string }[],
  m: number,
): number {
  let sum = 0;
  for (const it of items) {
    if (it.recurrence.kind === 'one_time') {
      if (it.recurrence.at.monthIndex === m) sum += it.amount;
    } else {
      const { start, end, everyMonths } = it.recurrence;
      if (
        m >= start.monthIndex &&
        (end?.monthIndex == null || m <= end.monthIndex) &&
        (m - start.monthIndex) % everyMonths === 0
      )
        sum += it.amount;
    }
  }
  return sum;
}

function sumActiveBy(
  items: { amount: number; recurrence: Recurrence; category?: string }[],
  m: number,
  pred: (x: { amount: number; recurrence: Recurrence; category?: string }) => boolean,
): number {
  return sumActive(items.filter(pred), m);
}

/**
 * Growth rate for a specific investment at a given age. Each investment tracks
 * its own rate — using the first fixed rate globally (as before) conflates
 * unrelated investments and produces incorrect totals when rates differ.
 */
function rateForInvestment(inv: Investment, ageYears: number): number {
  if (inv.model.type === 'yearlyTable' && inv.model.yearlyRates) {
    const r = inv.model.yearlyRates[ageYears];
    if (typeof r === 'number') return r;
    // Fall back to closest earlier age with a defined rate
    const keys = Object.keys(inv.model.yearlyRates)
      .map((k) => Number(k))
      .filter((k) => !Number.isNaN(k) && k <= ageYears)
      .sort((a, b) => b - a);
    if (keys.length > 0) return inv.model.yearlyRates[keys[0]!] ?? 0;
    return 0;
  }
  return inv.model.fixedRate ?? 0;
}

/**
 * Remaining balance after `paymentsMade` payments of PMT on a principal P at
 * monthly rate r:  B_k = P * (1 + r)^k - PMT * ((1 + r)^k - 1) / r
 * (simple linear payoff when r = 0). Floors at zero — a loan cannot overshoot
 * into a negative balance.
 */
function amortizedBalance(loan: Loan, paymentsMade: number): number {
  const monthlyRate = loan.interestRate / 12;
  let balance: number;
  if (monthlyRate > 0) {
    const growth = Math.pow(1 + monthlyRate, paymentsMade);
    balance = loan.principal * growth - loan.monthlyPayment * ((growth - 1) / monthlyRate);
  } else {
    balance = loan.principal - loan.monthlyPayment * paymentsMade;
  }
  return Math.max(0, balance);
}

function calculateLoanBalance(state: ComputationInput, m: number): number {
  let totalBalance = 0;

  for (const loan of state.loans) {
    // Check if loan is active at this month
    if (loan.recurrence.kind !== 'recurring') continue;

    const { start, end } = loan.recurrence;
    if (m < start.monthIndex || (end && m > end.monthIndex)) {
      continue; // Loan not active
    }

    totalBalance += amortizedBalance(loan, m - start.monthIndex);
  }

  return totalBalance;
}

/**
 * Total contractual loan payments due in month m. The first payment falls one
 * month after the loan starts (month `start` carries the full principal), and
 * payments stop automatically once the balance hits zero — even if the loan's
 * recurrence window extends further. The final payment is partial: just enough
 * to clear the remaining balance plus its last month of interest.
 */
function loanPaymentsForMonth(state: ComputationInput, m: number): number {
  let total = 0;
  for (const loan of state.loans) {
    if (loan.recurrence.kind !== 'recurring') continue;
    const { start, end } = loan.recurrence;
    if (m <= start.monthIndex || (end && m > end.monthIndex)) continue;

    const prevBalance = amortizedBalance(loan, m - start.monthIndex - 1);
    if (prevBalance <= 0) continue;
    const monthlyRate = loan.interestRate / 12;
    total += Math.min(loan.monthlyPayment, prevBalance * (1 + monthlyRate));
  }
  return total;
}

function safetyForMonth(state: ComputationInput, m: number): number {
  let maxSafetyTarget = 0;

  for (const r of state.safetySavings) {
    const s = r.start.monthIndex;
    const e = r.end?.monthIndex ?? 100 * 12;

    if (m >= s && m <= e) {
      // Calculate current monthly expenses for this month
      const currentExpenses = sumActive(state.expenses, m);

      // Use the higher of rule's monthly expenses or current expenses
      const monthlyExpenses = Math.max(r.monthlyExpenses, currentExpenses);

      // Calculate safety target: months coverage × monthly expenses
      const safetyTarget = r.monthsCoverage * monthlyExpenses;

      // Take the maximum safety target across all active rules
      maxSafetyTarget = Math.max(maxSafetyTarget, safetyTarget);
    }
  }

  return maxSafetyTarget;
}
