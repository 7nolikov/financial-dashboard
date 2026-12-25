import { isPartner } from '../changes';
import { DEFAULTS } from '../validate';
import { param, euro, ageParam, LAST_START, spend, receive, monthly, span, kind } from './tools';

/** Living with others. Starting numbers are round illustrations to adjust, not statistics. */
export const FAMILY = {
  partner: kind({
    title: 'Live with a partner',
    group: 'Family',
    note: 'From then on the plan counts the money of both. If you already live together, choose your age today. Their state pension counts as 0 until you enter it.',
    blocked: (plan) =>
      plan.incomes.some(isPartner) ? 'A partner is already in your plan by then.' : null,
    params: (_, f) => [
      ageParam(f.age, Math.max(f.age, 80), f.age + 2),
      euro('pay', 'Their take-home pay a month', 8000, 50, 2000),
      euro('cost', 'Extra spending for two, a month', 4000, 50, 800),
      euro('pension', 'Their state pension a month', 4000, 50, 0),
      param('older', 'Their age', 'older', [-20, 20, 1], 0, { more: true }),
      param('stop', 'They stop working at', 'age', [50, 75, 1], DEFAULTS.retirementAge, {
        more: true,
      }),
      euro('savings', 'Savings they bring', 300_000, 5000, 0, { more: true }),
    ],
    detail: (v) => `${monthly(v['pay']!)} of pay`,
    apply: (plan, v, id) => {
      const from = v['age']!;
      const mine = (theirs: number) => theirs - v['older']!;
      let next = receive(
        plan,
        {
          id: `${id}-pay`,
          label: 'Partner’s pay',
          amount: v['pay']!,
          fromAge: from,
          toAge: mine(v['stop']!),
        },
        'other',
      );
      next = receive(
        next,
        {
          id: `${id}-pension`,
          label: 'Partner’s state pension',
          amount: v['pension']!,
          fromAge: Math.max(from, mine(DEFAULTS.pensionAge)),
        },
        'other',
      );
      next = receive(
        next,
        { id: `${id}-savings`, label: 'Savings brought in', amount: v['savings']!, fromAge: from },
        'other',
        'once',
      );
      return spend(next, {
        id: `${id}-cost`,
        label: 'Living costs for two',
        amount: v['cost']!,
        fromAge: from,
      });
    },
  }),
  child: kind({
    title: 'Have a child',
    group: 'Family',
    note: 'Enter what a child costs you after child benefit. For lower pay during leave, add “Take time off work”.',
    blocked: (_, f) => (f.age >= 60 ? 'Use “Support a relative” instead.' : null),
    params: (_, f) => [
      ageParam(f.age + 1, 60),
      euro('cost', 'Extra cost a month', 2500, 50, 500),
      euro('early', 'More in the first 3 years', 2500, 50, 0, { more: true }),
      param('years', 'Years you pay for', 'years', [16, 30, 1], 18, { more: true }),
    ],
    detail: (v) => `${monthly(v['cost']!)} for ${span(v['years']!)}`,
    apply: (plan, v, id) => {
      const from = v['age']!;
      const next = spend(plan, {
        id: `${id}-child`,
        label: 'Child',
        amount: v['cost']!,
        fromAge: from,
        toAge: from + v['years']!,
      });
      return spend(next, {
        id: `${id}-early`,
        label: 'Small child',
        amount: v['early']!,
        fromAge: from,
        toAge: from + 3,
      });
    },
  }),
  support: kind({
    title: 'Support a relative',
    group: 'Family',
    note: 'Regular help for a parent, a grown-up child or someone else.',
    params: (_, f) => [
      ageParam(f.age + 1, LAST_START - 1),
      euro('cost', 'Cost a month', 3000, 50, 300),
      param('years', 'For how long', 'years', [1, 30, 1], 5),
    ],
    detail: (v) => `${monthly(v['cost']!)} for ${span(v['years']!)}`,
    apply: (plan, v, id) =>
      spend(plan, {
        id: `${id}-support`,
        label: 'Support for a relative',
        amount: v['cost']!,
        fromAge: v['age']!,
        toAge: v['age']! + v['years']!,
      }),
  }),
};
