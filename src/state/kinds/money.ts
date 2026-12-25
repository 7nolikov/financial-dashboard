import { money } from '../../ui/format';
import { euro, ageParam, LAST_START, spend, receive, kind } from './tools';

/** A large sum, once. Starting numbers are round illustrations to adjust, not statistics. */
export const MONEY = {
  cost: kind({
    title: 'Pay a big one-time cost',
    group: 'Money',
    note: 'A car, a renovation, a wedding, a course.',
    params: (_, f) => [
      ageParam(f.age + 1, LAST_START - 1),
      euro('cost', "Cost, in today's money", 200_000, 1000, 10_000),
    ],
    detail: (v) => money(v['cost']!),
    apply: (plan, v, id) =>
      spend(
        plan,
        { id: `${id}-cost`, label: 'Big one-time cost', amount: v['cost']!, fromAge: v['age']! },
        'once',
      ),
  }),
  gift: kind({
    title: 'Receive an inheritance or gift',
    group: 'Money',
    note: 'Enter what is left after tax. Count only on what is certain.',
    params: (_, f) => [
      ageParam(f.age + 1, LAST_START - 1),
      euro('amount', "Amount, in today's money", 1_000_000, 5000, 20_000),
    ],
    detail: (v) => money(v['amount']!),
    apply: (plan, v, id) =>
      receive(
        plan,
        {
          id: `${id}-gift`,
          label: 'Inheritance or gift',
          amount: v['amount']!,
          fromAge: v['age']!,
        },
        'other',
        'once',
      ),
  }),
};
