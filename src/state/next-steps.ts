import { monthsBetween, outlook, type Evaluation, type Plan } from '../engine';
import { duration, money, monthName, percent } from '../ui/format';
import { NO_TRIAL, facts, findWays, gentlest, type Trial } from './trial';

/**
 * What deserves attention, most urgent first (ADR-0005). A monthly deficit comes
 * before a buffer, a buffer before expensive debt, and all of them before old age.
 */
export type NextStep = {
  id: string;
  title: string;
  text: string;
  action: { label: string; to: string; trial?: Trial };
};

/** Debt above this rate costs more than careful investing can be expected to bring. */
export const EXPENSIVE = 0.08;
const STALE_MONTHS = 6;

export function nextSteps(plan: Plan, evaluation: Evaluation, today: string): NextStep[] {
  const { results } = evaluation.expected;
  const f = facts(plan);
  const state = outlook(plan, evaluation);
  const steps: NextStep[] = [];
  const whatIf = (label: string, levers: Partial<Trial> = {}) => ({
    label,
    to: '/what-if',
    trial: { ...NO_TRIAL, ...levers },
  });

  if (monthsBetween(plan.asOf, today) > STALE_MONTHS) {
    steps.push({
      id: 'check-in',
      title: 'Time for a check-in',
      text: `Your numbers are from ${monthName(plan.asOf)}. Update them and see how far you have come.`,
      action: { label: 'Check in', to: '/plan/balances' },
    });
  }
  if (state === 'unknown') {
    steps.push({
      id: 'spending',
      title: 'Add what you spend',
      text: 'Without spending there is nothing to compare your money with.',
      action: { label: 'Add spending', to: '/plan/expenses/new' },
    });
    return steps;
  }

  const deficit = -results.monthlyMargin;
  if (f.working && deficit >= 1) {
    const cut = Math.ceil(deficit / 10) * 10;
    steps.push({
      id: 'deficit',
      title: `Stop losing ${money(deficit)} a month`,
      text: 'More goes out than comes in. Fix this first: everything else builds on it.',
      action: whatIf('Try it out', cut <= f.everyday / 2 ? { spend: -cut } : {}),
    });
  }

  const buffer = results.bufferMonths;
  const firstYear = evaluation.expected.points.slice(1, 13);
  const outgoings =
    firstYear.reduce((s, p) => s + (p.expenses - p.oneOffExpenses + p.debtPayments) / p.index, 0) /
    Math.max(1, firstYear.length);
  const bufferStep = (months: number): NextStep => {
    const missing = Math.ceil((outgoings * months - plan.cash) / 10) * 10;
    const wait = f.room >= 10 ? Math.ceil(missing / f.room) : null;
    return {
      id: 'buffer',
      title: `Put ${money(missing)} more in your buffer`,
      text:
        `That makes ${months} month${months === 1 ? '' : 's'} of spending in cash for surprises.` +
        (wait !== null && wait <= 60
          ? ` With what is left each month it takes about ${duration(wait)}.`
          : ''),
      action: whatIf('See how to free up money'),
    };
  };
  if (buffer !== null && buffer < 1) steps.push(bufferStep(1));

  const costly = plan.debts
    .filter((d) => d.startAge === undefined && d.rate >= EXPENSIVE)
    .sort((a, b) => b.rate - a.rate)[0];
  if (costly) {
    steps.push({
      id: 'debt',
      title: `Pay off “${costly.label}” early`,
      text: `It costs ${percent(costly.rate)} a year, about ${money((costly.balance * costly.rate) / 12)} a month in interest now. Try a higher payment.`,
      action: { label: 'Change the payment', to: `/plan/debts/${encodeURIComponent(costly.id)}` },
    });
  }
  if (buffer !== null && buffer >= 1 && buffer < plan.bufferTarget) {
    steps.push(bufferStep(plan.bufferTarget));
  }

  if (!plan.incomes.some((i) => i.kind === 'pension' && i.amount > 0)) {
    steps.push({
      id: 'pension',
      title: 'Find out your state pension',
      text: 'It counts as €0 now, so the result looks worse than it probably is. Your national pension statement shows it.',
      action: { label: 'Add my state pension', to: '/plan/incomes/new-pension' },
    });
  }

  if (state === 'short' || state === 'nearly' || state === 'tight') {
    const best = gentlest(findWays(plan).ways);
    const goal =
      state === 'tight'
        ? `Then it also lasts to ${plan.planningAge} in the cautious case.`
        : `Then money lasts to ${plan.planningAge} if things go as expected.`;
    steps.push({
      id: 'gap',
      title: state === 'tight' ? 'Make it safer' : 'Close the gap',
      text: best
        ? `One way: ${best.title.charAt(0).toLowerCase()}${best.title.slice(1)}. ${goal}`
        : 'No single change is enough, but several together can be. See what each one does.',
      action: best ? whatIf('Try this', best.levers) : whatIf('See what helps'),
    });
  } else {
    steps.push({
      id: 'room',
      title: 'You have room',
      text: 'Your plan holds even in the cautious case. See what you could afford, or test it against a surprise.',
      action: whatIf('See how much'),
    });
  }
  return steps;
}
