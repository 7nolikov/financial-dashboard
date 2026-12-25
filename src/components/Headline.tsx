import {
  CircleAlert,
  CircleCheck,
  CircleHelp,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
} from 'lucide-react';
import { useMemo } from 'react';
import { evaluate, monthsBetween, type Evaluation, type Plan } from '../engine';
import { ageRange } from '../state/range';
import { useStore } from '../state/store';
import { asThingsAre, pending } from '../state/decisions';
import { hasPension } from '../state/next-steps';
import { answerOf, missingIn, tightest } from '../state/answer';
import { missingAt } from '../state/lasts';
import { applyLife, describeKind } from '../state/life';
import type { Lived } from '../state/lived';
import { facts, shortAt } from '../state/trial';
import { verdict, type Verdict } from '../state/verdict';
import { DEFAULTS, type CheckIn, type Decision } from '../state/validate';
import { duration, money, monthName, roughMoney, years } from '../ui/format';
import { Card, TextLink } from '../ui/kit';
import { LifeBar } from './LifeBar';

const LOOKS = {
  unknown: { label: 'Not enough to tell', icon: CircleHelp, tone: 'bg-muted text-foreground' },
  holds: { label: 'Covered', icon: CircleCheck, tone: 'bg-good-soft text-good' },
  tight: { label: 'On track', icon: CircleCheck, tone: 'bg-good-soft text-good' },
  nearly: { label: 'Nearly there', icon: CircleAlert, tone: 'bg-care-soft text-care' },
  short: { label: 'Falls short', icon: TriangleAlert, tone: 'bg-short-soft text-short' },
  noPension: { label: 'Pension missing', icon: CircleHelp, tone: 'bg-care-soft text-care' },
  planned: { label: 'If it works out', icon: CircleHelp, tone: 'bg-care-soft text-care' },
} satisfies Record<Verdict, unknown>;

export function OutlookBadge({ state }: { state: Verdict }) {
  const { label, icon: Icon, tone } = LOOKS[state];
  return (
    <p
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-sm font-semibold ${tone}`}
    >
      <Icon aria-hidden className="h-4 w-4 shrink-0" />
      {label}
    </p>
  );
}

/** Agrees with the two ages on screen: from 78 to 95 is 17 years. */
const yearsShort = (goal: number, startAgeMonths: number) => {
  const n = goal - years(startAgeMonths);
  return n > 1 ? `${n} years` : duration(goal * 12 - startAgeMonths);
};

/** The one answer: until what age, compared with the goal. */
export function Headline({
  lived: { base, path, steps, plan, evaluation },
  since,
  decisions,
  rough,
}: {
  lived: Lived;
  since?: CheckIn;
  decisions: Decision[];
  /** Only the first questions are answered so far. */
  rough: boolean;
}) {
  const euros = useStore((s) => s.euros);
  const { expected, cautious } = evaluation;
  const cautiousGap = cautious.results.shortfalls[0];
  const waiting = pending(decisions);
  const today = useMemo(() => {
    if (pending(decisions).length === 0) return null;
    const now = applyLife(asThingsAre(base, decisions), path);
    return { plan: now, evaluation: evaluate(now) };
  }, [base, path, decisions]);
  const reached = verdict(plan, evaluation);
  const fine = (v: Verdict) => v === 'tight' || v === 'holds';
  const state =
    today && fine(reached) && !fine(verdict(today.plan, today.evaluation)) ? 'planned' : reached;
  const goal = plan.planningAge;
  const now = expected.results.ageMonths;
  const answer = answerOf(expected, goal);
  const { gap, early } = answer;
  const next =
    gap && expected.results.shortfalls.find((s) => s.startAgeMonths > gap.startAgeMonths);
  /** The decision that a payment nobody can make belongs to. */
  const cause = steps.find((s) => !s.blocked && s.values['age']! * 12 === gap?.startAgeMonths);
  const low = gap ? null : tightest(expected.points);
  const until = !answer.passing && !answer.soon;
  const missing = (month: number) => missingAt(expected.points, month - now, euros);

  /** What the answer leaves out, where leaving it out can change the answer. */
  const notes = [
    gap &&
      state !== 'noPension' &&
      !hasPension(plan) &&
      'No state pension is entered, so it counts as 0.',
    gap && facts(plan).betweenJobs && 'This assumes that you find no new job.',
    gap &&
      path.some((c) => c.kind === 'partner' && !c.values['pension']) &&
      'Your partner’s state pension counts as 0 until you enter it.',
    plan.home &&
      plan.home.sellAge === undefined &&
      reached !== 'holds' &&
      'Your home is not counted as money to spend.',
  ].filter(Boolean);

  if (state === 'unknown') {
    return (
      <Card className="space-y-3 !p-5">
        <OutlookBadge state={state} />
        <h1 className="text-[1.7rem] font-bold leading-tight tracking-tight">
          Add your spending to get an answer
        </h1>
      </Card>
    );
  }
  return (
    <Card className="lg:!p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <span aria-hidden className="text-sm font-medium lg:text-base text-muted-foreground">
          {answer.passing
            ? `${waiting.length === 0 ? 'Money' : 'As decided, money'} falls short`
            : waiting.length === 0
              ? 'Money lasts'
              : 'As decided,'}
          {!answer.passing &&
            (gap ? (answer.soon ? ' about' : ' until about') : waiting.length > 0 && ' it lasts')}
        </span>
        <OutlookBadge state={state} />
      </div>
      <h1
        className={`font-bold leading-[1.15] tracking-tight ${until ? 'text-[2.6rem]' : 'text-[2rem]'}`}
      >
        <span className="sr-only">
          {answer.passing
            ? 'Money falls short '
            : gap
              ? `Money lasts ${answer.soon ? '' : 'until '}about `
              : 'Money lasts '}
        </span>
        <span data-testid="money-lasts" data-until={answer.until}>
          {gap ? answer.text : `past age ${goal}`}
        </span>
      </h1>
      {/* On a phone the chart right below shows the same. */}
      <div className="hidden lg:block">
        <LifeBar plan={plan} results={expected.results} />
      </div>
      <div className="mt-2 space-y-2 lg:mt-4">
        {today && <Today today={today} count={waiting.length} planned={answer.text} />}
        {state === 'noPension' && <WithPension plan={plan} />}
        {gap?.lasting && state !== 'noPension' && (
          <p>
            That is <strong>{yearsShort(goal, gap.startAgeMonths)}</strong> short of your goal of{' '}
            {goal}.{' '}
            {answer.atOnce && (
              <>
                First <strong>{missingIn(expected.points, gap, euros)}</strong>
                {cause && ` for “${describeKind(cause.choice.kind).title}”`}.{' '}
              </>
            )}
            <Missing first={missing(gap.startAgeMonths)} later={missing(goal * 12)} />
          </p>
        )}
        {early && (
          <p>
            Before that you are short for {duration(early.months)} at {years(early.startAgeMonths)},
            by <strong>{missingIn(expected.points, early, euros)}</strong>.
          </p>
        )}
        {gap && !gap.lasting && (
          <p>
            You miss <strong>{missingIn(expected.points, gap, euros)}</strong>
            {answer.atOnce && cause && ` for “${describeKind(cause.choice.kind).title}”`}
            {gap.startAgeMonths - now < 24 &&
              `, ${gap.startAgeMonths <= now ? 'now' : `in ${duration(gap.startAgeMonths - now)}`}`}
            . It takes {duration(gap.months)} to recover
            {next
              ? `, and money falls short again at ${years(next.startAgeMonths)}`
              : ` and lasts past ${goal}`}
            .
          </p>
        )}
        {reached === 'holds' && (
          <p>Also if investments earn 2 points less and prices rise 1 point faster.</p>
        )}
        {reached === 'tight' && <p>You reach your goal of {goal} if things go as expected.</p>}
        {low && (
          <p data-testid="tightest">
            At the tightest point, age <strong>{years(low.ageMonths)}</strong>, about{' '}
            <strong>
              {roughMoney(
                expected.points[low.index]!.spendable /
                  (euros === 'today' ? expected.points[low.index]!.index : 1),
              )}
            </strong>{' '}
            is left.
          </p>
        )}
        {state !== 'noPension' && reached !== 'holds' && (
          <Uncertainty
            plan={plan}
            now={now}
            answer={answer}
            cautious={cautiousGap?.startAgeMonths}
          />
        )}
        {notes.length > 0 && <p className="text-sm text-muted-foreground">{notes.join(' ')}</p>}
        {rough && (
          <p className="!-mb-3 !mt-0 text-sm">
            <strong>First estimate.</strong> <TextLink to="/plan">Add what is missing</TextLink>
          </p>
        )}
        {since && <Progress since={since} evaluation={evaluation} goal={goal} />}
      </div>
    </Card>
  );
}

/** A monthly amount is something people can compare with their pay, unlike a sum over decades. */
function Missing({ first, later }: { first: number; later: number }) {
  if (first < 1) return null;
  const changes = later >= 1 && Math.abs(later - first) > first * 0.2;
  return (
    <>
      Then about <strong>{roughMoney(first)} a month</strong> is missing
      {changes && `, later about ${roughMoney(later)}`}.
    </>
  );
}

/** What is only intended is never shown as if it had happened. */
function Today({
  today,
  count,
  planned,
}: {
  today: { plan: Plan; evaluation: Evaluation };
  count: number;
  /** The answer with the decisions counted in. */
  planned: string;
}) {
  const { gap, soon, passing, text } = answerOf(today.evaluation.expected, today.plan.planningAge);
  return (
    <p className="rounded-xl bg-muted p-3 text-sm" data-testid="as-things-are">
      This counts on {count === 1 ? 'a decision' : `${count} decisions`} you have not carried out
      yet.{' '}
      {text === planned ? (
        `Without ${count === 1 ? 'it' : 'them'}, money lasts just as long.`
      ) : (
        <>
          As things are today, money{' '}
          {passing ? 'falls short ' : `lasts ${gap && !soon ? 'until ' : ''}`}
          <strong>{text}</strong>.
        </>
      )}
    </p>
  );
}

const EXAMPLE_PENSION = 1000;

/** Shows how much the missing number matters, with an amount that is clearly only an example. */
function WithPension({ plan }: { plan: Plan }) {
  const from = Math.max(
    DEFAULTS.pensionAge,
    Math.floor(monthsBetween(plan.birthDate, plan.asOf) / 12),
  );
  const lasts = useMemo(() => {
    const pension: Plan['incomes'][number] = {
      id: 'example-pension',
      label: 'State pension',
      kind: 'pension',
      amount: EXAMPLE_PENSION,
      frequency: 'monthly',
      fromAge: from,
    };
    return shortAt({ ...plan, incomes: [...plan.incomes, pension] }, false);
  }, [plan, from]);
  return (
    <>
      <p>
        No state pension is entered, so it counts as 0. With {money(EXAMPLE_PENSION)} a month from{' '}
        {from}, for example, money would last{' '}
        <strong>{lasts === null ? `past ${plan.planningAge}` : `until ${years(lasts)}`}</strong>.
      </p>
      <TextLink to="/plan/incomes/new-pension">Add my state pension</TextLink>
    </>
  );
}

/** Nobody knows their numbers or the future exactly: one line for both, and what to check. */
function Uncertainty({
  plan,
  now,
  answer,
  cautious,
}: {
  plan: Plan;
  now: number;
  answer: ReturnType<typeof answerOf>;
  cautious?: number;
}) {
  const { low, high, check } = useMemo(() => ageRange(plan), [plan]);
  const say = (month: number) => {
    if (month === Infinity) return `past ${plan.planningAge}`;
    // Time left is compared with time left, and an age with an age.
    const left = Math.max(0, month - now);
    if (!answer.soon) return `${years(month)}`;
    return left < 24 ? duration(left) : `${years(left)} years`;
  };
  const [least, most] = [low ?? Infinity, high ?? Infinity];
  const worst = Math.min(least, cautious ?? Infinity);
  const [from, to] = [say(worst), say(most)];
  const same = from === to || most - worst < 6;
  const reasons = [
    say(least) !== say(most) && `your ${check} is 5% off`,
    worst < least && 'returns and prices turn out worse',
  ].filter(Boolean);
  return (
    <p className="text-sm text-muted-foreground" data-testid="range">
      {same ? (
        'This hardly changes if your numbers are a little off.'
      ) : (
        <>
          {answer.passing ? 'Money can first fall short' : 'It can be'}{' '}
          <strong className="text-foreground">
            {most === Infinity && !answer.passing
              ? `anywhere from ${from} to ${to}`
              : `between ${from} and ${to}`}
          </strong>{' '}
          if {reasons.join(' or ')}.{say(least) !== say(most) && ` Check your ${check} first.`}
        </>
      )}
    </p>
  );
}

/** What has changed since the previous check-in, good or bad, in plain numbers. */
function Progress({
  since,
  evaluation,
  goal,
}: {
  since: CheckIn;
  evaluation: Evaluation;
  goal: number;
}) {
  const { results, points } = evaluation.expected;
  const end = goal * 12;
  const months = (results.shortfalls[0]?.startAgeMonths ?? end) - (since.shortAt ?? end);
  const worth = Math.round(points[0]!.netWorth) - since.netWorth;
  const Icon = months < 0 || (months === 0 && worth < 0) ? TrendingDown : TrendingUp;
  return (
    <p className="flex items-start gap-2 rounded-xl bg-muted p-3 text-sm" data-testid="progress">
      <Icon aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
      <span>
        <strong>Since {monthName(since.asOf)}:</strong>{' '}
        {months === 0
          ? 'money lasts just as long'
          : `money lasts ${duration(Math.abs(months))} ${months > 0 ? 'longer' : 'less'}`}
        , and your net worth is {worth < 0 ? 'down' : 'up'} {money(Math.abs(worth))}.
      </span>
    </p>
  );
}
