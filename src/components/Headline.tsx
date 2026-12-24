import {
  CircleAlert,
  CircleCheck,
  CircleHelp,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
} from 'lucide-react';
import { outlook, type Evaluation, type Outlook, type Plan } from '../engine';
import { useStore } from '../state/store';
import type { CheckIn } from '../state/validate';
import { duration, money, monthName, roughMoney, years } from '../ui/format';
import { Card } from '../ui/kit';
import { LifeBar } from './LifeBar';

const LOOKS = {
  unknown: { label: 'Not enough to tell', icon: CircleHelp, tone: 'bg-muted text-foreground' },
  holds: { label: 'Covered', icon: CircleCheck, tone: 'bg-good-soft text-good' },
  tight: { label: 'Tight', icon: CircleAlert, tone: 'bg-care-soft text-care' },
  nearly: { label: 'Nearly there', icon: CircleAlert, tone: 'bg-care-soft text-care' },
  short: { label: 'Falls short', icon: TriangleAlert, tone: 'bg-short-soft text-short' },
} satisfies Record<Outlook, unknown>;

export function OutlookBadge({ state }: { state: Outlook }) {
  const { label, icon: Icon, tone } = LOOKS[state];
  return (
    <p
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ${tone}`}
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
}: {
  plan: Plan;
  evaluation: Evaluation;
  since?: CheckIn;
}) {
  const euros = useStore((s) => s.euros);
  const { expected, cautious } = evaluation;
  const [gap, next] = expected.results.shortfalls;
  const cautiousGap = cautious.results.shortfalls[0];
  const state = outlook(plan, evaluation);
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
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span aria-hidden className="font-medium text-muted-foreground">
          {gap ? 'Money lasts until' : 'Money lasts'}
        </span>
        <OutlookBadge state={state} />
      </div>
      <h1 className="text-[2.6rem] font-bold leading-[1.15] tracking-tight">
        <span className="sr-only">{gap ? 'Money lasts until ' : 'Money lasts '}</span>
        <span data-testid="money-lasts">
          {gap ? `age ${years(gap.startAgeMonths)}` : `past age ${goal}`}
        </span>
      </h1>
      <LifeBar plan={plan} results={expected.results} />
      <div className="mt-4 space-y-2">
        {gap?.lasting && (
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
        {state === 'holds' && (
          <p>
            You reach your goal of {goal}, even if investments earn 2 points less and prices rise 1
            point faster.
          </p>
        )}
        {state === 'tight' && cautiousGap && (
          <p>
            You reach your goal of {goal} if things go as expected. If investments earn 2 points
            less and prices rise 1 point faster, money lasts until{' '}
            {years(cautiousGap.startAgeMonths)}.
          </p>
        )}
        {gap && cautiousGap && cautiousGap.startAgeMonths < gap.startAgeMonths && (
          <p className="text-sm text-muted-foreground">
            In the cautious case it lasts until {years(cautiousGap.startAgeMonths)}.
          </p>
        )}
        {since && <Progress since={since} evaluation={evaluation} goal={goal} />}
      </div>
    </Card>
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
