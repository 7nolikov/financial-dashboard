import { type Plan } from '../../engine';
import { money } from '../../ui/format';
import { cents, floorTo } from '../changes';
import {
  param,
  euro,
  ageParam,
  LAST_START,
  spend,
  endAt,
  isRent,
  spendLessFrom,
  isHousing,
  isUpkeep,
  loanPayment,
  monthly,
  kind,
} from './tools';

/** Where someone lives. Starting numbers are round illustrations to adjust, not statistics. */
export const HOME = {
  home: kind({
    title: 'Buy a home',
    group: 'Home',
    note: 'What savings do not pay is borrowed. Fees and upkeep differ a lot between countries, so check yours.',
    blocked: (plan) => (plan.home ? 'This works out one home, and your plan has one.' : null),
    params: (plan, f) => {
      // Without an entry called "Rent", a third of everyday spending is a place to start.
      const rent = plan.expenses.find(isRent)?.amount ?? f.everyday / 3;
      return [
        ageParam(f.age + 1, 85, f.age + 3),
        euro('price', "Price, in today's money", 1_000_000, 10_000, 200_000),
        euro('deposit', 'Paid from savings', 500_000, 5000, 40_000),
        euro(
          'rent',
          'Rent that stops, a month',
          Math.max(100, floorTo(f.everyday, 50)),
          50,
          floorTo(rent, 50),
          { follows: true },
        ),
        param('fees', 'Taxes and fees, share of the price', 'percent', [0, 20, 1], 8),
        param('upkeep', 'Upkeep a year, share of the price', 'percent', [0, 4, 0.5], 1, {
          more: true,
        }),
        param('rate', 'Interest on the loan', 'percent', [0, 10, 0.25], 3.5, { more: true }),
        param('years', 'Years to repay it', 'years', [5, 40, 1], 25, { more: true }),
      ];
    },
    detail: (v) => `${money(v['price']!)}, ${money(v['deposit']!)} from savings`,
    apply: (plan, v, id) => {
      const [age, price] = [v['age']!, v['price']!];
      if (price === 0) return plan;
      const loan = Math.max(0, price - v['deposit']!);
      const debtId = `${id}-mortgage`;
      let next: Plan = { ...plan, expenses: endAt(plan.expenses, isHousing, age) };
      next = spendLessFrom(next, age, v['rent']!, `${id}-rent`, 'Rent until you buy');
      next = spend(
        next,
        {
          id: `${id}-fees`,
          label: 'Taxes and fees for the home',
          amount: cents((price * v['fees']!) / 100),
          fromAge: age,
        },
        'once',
      );
      next = spend(next, {
        id: `${id}-upkeep`,
        label: 'Upkeep of the home',
        amount: cents((price * v['upkeep']!) / 100 / 12),
        fromAge: age,
      });
      if (loan > 0) {
        const rate = v['rate']! / 100;
        const debt = {
          id: debtId,
          label: 'Mortgage',
          balance: loan,
          rate,
          payment: cents(loanPayment(loan, rate, v['years']!)),
          startAge: age,
        };
        next = { ...next, debts: [...next.debts, debt] };
      }
      return { ...next, home: { value: price, buyAge: age, ...(loan > 0 ? { debtId } : {}) } };
    },
  }),
  move: kind({
    title: 'Move house',
    group: 'Home',
    note: 'To a cheaper or a dearer place, also in another town or country.',
    params: (_, f) => [
      ageParam(f.age + 1, LAST_START - 1),
      param(
        'change',
        'Living costs change by, a month',
        'change',
        [-Math.min(2000, floorTo(f.everyday, 50)), 2000, 50],
        -200,
      ),
      euro('cost', 'Cost of moving', 30_000, 500, 2000),
    ],
    detail: (v) =>
      `${money(Math.abs(v['change']!))} a month ${v['change']! < 0 ? 'cheaper' : 'dearer'}`,
    apply: (plan, v, id) => {
      const [age, change] = [v['age']!, v['change']!];
      const next = spend(
        plan,
        { id: `${id}-cost`, label: 'Moving house', amount: v['cost']!, fromAge: age },
        'once',
      );
      return change < 0
        ? spendLessFrom(next, age, -change, `${id}-before`, 'Dearer place until you move')
        : spend(next, {
            id: `${id}-housing`,
            label: 'Dearer place to live',
            amount: change,
            fromAge: age,
          });
    },
  }),
  sell: kind({
    title: 'Sell the home',
    group: 'Home',
    note: 'The loan on it is repaid first. A new home you pay for in full is a cost here and is not counted in net worth.',
    blocked: (plan) =>
      !plan.home
        ? 'There is no home in your plan by then.'
        : plan.home.sellAge !== undefined
          ? 'The home is already sold in your plan.'
          : null,
    params: (plan, f) => [
      ageParam(Math.max(f.age, plan.home?.buyAge ?? 0) + 1, LAST_START - 1, 70),
      euro('price', 'Price of the next home, 0 to rent', 1_000_000, 10_000, 0),
      euro('rent', 'Rent afterwards, a month', 4000, 50, 700),
      param('fees', 'Cost of selling, share of the value', 'percent', [0, 15, 1], 5, {
        more: true,
      }),
    ],
    detail: (v) =>
      v['price']! > 0 ? `next home ${money(v['price']!)}` : `then ${monthly(v['rent']!)} of rent`,
    apply: (plan, v, id) => {
      const [age, home] = [v['age']!, plan.home!];
      let next: Plan = {
        ...plan,
        home: { ...home, sellAge: age },
        expenses: endAt(plan.expenses, isUpkeep, age),
      };
      next = spend(
        next,
        {
          id: `${id}-cost`,
          label: v['price']! > 0 ? 'Next home and selling costs' : 'Selling costs',
          amount: cents(v['price']! + (home.value * v['fees']!) / 100),
          fromAge: age,
        },
        'once',
      );
      return spend(next, {
        id: `${id}-housing`,
        label: 'Rent after selling',
        amount: v['rent']!,
        fromAge: age,
      });
    },
  }),
};
