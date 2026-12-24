import { monthsBetween, outlook, type Evaluation, type Plan } from '../engine';
import { duration, money, monthName, percent, years } from '../ui/format';
import {
  shortAt as shortAtAge,
  applyTrial,
  NO_TRIAL,
  facts,
  findWays,
  gentlest,
  leverLimits,
  type Trial,
} from './trial';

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

const floor10 = (n: number) => Math.max(0, Math.floor(n / 10) * 10);
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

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

  const { deficit } = f;
  if (f.working && deficit >= 1) {
    const cut = Math.ceil(deficit / 10) * 10;
    steps.push({
      id: 'deficit',
      title: `Stop losing ${money(deficit)} a month`,
      text: 'More goes out than comes in. Fix this first: everything else builds on it.',
      action: whatIf('Try it out', cut <= f.everyday / 2 ? { spend: -cut } : {}),
    });
  }

  const { ways } = state === 'holds' ? { ways: [] } : findWays(plan);
  const best = gentlest(ways, f.everyday);
  const shortAt = results.shortfalls[0]?.startAgeMonths;
  const lastFor = shortAt === undefined ? null : shortAt - results.ageMonths;
  if (f.betweenJobs && deficit >= 1) {
    const job = ways.find((w) => w.id === 'earn' && w.shortAt === null);
    const cover = Math.min(4000, Math.ceil(f.out / 50) * 50);
    const whole = job?.levers.earn ?? 0;
    // A benefit usually ends with a job, so what both would do together is no promise.
    const promise = whole > cover && f.otherIncome === 0;
    steps.push({
      id: 'work',
      title:
        lastFor === null
          ? `You use ${money(deficit)} of savings a month`
          : `Your savings last ${lastFor < 1 ? 'less than a month' : `about ${duration(lastFor)}`}`,
      text:
        'You have no pay now. Check which benefits you can claim and add them as income. ' +
        `A job that pays about ${money(cover)} a month after tax would cover your spending` +
        (promise ? `, and about ${money(whole)} would carry you to ${plan.planningAge}.` : '.'),
      action: whatIf('See what a job changes', { earn: cover }),
    });
  }
  // With savings for years to come, living on them is the plan and not a problem.
  const pensionAhead = plan.incomes.some(
    (i) => i.kind === 'pension' && (i.fromAge ?? 0) * 12 > results.ageMonths,
  );
  if (f.retired && !pensionAhead && deficit >= 1 && lastFor !== null && lastFor < 60) {
    steps.push({
      id: 'claim',
      title: `You use ${money(deficit)} of savings a month`,
      text: `They last ${lastFor < 1 ? 'less than a month' : `about ${duration(lastFor)}`}. First check whether you can claim a top-up for a low pension, or help with rent and heating.`,
      action: whatIf('See what extra income changes', {
        earn: Math.min(1000, Math.ceil(deficit / 10) * 10),
      }),
    });
  }

  const bufferStep = (months: number): NextStep => {
    const missing = Math.ceil((f.out * months - plan.cash) / 10) * 10;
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
  // Someone who lives on savings cannot fill a buffer at the same time.
  const buffer =
    (f.working && !f.stopsSoon) || results.monthlyMargin > -1 ? results.bufferMonths : null;
  if (buffer !== null && buffer < 1) steps.push(bufferStep(1));

  const costly = f.costliest;
  if (costly && costly.rate >= EXPENSIVE) {
    const cost = `It costs ${percent(costly.rate)} a year, about ${money((costly.balance * costly.rate) / 12)} a month in interest now.`;
    const extra = floor10(Math.min(f.room, costly.balance));
    const { clearDebt } = leverLimits(plan, NO_TRIAL);
    // Cash is worth more than saved interest to someone who is about to run out of it.
    const start = lastFor === null ? Infinity : results.ageMonths + lastFor;
    const helps = (levers: Partial<Trial>) =>
      (shortAtAge(applyTrial(plan, { ...NO_TRIAL, ...levers }), false) ?? Infinity) >= start;
    if (clearDebt > 0 && helps({ clearDebt: true })) {
      steps.push({
        id: 'debt',
        title: `Repay ${clearDebt >= costly.balance ? '' : `${money(clearDebt)} of `}“${costly.label}” from savings`,
        text: `${cost} Your cash earns ${percent(plan.cashRate)}, and you would keep your ${plan.bufferTarget}-month buffer. Ask first whether early repayment has a fee.`,
        action: whatIf('Try it out', { clearDebt: true }),
      });
    } else if (f.working && extra >= 10 && helps({ payDebt: extra })) {
      steps.push({
        id: 'debt',
        title: `Pay more on “${costly.label}”`,
        text: `${cost} You have ${money(extra)} left each month that could go to it. Ask first whether early repayment has a fee.`,
        action: whatIf('Try it out', { payDebt: extra }),
      });
    } else {
      steps.push({
        id: 'debt',
        title: `Make “${costly.label}” cheaper`,
        text: `${cost} Paying it off faster would leave you short of cash, so ask for a lower rate or free debt advice.`,
        action: { label: 'See this debt', to: `/plan/debts/${encodeURIComponent(costly.id)}` },
      });
    }
  }
  if (buffer !== null && buffer >= 1 && buffer < plan.bufferTarget) {
    steps.push(bufferStep(plan.bufferTarget));
  }

  if (state !== 'holds' && !plan.incomes.some((i) => i.kind === 'pension' && i.amount > 0)) {
    steps.push({
      id: 'pension',
      title: 'Find out your state pension',
      text: 'It counts as €0 now, so the result looks worse than it probably is. Your national pension statement shows it.',
      action: { label: 'Add my state pension', to: '/plan/incomes/new-pension' },
    });
  }

  if (state === 'short' || state === 'nearly' || state === 'tight') {
    const goal =
      state === 'tight'
        ? `Then it also lasts to ${plan.planningAge} in the cautious case.`
        : `Then money lasts to ${plan.planningAge} if things go as expected.`;
    // Said as a fact beside the suggestion, not as the suggestion.
    const idle = ways.some((w) => w.id === 'cash' && w.shortAt === null)
      ? ` Also good to know: ${money(f.spareCash)} above your buffer sits in cash at ${percent(plan.cashRate)}, which buys less each year as prices rise.`
      : '';
    const most = ways.find((w) => w.id === 'together');
    steps.push({
      id: 'gap',
      title: state === 'tight' ? 'Make it safer' : 'Close the gap',
      text: best
        ? `${best.id === 'together' ? 'No single change is enough, but together they are' : 'One way'}: ${lower(best.title)}. ${goal}${idle}`
        : most?.shortAt
          ? `Even large changes together last only until ${years(most.shortAt)}. Every step still helps: see what each one does.`
          : 'Changes like spending less do not close this gap alone. Look for income you have not entered, such as benefits, a pension or a partner’s share.',
      action: best ? whatIf('Try this', best.levers) : whatIf('See what helps', most?.levers),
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
