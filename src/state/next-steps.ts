import { evaluate, monthsBetween, outlook, type Evaluation, type Plan } from '../engine';
import { duration, money, monthName, percent, years } from '../ui/format';
import {
  shortAt as shortAtAge,
  applyTrial,
  NO_TRIAL,
  facts,
  findWays,
  gentlest,
  leverLimits,
  REALISTIC,
  payoff,
  type Trial,
} from './trial';

import { fitOf, shortageText, wayOut } from './fit';
import { applyLife, describeKind, type Path } from './life';
import { alreadyDecided, asThingsAre, pending } from './decisions';
import { standing } from './range';
import type { Decision } from './validate';

/**
 * What deserves attention, most urgent first (ADR-0005). A monthly deficit comes
 * before a buffer, a buffer before expensive debt, and all of them before old age.
 */
export type NextStep = {
  id: string;
  title: string;
  text: string;
  /** How things stand, when there is nothing that has to be done. */
  status?: true;
  action?: {
    label: string;
    to?: string;
    trial?: Trial;
    /** Pressing the button is the decision; nothing in the plan has to change. */
    decide?: Decision;
  };
  /** For something that cannot be done on the spot. */
  later?: { label: string; decide: Decision };
};

/** Without one it counts as 0, which says more about the entry than about the person. */
export const hasPension = (plan: Plan) =>
  plan.incomes.some((i) => i.kind === 'pension' && i.amount > 0);
const isFine = (plan: Plan, path: Path) => {
  const lived = applyLife(plan, path);
  return ['tight', 'holds'].includes(outlook(lived, evaluate(lived)));
};

const floor10 = (n: number) => Math.max(0, Math.floor(n / 10) * 10);
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** Debt above this rate costs more than careful investing can be expected to bring. */
export const EXPENSIVE = 0.08;
const STALE_MONTHS = 6;

export function nextSteps(
  plan: Plan,
  evaluation: Evaluation,
  today: string,
  decisions: Decision[] = [],
  /** Big decisions, already counted in `evaluation`. */
  path: Path = [],
): NextStep[] {
  const lived = applyLife(plan, path);
  const { results } = evaluation.expected;
  const f = facts(plan);
  const state = outlook(lived, evaluation);
  const steps: NextStep[] = [];
  const whatIf = (label: string, levers: Partial<Trial> = {}) => ({
    label,
    to: '/what-if',
    trial: { ...NO_TRIAL, ...levers },
  });

  if (monthsBetween(plan.asOf, today) >= STALE_MONTHS) {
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

  // A decision that cannot be paid for comes first: everything after it rests on it.
  for (const choice of path) {
    const fit = fitOf(plan, path, choice);
    if (!fit?.shortage.atOnce) continue;
    steps.push({
      id: 'decision',
      title: `“${describeKind(choice.kind).title}” does not fit yet`,
      text: `${shortageText(fit)} ${wayOut(choice.kind, fit)}`,
      action: { label: 'Change this decision', to: `/life/edit/${choice.id}` },
    });
    break;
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

  const { ways } =
    state === 'holds' ? { ways: [] } : findWays(plan, path, alreadyDecided(decisions));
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
      title: 'Look for benefits and a job',
      text:
        (lastFor === null
          ? `You have no pay now and use ${money(deficit)} of savings a month. `
          : `You have no pay now, and your savings last ${lastFor < 1 ? 'less than a month' : `about ${duration(lastFor)}`}. `) +
        'Check which benefits you can claim and add them as income. ' +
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
      title: 'Check what support you can claim',
      text: `You use ${money(deficit)} of savings a month. They last ${lastFor < 1 ? 'less than a month' : `about ${duration(lastFor)}`}. Many countries top up a low pension, or help with rent and heating.`,
      action: whatIf('See what extra income changes', {
        earn: Math.min(1000, Math.ceil(deficit / 10) * 10),
      }),
    });
  }

  const decided = (kind: Decision['kind'], ref?: string) =>
    decisions.some((d) => d.kind === kind && (ref === undefined || d.ref === ref));
  const saving = decisions.some((d) => d.kind === 'buffer' && !d.done);
  // The same months that `bufferMonths` counts, or a cost that starts soon makes them disagree.
  const year = evaluation.expected.points.slice(1, 13);
  const outgo =
    year.reduce((s, p) => s + (p.expenses - p.oneOffExpenses + p.debtPayments) / p.index, 0) /
    year.length;
  const bufferStep = (months: number): NextStep => {
    const target = Math.ceil((outgo * months) / 10) * 10;
    const freed = Math.max(10, floor10(f.everyday / 20));
    const missing = Math.ceil((outgo * months - plan.cash) / 10) * 10;
    const wait = f.room >= 10 ? Math.ceil(missing / f.room) : null;
    return {
      id: 'buffer',
      title:
        f.room >= 10
          ? `Put ${money(missing)} more in your buffer`
          : 'Free up a little money each month',
      text:
        (f.room >= 10
          ? 'That makes '
          : `Nothing is left to save now, and your buffer is ${money(missing)} short of `) +
        `${months} month${months === 1 ? '' : 's'} of spending in cash for surprises.` +
        (wait !== null && wait <= 60
          ? ` With what is left each month it takes about ${duration(wait)}.`
          : ''),
      action:
        f.room >= 10
          ? {
              label: 'I will save for this',
              decide: { kind: 'buffer', amount: target, since: today, done: false },
            }
          : whatIf('See how to free up money', {
              spend: -freed,
            }),
    };
  };
  const waiting =
    (state === 'tight' || state === 'holds') &&
    pending(decisions).length > 0 &&
    !isFine(asThingsAre(plan, decisions), path);
  // Money that does not come in yet cannot be saved, so everything else waits for it.
  const waitingForPay =
    waiting && pending(decisions).some((d) => d.kind === 'job' || d.kind === 'earn');
  const carryOut: NextStep = {
    id: 'carry-out',
    title: 'Do what you decided',
    text: `Your money lasts to ${plan.planningAge} once your to-do list is done. Tick things off below as you go.`,
  };
  if (waitingForPay) steps.push(carryOut);
  // Someone who lives on savings cannot fill a buffer at the same time.
  const buffer =
    (f.working && !f.stopsSoon) || results.monthlyMargin > -1 ? results.bufferMonths : null;
  if (!saving && buffer !== null && buffer < 1) steps.push(bufferStep(1));

  const costly = f.costliest;
  if (
    costly &&
    costly.rate >= EXPENSIVE &&
    !decided('debt', costly.id) &&
    !decided('ask', costly.id)
  ) {
    const cost = `It costs ${percent(costly.rate)} a year, about ${money((costly.balance * costly.rate) / 12)} a month in interest now.`;
    const extra = floor10(Math.min(f.room, costly.balance));
    const { clearDebt } = leverLimits(plan, NO_TRIAL);
    const sooner = (more: number) => {
      const [slow, fast] = [payoff(costly), payoff({ ...costly, payment: costly.payment + more })];
      return slow && fast && fast.months < slow.months
        ? ` Then it is gone in ${duration(fast.months)} instead of ${duration(slow.months)}.`
        : '';
    };
    // Cash is worth more than saved interest to someone who is about to run out of it.
    const start = lastFor === null ? Infinity : results.ageMonths + lastFor;
    const helps = (levers: Partial<Trial>) =>
      (shortAtAge(applyTrial(plan, { ...NO_TRIAL, ...levers }, path), false) ?? Infinity) >= start;
    if (clearDebt > 0 && !decided('clear', costly.id) && helps({ clearDebt: true })) {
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
        text: `${cost} You have ${money(extra)} left each month that could go to it.${sooner(extra)} Ask first whether early repayment has a fee.`,
        action: whatIf('Try it out', { payDebt: extra }),
      });
    } else {
      steps.push({
        id: 'debt',
        title: `Make “${costly.label}” cheaper`,
        text: `${cost} Paying it off faster would leave you short of cash, so ask for a lower rate or free debt advice.`,
        action: {
          label: 'I will ask for this',
          decide: {
            kind: 'ask',
            amount: 0,
            since: today,
            done: false,
            ref: costly.id,
            label: costly.label,
          },
        },
      });
    }
  }
  if (!saving && buffer !== null && buffer >= 1 && buffer < plan.bufferTarget) {
    steps.push(bufferStep(plan.bufferTarget));
  }

  if (state !== 'holds' && !hasPension(plan) && !decided('pension')) {
    steps.push({
      id: 'pension',
      title: 'Find out your state pension',
      text: 'It counts as €0 now, so the result looks worse than it probably is. Your national pension statement shows it.',
      action: { label: 'Add my state pension', to: '/plan/incomes/new-pension' },
      later: {
        label: 'I will find out later',
        decide: { kind: 'pension', amount: 0, since: today, done: false },
      },
    });
  }

  // Said as a fact beside the suggestion, not as the suggestion.
  const idle = ways.some((w) => w.id === 'cash' && w.shortAt === null)
    ? ` Also good to know: ${money(f.spareCash)} above your buffer sits in cash at ${percent(plan.cashRate)}, which buys less each year as prices rise.`
    : '';
  if (waiting) {
    if (!waitingForPay) steps.push(carryOut);
  } else if (standing(lived, evaluation) === 'tight') {
    steps.push({
      id: 'track',
      title: 'You are on track',
      status: true,
      text: `The main thing is done: money lasts to ${plan.planningAge} if things go as expected. More safety is a choice, not a must.${idle}`,
      action: whatIf(best ? 'See what adds safety' : 'Try some what-ifs', best?.levers),
    });
  } else if (state === 'short' || state === 'nearly') {
    const most = ways.find((w) => w.id === 'together');
    // Whoever took the largest reasonable changes is not asked for the crumbs that are left.
    const didMost = decisions.some((d) => ['earn', 'invest', 'retire'].includes(d.kind));
    if (!best && didMost) {
      steps.push({
        id: 'gap',
        title: 'You did what is reasonable',
        status: true,
        text:
          (shortAt === undefined ? '' : `Money now lasts until ${years(shortAt)}. `) +
          'We do not suggest cutting or working more. Better pay, a higher pension or a benefit you have not claimed would help from here.',
        action: whatIf('Try some what-ifs'),
      });
      return steps;
    }
    steps.push({
      id: 'gap',
      title: best ? 'Close the gap' : 'Look for more income',
      text: best
        ? `${best.id === 'together' ? 'No single change is enough, but together they are' : 'One way'}: ${lower(best.title)}. Then money lasts to ${plan.planningAge} if things go as expected.${idle}`
        : `Saving alone is not enough here. We do not suggest cutting more than ${REALISTIC.cut * 100}% of spending or working past ${Math.max(REALISTIC.workUntil, plan.retirementAge)}.` +
          (most?.shortAt ? ` Within that, money lasts until ${years(most.shortAt)}.` : '') +
          ' Better pay, a higher pension or a benefit you have not claimed would help more.',
      action: best ? whatIf('Try this', best.levers) : whatIf('See what helps', most?.levers),
    });
  } else {
    steps.push({
      id: 'room',
      title: 'You have room',
      status: true,
      text: 'Your plan holds even in the cautious case. See what you could afford, or test it against a surprise.',
      action: whatIf('See how much'),
    });
  }
  return steps;
}
