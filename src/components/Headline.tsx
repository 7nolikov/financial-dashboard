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
import { shortAt } from '../state/trial';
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
  plan,
  evaluation,
  since,
  decisions,
}: {
  plan: Plan;
  evaluation: Evaluation;
  since?: CheckIn;
  decisions: Decision[];
}) {
  const euros = useStore((s) => s.euros);
  const { expected, cautious } = evaluation;
  const [gap, next] = expected.results.shortfalls;
  const cautiousGap = cautious.results.shortfalls[0];
  const waiting = pending(decisions);
  const today = useMemo(() => {
    if (pending(decisions).length === 0) return null;
    const now = asThingsAre(plan, decisions);
    return { plan: now, evaluation: evaluate(now) };
  }, [plan, decisions]);
  const reached = verdict(plan, evaluation);
  const fine = (v: Verdict) => v === 'tight' || v === 'holds';
  const state =
    today && fine(reached) && !fine(verdict(today.plan, today.evaluation)) ? 'planned' : reached;
  const goal = plan.planningAge;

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
    <Card className="!p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <span aria-hidden className="text-sm font-medium lg:text-base text-muted-foreground">
          {waiting.length === 0 ? 'Money lasts' : gap ? 'As decided,' : 'As decided, it lasts'}
          {gap && ' until about'}
        </span>
        <OutlookBadge state={state} />
      </div>
      <h1 className="text-[2.6rem] font-bold leading-[1.15] tracking-tight">
        <span className="sr-only">{gap ? 'Money lasts until about ' : 'Money lasts '}</span>
        <span data-testid="money-lasts">
          {gap ? `age ${years(gap.startAgeMonths)}` : `past age ${goal}`}
        </span>
      </h1>
      <LifeBar plan={plan} results={expected.results} />
      <div className="mt-4 space-y-2">
        {today && <Today today={today} count={waiting.length} shortAt={gap?.startAgeMonths} />}
        {state === 'noPension' && <WithPension plan={plan} />}
        {gap?.lasting && state !== 'noPension' && (
          <p>
            That is <strong>{yearsShort(goal, gap.startAgeMonths)}</strong> short of your goal of{' '}
            {goal}. By then about {roughMoney(gap.depth[euros])} would be missing in total.
          </p>
        )}
        {gap && !gap.lasting && (
          <p>
            Then you are short for {duration(gap.months)}, by up to about{' '}
            <strong>{roughMoney(gap.depth[euros])}</strong>. After that it recovers
            {next ? `, until money falls short again at ${years(next.startAgeMonths)}` : ''}.
          </p>
        )}
        {reached === 'holds' && (
          <p>
            You reach your goal of {goal}, even if investments earn 2 points less and prices rise 1
            point faster.
          </p>
        )}
        {reached === 'tight' && cautiousGap && (
          <p>
            You reach your goal of {goal} if things go as expected. If investments earn 2 points
            less and prices rise 1 point faster, money lasts until{' '}
            {years(cautiousGap.startAgeMonths)}.
          </p>
        )}
        {gap &&
          state !== 'noPension' &&
          cautiousGap &&
          cautiousGap.startAgeMonths < gap.startAgeMonths && (
            <p className="text-sm text-muted-foreground">
              In the cautious case it lasts until {years(cautiousGap.startAgeMonths)}.
            </p>
          )}
        {state !== 'noPension' && <Range plan={plan} />}
        {gap && state !== 'noPension' && !hasPension(plan) && (
          <p className="text-sm text-muted-foreground">
            No state pension is entered, so it counts as 0.
          </p>
        )}
        {since && <Progress since={since} evaluation={evaluation} goal={goal} />}
      </div>
    </Card>
  );
}

/** What is only intended is never shown as if it had happened. */
function Today({
  today,
  count,
  shortAt: planned,
}: {
  today: { plan: Plan; evaluation: Evaluation };
  count: number;
  /** When money falls short with the decisions counted in. */
  shortAt?: number;
}) {
  const gap = today.evaluation.expected.results.shortfalls[0];
  const age = (months?: number) => (months === undefined ? null : years(months));
  const same = age(gap?.startAgeMonths) === age(planned);
  return (
    <p className="rounded-xl bg-muted p-3 text-sm" data-testid="as-things-are">
      This counts on {count === 1 ? 'a decision' : `${count} decisions`} you have not carried out
      yet.{' '}
      {same ? (
        `Without ${count === 1 ? 'it' : 'them'}, money lasts just as long.`
      ) : (
        <>
          As things are today, money lasts{' '}
          <strong>
            {gap ? `until ${years(gap.startAgeMonths)}` : `past ${today.plan.planningAge}`}
          </strong>
          .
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

/** Nobody knows their numbers exactly, so say how much that matters and what to check. */
function Range({ plan }: { plan: Plan }) {
  const { low, high, check } = useMemo(() => ageRange(plan), [plan]);
  const [from, to] = [low, high].map((m) => (m === null ? `past ${plan.planningAge}` : years(m)));
  return (
    <p className="text-sm text-muted-foreground" data-testid="range">
      {from === to ? (
        `Still ${low === null ? from : `about ${from}`} if your numbers are 5% off.`
      ) : (
        <>
          If your {check} is 5% off, it is{' '}
          <strong className="text-foreground">
            {high === null ? `anywhere from ${from} to ${to}` : `between ${from} and ${to}`}
          </strong>
          . Check that number first.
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
