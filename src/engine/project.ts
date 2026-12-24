import { eventMonth, monthsBetween } from './dates';
import type { Debt, Expense, Income, MonthPoint, Plan } from './types';

const monthlyGrowth = (yearly: number) => Math.pow(1 + yearly, 1 / 12) - 1;

type ActiveFlow = Expense | Income;

/** Euro amount due in the month a person is `age` months old, before indexing. */
function amountDue(flow: ActiveFlow, age: number, firstAge: number): number {
  if (flow.frequency === 'once') {
    return flow.fromAge !== undefined && age === eventMonth(flow.fromAge, firstAge)
      ? flow.amount
      : 0;
  }
  if (flow.fromAge !== undefined && age < flow.fromAge * 12) return 0;
  if (flow.toAge !== undefined && age >= flow.toAge * 12) return 0;
  if (flow.frequency === 'monthly') return flow.amount;
  // Yearly amounts fall in the last month of each year they run.
  const anchor = Math.max(firstAge, (flow.fromAge ?? 0) * 12);
  return (age - anchor) % 12 === 11 ? flow.amount : 0;
}

type RunningDebt = Debt & { owed: number; due: number; started: boolean; startsAt: number | null };

/**
 * Projects a plan month by month until the planning age. The step order below
 * is the one fixed in ADR-0003; changing it changes every result.
 */
export function projectPlan(plan: Plan): MonthPoint[] {
  const firstAge = monthsBetween(plan.birthDate, plan.asOf);
  const retirement = plan.retirementAge * 12;
  const months = Math.max(1, plan.planningAge * 12 - firstAge);

  let cash = plan.cash;
  const investments = plan.investments.map((i) => ({
    ...i,
    value: i.balance,
    growth: monthlyGrowth(i.rate),
  }));
  const debts: RunningDebt[] = plan.debts.map((d) => {
    const startsAt = d.startAge === undefined ? null : eventMonth(d.startAge, firstAge);
    const started = startsAt === null;
    return { ...d, owed: started ? d.balance : 0, due: d.payment, started, startsAt };
  });
  const home = plan.home;
  const homeGrowth = monthlyGrowth(home?.growth ?? plan.inflation);
  const cashGrowth = monthlyGrowth(plan.cashRate);
  const priceGrowth = monthlyGrowth(plan.inflation);
  const buyMonth = home?.buyAge === undefined ? null : eventMonth(home.buyAge, firstAge);
  const sellMonth = home?.sellAge === undefined ? null : eventMonth(home.sellAge, firstAge);
  const soldBefore = home?.sellAge !== undefined && sellMonth === null;
  let homeValue = home && !soldBefore ? home.value : 0;
  let homeOwned = homeValue > 0 && buyMonth === null;

  const snapshot = (t: number, ageMonths: number, index: number) => {
    let accessible = 0;
    let locked = 0;
    for (const i of investments) {
      if (isAccessible(i.availableFromAge, ageMonths)) accessible += i.value;
      else locked += i.value;
    }
    const debt = debts.reduce((sum, d) => sum + d.owed, 0);
    const ownedHome = homeOwned ? homeValue : 0;
    return {
      t,
      ageMonths,
      index,
      cash,
      accessible,
      locked,
      home: ownedHome,
      debt,
      spendable: cash + accessible,
      netWorth: cash + accessible + locked + ownedHome - debt,
    };
  };

  const points: MonthPoint[] = [{ ...snapshot(0, firstAge, 1), ...NO_FLOWS }];

  for (let t = 1; t <= months; t++) {
    // Month t begins at age firstAge + t − 1; rules use that age.
    const age = firstAge + t - 1;
    const index = Math.pow(1 + plan.inflation, t / 12);
    const flows = { ...NO_FLOWS };

    // 1. Growth on opening balances.
    for (const i of investments) i.value *= 1 + i.growth;
    if (cash > 0) flows.interest = cash * cashGrowth;
    // What is missing keeps its value: otherwise inflation would shrink the gap.
    else flows.shortfallGrowth = -cash * priceGrowth;
    homeValue *= 1 + homeGrowth;

    // 2. Income.
    for (const flow of plan.incomes) {
      if (flow.kind === 'employment' && age >= retirement) continue;
      const amount = amountDue(flow, age, firstAge) * (flow.fixed ? 1 : index);
      flows.income += amount;
      if (flow.frequency === 'once') flows.oneOffIncome += amount;
    }

    // 3. Expenses and debt payments.
    for (const flow of plan.expenses) {
      const amount = amountDue(flow, age, firstAge) * (flow.fixed ? 1 : index);
      flows.expenses += amount;
      if (flow.frequency === 'once') flows.oneOffExpenses += amount;
    }
    for (const d of debts) {
      if (!d.started || d.owed <= 0) continue;
      const withInterest = d.owed * (1 + d.rate / 12);
      const paid = Math.min(d.due, withInterest);
      d.owed = withInterest - paid;
      flows.debtPayments += paid;
    }
    cash +=
      flows.interest + flows.income - flows.shortfallGrowth - flows.expenses - flows.debtPayments;

    // 4. One-off events: loan, purchase, sale.
    for (const d of debts) {
      if (d.started || age !== d.startsAt) continue;
      // Entered in today's euros; fixed in nominal terms once signed.
      d.started = true;
      d.owed = d.balance * index;
      d.due = d.payment * index;
      flows.loanProceeds += d.owed;
    }
    if (home && !homeOwned && homeValue > 0 && age === buyMonth) {
      homeOwned = true;
      flows.homePurchase = homeValue;
    }
    if (home && homeOwned && age === sellMonth) {
      flows.homeSale = homeValue;
      const linked = debts.find((d) => d.id === home.debtId);
      if (linked) {
        flows.debtRepaidFromSale = Math.min(linked.owed, homeValue);
        linked.owed -= flows.debtRepaidFromSale;
      }
      homeOwned = false;
      homeValue = 0;
    }
    cash += flows.loanProceeds + flows.homeSale - flows.homePurchase - flows.debtRepaidFromSale;

    // 5. Saving, only from cash that is actually there.
    const planned = investments.map((i) => {
      const from = (i.contributeFromAge ?? 0) * 12;
      const to = i.contributeToAge !== undefined ? i.contributeToAge * 12 : retirement;
      return age >= from && age < to ? i.contribution * index : 0;
    });
    flows.plannedContributions = planned.reduce((a, b) => a + b, 0);
    if (flows.plannedContributions > 0 && cash > 0) {
      const share = Math.min(1, cash / flows.plannedContributions);
      investments.forEach((i, n) => (i.value += planned[n]! * share));
      flows.contributions = flows.plannedContributions * share;
      cash -= flows.contributions;
    }

    // 6. Cover a deficit from accessible investments, and no more than that.
    if (cash < 0) {
      const usable = investments.filter((i) => isAccessible(i.availableFromAge, age));
      const available = usable.reduce((sum, i) => sum + i.value, 0);
      if (available > 0) {
        flows.withdrawals = Math.min(-cash, available);
        const keep = 1 - flows.withdrawals / available;
        for (const i of usable) i.value *= keep;
        cash += flows.withdrawals;
      }
    }

    // 7. Anything still negative stays as an uncovered shortfall.
    points.push({ ...snapshot(t, age + 1, index), ...flows });
  }
  return points;
}

const isAccessible = (fromAge: number | undefined, ageMonths: number) =>
  fromAge === undefined || ageMonths >= fromAge * 12;

const NO_FLOWS = {
  interest: 0,
  shortfallGrowth: 0,
  income: 0,
  expenses: 0,
  oneOffIncome: 0,
  oneOffExpenses: 0,
  debtPayments: 0,
  debtRepaidFromSale: 0,
  plannedContributions: 0,
  contributions: 0,
  withdrawals: 0,
  loanProceeds: 0,
  homeSale: 0,
  homePurchase: 0,
};
