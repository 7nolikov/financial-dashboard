import { changePay, clamp, stopWorkingAt } from '../changes';
import { LIMITS } from '../validate';
import {
  param,
  euro,
  ageParam,
  hasLateWork,
  NO_WORK,
  ahead,
  needsWork,
  workAge,
  spend,
  receive,
  payAt,
  lessPension,
  monthly,
  span,
  kind,
} from './tools';

/** Pay, and the end of it. Starting numbers are round illustrations to adjust, not statistics. */
export const WORK = {
  newjob: kind({
    title: 'Change job or career',
    group: 'Work',
    note: 'From then until you stop working. It replaces the pay you have by then, including yearly extras.',
    blocked: (plan, f) => (ahead(plan, f) ? null : 'You stop working before that.'),
    params: (plan, f) => [
      workAge(plan, f),
      euro(
        'pay',
        'Take-home pay then, a month',
        15_000,
        50,
        Math.ceil(((payAt(plan, f.age + 1) || 1800) * 1.1) / 50) * 50,
      ),
    ],
    detail: (v) => monthly(v['pay']!),
    apply: (plan, v, id) =>
      receive(
        changePay(plan, v['age']!, 0),
        { id: `${id}-pay`, label: 'Pay from the new job', amount: v['pay']!, fromAge: v['age']! },
        'employment',
      ),
  }),
  business: kind({
    title: 'Start a business',
    group: 'Work',
    note: 'Your pay stops, and the first years bring in less. Enter what you take home after costs and tax.',
    blocked: (plan, f) => (ahead(plan, f) ? null : 'You stop working before that.'),
    params: (plan, f) => [
      workAge(plan, f),
      euro('cost', 'Money you put in', 300_000, 1000, 10_000),
      param('years', 'Years until it pays well', 'years', [1, 8, 1], 2),
      euro('early', 'What you take home until then, a month', 8000, 50, 500),
      euro(
        'pay',
        'And after that, a month',
        15_000,
        50,
        Math.ceil((payAt(plan, f.age + 1) || 2000) / 50) * 50,
      ),
    ],
    detail: (v) => `${span(v['years']!)} on ${monthly(v['early']!)}`,
    apply: (plan, v, id) => {
      const [age, later] = [v['age']!, v['age']! + v['years']!];
      let next = changePay(plan, age, 0);
      next = spend(
        next,
        {
          id: `${id}-cost`,
          label: 'Money for the business',
          amount: v['cost']!,
          fromAge: age,
        },
        'once',
      );
      next = receive(
        next,
        {
          id: `${id}-early`,
          label: 'First years of the business',
          amount: v['early']!,
          fromAge: age,
          toAge: later,
        },
        'employment',
      );
      return later >= plan.retirementAge
        ? next
        : receive(
            next,
            {
              id: `${id}-pay`,
              label: 'Income from the business',
              amount: v['pay']!,
              fromAge: later,
            },
            'employment',
          );
    },
  }),
  break: kind({
    title: 'Take time off work',
    group: 'Work',
    note: 'Parental leave, study, care for someone, or a long break. Your pay then returns. Counts a state pension about 2.5% lower for each year; some countries credit parental leave.',
    blocked: needsWork,
    params: (plan, f) => [
      workAge(plan, f),
      param('years', 'For how long', 'years', [1, 10, 1], 1),
      euro('benefit', 'Money you still get, a month', 5000, 50, 0),
      euro('cost', 'Cost of a course or trip', 100_000, 1000, 0, { more: true }),
    ],
    detail: (v) => `${span(v['years']!)} on ${monthly(v['benefit']!)}`,
    apply: (plan, v, id, f) => {
      const [age, until] = [v['age']!, v['age']! + v['years']!];
      const next = spend(
        lessPension(changePay(plan, age, 0, until), v['years']!, f),
        { id: `${id}-cost`, label: 'Course or trip', amount: v['cost']!, fromAge: age },
        'once',
      );
      return receive(
        next,
        {
          id: `${id}-benefit`,
          label: 'Money during time off',
          amount: v['benefit']!,
          fromAge: age,
          toAge: until,
        },
        'other',
      );
    },
  }),
  'part-time': kind({
    title: 'Work part-time',
    group: 'Work',
    note: 'Counts a state pension that is lower in proportion. Your pension office knows the real amount.',
    blocked: needsWork,
    params: (plan, f) => [
      workAge(plan, f, Math.max(f.age + 1, 60)),
      param('until', 'Until age', 'age', [f.age + 2, plan.retirementAge, 1], plan.retirementAge, {
        follows: true,
      }),
      param('share', 'Pay you keep', 'percent', [10, 95, 5], 60),
    ],
    detail: (v) => `${v['share']}% of your pay`,
    apply: (plan, v, _, f) => {
      const [age, share] = [v['age']!, v['share']! / 100];
      const until = Math.max(age + 1, v['until']!);
      return lessPension(changePay(plan, age, share, until), (until - age) * (1 - share), f);
    },
  }),
  retire: kind({
    title: 'Stop working earlier or later',
    group: 'Work',
    note: 'Stopping earlier counts a state pension about 2.5% lower for each year. Working longer leaves it the same.',
    blocked: (plan, f) => (f.working || f.jobAhead || hasLateWork(plan) ? null : NO_WORK),
    params: (plan, f) => [
      ageParam(
        clamp(f.age + 1, LIMITS.retirement.min, LIMITS.retirement.max),
        LIMITS.retirement.max,
        plan.retirementAge - 3,
        'You stop working at',
      ),
    ],
    detail: () => 'the end of your pay',
    apply: (plan, v) => stopWorkingAt(plan, v['age']!),
  }),
};
