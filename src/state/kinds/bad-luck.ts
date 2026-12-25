import { projectPlan } from '../../engine';
import { money } from '../../ui/format';
import { changePay, floorTo } from '../changes';
import {
  param,
  euro,
  ageParam,
  LAST_START,
  needsWork,
  workAge,
  spend,
  receive,
  needsPartner,
  alone,
  monthly,
  span,
  kind,
} from './tools';

/** Bad luck to test. It is never counted in the result. Starting numbers are round illustrations to adjust, not statistics. */
export const BAD_LUCK = {
  job: kind({
    title: 'Lose my job',
    group: 'If things go wrong',
    test: true,
    note: 'Your pay stops and later returns as it was.',
    blocked: needsWork,
    params: (plan, f) => [
      workAge(plan, f),
      param('years', 'Time without pay', 'years', [1, 5, 1], 1),
      euro('benefit', 'Benefits a month', 5000, 50, 0),
    ],
    detail: (v) => `${span(v['years']!)} without pay`,
    apply: (plan, v, id) => {
      const [age, until] = [v['age']!, v['age']! + v['years']!];
      return receive(
        changePay(plan, age, 0, until),
        {
          id: `${id}-benefit`,
          label: 'Unemployment benefit',
          amount: v['benefit']!,
          fromAge: age,
          toAge: until,
        },
        'other',
      );
    },
  }),
  illness: kind({
    title: 'Be ill for a long time',
    group: 'If things go wrong',
    test: true,
    note: 'Sick pay or a benefit replaces part of your pay, and there can be extra costs.',
    blocked: needsWork,
    params: (plan, f) => [
      workAge(plan, f),
      param('years', 'For how long', 'years', [1, 10, 1], 2),
      param('share', 'Pay you still get', 'percent', [0, 95, 5], 50),
      euro('cost', 'Extra cost a month', 3000, 50, 0),
    ],
    detail: (v) => `${span(v['years']!)} on ${v['share']}% of your pay`,
    apply: (plan, v, id) => {
      const [age, until] = [v['age']!, v['age']! + v['years']!];
      return spend(changePay(plan, age, v['share']! / 100, until), {
        id: `${id}-cost`,
        label: 'Costs of illness',
        amount: v['cost']!,
        fromAge: age,
        toAge: until,
      });
    },
  }),
  separate: kind({
    title: 'Separate from my partner',
    group: 'If things go wrong',
    test: true,
    note: 'Their income and the extra spending for two end. The home stays with you here, which is not always so.',
    blocked: needsPartner,
    params: (plan, f) => {
      const start = f.age + 5;
      const at = projectPlan({ ...plan, planningAge: start }).at(-1)!;
      const half = floorTo(Math.max(0, at.spendable) / at.index / 2, 1000);
      return [
        ageParam(f.age + 1, LAST_START - 1, start),
        euro('savings', 'Savings you give up, and other costs', 500_000, 1000, half, {
          follows: true,
        }),
        euro('cost', 'Extra living costs on your own, a month', 3000, 50, 0),
      ];
    },
    detail: (v) => `${money(v['savings']!)} given up`,
    apply: (plan, v, id) => {
      const next = spend(
        alone(plan, v['age']!),
        {
          id: `${id}-savings`,
          label: 'Savings given up',
          amount: v['savings']!,
          fromAge: v['age']!,
        },
        'once',
      );
      return spend(next, {
        id: `${id}-cost`,
        label: 'Living on my own',
        amount: v['cost']!,
        fromAge: v['age']!,
      });
    },
  }),
  widow: kind({
    title: 'Lose my partner',
    group: 'If things go wrong',
    test: true,
    note: 'Their income and the extra spending for two end. Many countries pay a survivor’s pension.',
    blocked: needsPartner,
    params: (_, f) => [
      ageParam(f.age + 1, LAST_START - 1, f.age + 10),
      euro('pension', 'Survivor’s pension or insurance, a month', 4000, 50, 0),
    ],
    detail: (v) => `${monthly(v['pension']!)} for survivors`,
    apply: (plan, v, id) =>
      receive(
        alone(plan, v['age']!),
        {
          id: `${id}-pension`,
          label: 'Survivor’s pension',
          amount: v['pension']!,
          fromAge: v['age']!,
        },
        'other',
      ),
  }),
  care: kind({
    title: 'Need care later',
    group: 'If things go wrong',
    test: true,
    note: 'Extra costs from then until the end of the plan.',
    params: (_, f) => [
      ageParam(Math.max(f.age + 1, 60), LAST_START - 1, 85),
      euro('cost', 'Extra cost a month', 6000, 100, 1000),
    ],
    detail: (v) => `${monthly(v['cost']!)} more`,
    apply: (plan, v, id) =>
      spend(plan, { id: `${id}-care`, label: 'Care', amount: v['cost']!, fromAge: v['age']! }),
  }),
};
