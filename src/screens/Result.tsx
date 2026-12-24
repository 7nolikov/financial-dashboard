import {
  Armchair,
  CircleAlert,
  CircleCheck,
  CreditCard,
  TriangleAlert,
  Umbrella,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { monthsBetween, type Evaluation, type Plan, type Results } from '../engine';
import { currentMonth } from '../state/clock';
import { useShown } from '../state/shown';
import { useStore } from '../state/store';
import { Chart } from '../components/Chart';
import { LifeBar } from '../components/LifeBar';
import { duration, money, monthName, percent, roughMoney, years } from '../ui/format';
import { Button, Card, EuroChoice, IconBadge, Notice, RowLink, TextLink } from '../ui/kit';
import { navigate } from '../ui/route';
import { exportPlan } from '../components/actions';

export function Result({ plan, evaluation }: { plan: Plan; evaluation: Evaluation }) {
  const { preview, hasPlan } = useShown();
  const { results } = evaluation.expected;
  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4 lg:grid lg:h-full lg:max-w-[1500px] lg:grid-cols-[400px_minmax(0,1fr)] lg:gap-5 lg:p-5 lg:space-y-0">
      <div className="space-y-4 lg:min-h-0 lg:-m-2 lg:overflow-y-auto lg:p-2">
        {!hasPlan && preview?.summary && <Intro title={preview.title} summary={preview.summary} />}
        <EuroChoice />
        <Headline plan={plan} evaluation={evaluation} />
        <Answers plan={plan} results={results} />
        {!preview && <Advice plan={plan} />}
        <Basis plan={plan} results={results} />
      </div>
      <Chart plan={plan} evaluation={evaluation} />
    </div>
  );
}

/** First visit: say what the app does, and that these numbers are not theirs. */
function Intro({ title, summary }: { title: string; summary: string }) {
  return (
    <div className="px-1 pt-1">
      <p className="text-[1.7rem] font-bold leading-tight tracking-tight">
        Will your money cover your life?
      </p>
      <p className="mt-1.5 text-muted-foreground">
        <strong className="text-foreground">This is an example.</strong> {title}:{' '}
        {lowerFirst(summary)}.
      </p>
      <div className="flex flex-wrap gap-x-5">
        <TextLink to="/plan">See the numbers</TextLink>
        <TextLink to="/scenarios">Other examples</TextLink>
      </div>
    </div>
  );
}

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

const VERDICTS = {
  holds: { label: 'Covered', icon: CircleCheck, tone: 'bg-good-soft text-good' },
  'expected-only': { label: 'Tight', icon: CircleAlert, tone: 'bg-care-soft text-care' },
  short: { label: 'Falls short', icon: TriangleAlert, tone: 'bg-short-soft text-short' },
};

function Headline({ plan, evaluation }: { plan: Plan; evaluation: Evaluation }) {
  const euros = useStore((s) => s.euros);
  const { expected, cautious, verdict } = evaluation;
  const [gap, next] = expected.results.shortfalls;
  const cautiousGap = cautious.results.shortfalls[0];
  const { label, icon: Icon, tone } = VERDICTS[verdict];

  return (
    <Card className="!p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span aria-hidden className="font-medium text-muted-foreground">
          Money lasts until
        </span>
        <p
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ${tone}`}
        >
          <Icon aria-hidden className="h-4 w-4 shrink-0" />
          {label}
        </p>
      </div>
      <h1 className="text-[2.6rem] font-bold leading-[1.15] tracking-tight">
        <span className="sr-only">Money lasts until </span>
        <span data-testid="money-lasts">
          {gap ? `age ${years(gap.startAgeMonths)}` : `past age ${plan.planningAge}`}
        </span>
      </h1>
      <LifeBar plan={plan} results={expected.results} />
      <div className="mt-4 space-y-2">
        {gap?.lasting && (
          <p>
            From then on your income does not cover your spending and your savings are used up. By
            age {plan.planningAge} about <strong>{roughMoney(gap.depth[euros])}</strong> would be
            missing in total.
          </p>
        )}
        {gap && !gap.lasting && (
          <p>
            Then you are short for {duration(gap.months)}, by up to about{' '}
            <strong>{roughMoney(gap.depth[euros])}</strong>. After that it recovers
            {next ? `, until money falls short again at ${years(next.startAgeMonths)}` : ''}.
          </p>
        )}
        {verdict === 'holds' && (
          <p>It also holds if investments earn 2 points less and prices rise 1 point faster.</p>
        )}
        {verdict === 'expected-only' && cautiousGap && (
          <p>
            Only if things go as expected. If investments earn 2 points less and prices rise 1 point
            faster, money falls short at age {years(cautiousGap.startAgeMonths)}.
          </p>
        )}
        {gap && cautiousGap && cautiousGap.startAgeMonths < gap.startAgeMonths && (
          <p>In the cautious case it falls short at age {years(cautiousGap.startAgeMonths)}.</p>
        )}
        {gap && (
          <p className="text-sm text-muted-foreground">
            Borrowing to fill the gap would cost more: loan interest is not included.
          </p>
        )}
      </div>
    </Card>
  );
}

function Answer({
  icon,
  title,
  value,
  children,
}: {
  icon: LucideIcon;
  title: string;
  value: string;
  children: ReactNode;
}) {
  return (
    <div className="flex gap-3 py-3.5 first:pt-0.5 last:pb-0.5">
      <IconBadge icon={icon} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <h2 className="min-w-0 hyphens-auto break-words font-semibold">{title}</h2>
          <p className="text-lg font-bold tabular-nums">{value}</p>
        </div>
        <div className="text-sm text-muted-foreground">{children}</div>
      </div>
    </div>
  );
}

function Answers({ plan, results: r }: { plan: Plan; results: Results }) {
  const euros = useStore((s) => s.euros);
  const { monthlyMargin: margin, bufferMonths: buffer, debtFree, retirement } = r;
  return (
    <Card>
      <div className="divide-y divide-border">
        <Answer
          icon={Wallet}
          title={margin < 0 ? 'Short each month' : 'Left each month'}
          value={money(Math.abs(margin))}
        >
          {margin < 0
            ? 'You spend more than comes in, averaged over the next 12 months.'
            : 'Before saving, averaged over the next 12 months.'}
        </Answer>
        <Answer
          icon={Umbrella}
          title="Safety buffer"
          value={
            buffer === null ? '–' : buffer >= 100 ? '100+ months' : `${buffer.toFixed(1)} months`
          }
        >
          {buffer !== null && (
            <span aria-hidden className="my-1.5 block h-1.5 overflow-hidden rounded-full bg-muted">
              <span
                className={`block h-full rounded-full ${buffer >= plan.bufferTarget ? 'bg-primary' : 'bg-[#c98500]'}`}
                style={{ width: `${Math.min(100, (buffer / plan.bufferTarget) * 100)}%` }}
              />
            </span>
          )}
          {buffer === null
            ? 'Add your spending to see how long your cash would last.'
            : buffer >= plan.bufferTarget
              ? `Your cash covers the ${plan.bufferTarget} months you aim for.`
              : `Your cash covers less than the ${plan.bufferTarget} months you aim for.`}
        </Answer>
        <Answer
          icon={CreditCard}
          title="Debt-free"
          value={
            debtFree.status === 'none'
              ? 'Yes'
              : debtFree.status === 'age'
                ? `Age ${years(debtFree.ageMonths)}`
                : 'Not in this plan'
          }
        >
          {debtFree.status === 'none'
            ? 'No debts entered.'
            : debtFree.status === 'age'
              ? `In ${duration(debtFree.ageMonths - r.ageMonths)}, with the payments you entered.`
              : `Still in debt at ${plan.planningAge} with the payments you entered.`}
        </Answer>
        <Answer
          icon={Armchair}
          title="Missing in retirement"
          value={retirement === null ? '–' : `${roughMoney(retirement.gap[euros], 3)} a month`}
        >
          {retirement === null
            ? 'Retirement starts after the age you plan to.'
            : retirement.gap.today < 0.5
              ? `Your income covers your spending from ${years(retirement.startAgeMonths)}.`
              : `From ${years(retirement.startAgeMonths)}, savings must cover this.`}
          {retirement &&
            !retirement.hasPension &&
            ' No state pension is entered, so it counts as 0.'}
        </Answer>
      </div>
    </Card>
  );
}

/** One suggestion at a time, most important first. */
function Advice({ plan }: { plan: Plan }) {
  const rough = useStore((s) => s.rough);
  const tipSeen = useStore((s) => s.safetyTipSeen);
  const markTipSeen = useStore((s) => s.markSafetyTipSeen);

  if (monthsBetween(plan.asOf, currentMonth()) > 6) {
    return (
      <Notice tone="warning">
        <p>Your balances are from {monthName(plan.asOf)}. Update them for a current result.</p>
        <Button onClick={() => navigate('/plan/balances')}>Update balances</Button>
      </Notice>
    );
  }
  return (
    <>
      {rough && (
        <Card className="!p-0">
          <p className="px-4 pt-4 text-sm">
            <strong>This is a rough estimate.</strong> Add what matters most to you:
          </p>
          <RowLink
            to="/plan/debts/new"
            title="Add a debt"
            detail="Remove its payment from your spending"
          />
          <RowLink to="/plan/home" title="Add your home" />
          <RowLink to="/plan/investments/new" title="Add investments or a workplace pension" />
        </Card>
      )}
      {!tipSeen && (
        <Notice>
          <p>
            <strong>Keep your plan safe.</strong> It is stored only in this browser. Safari can
            delete it after about a week of use without a visit. Save a copy, or add the app to your
            home screen: open your browser&apos;s share or main menu and choose “Add to Home
            Screen”.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => {
                exportPlan(plan);
                markTipSeen();
              }}
            >
              Save a copy
            </Button>
            <Button variant="secondary" onClick={markTipSeen}>
              Got it
            </Button>
          </div>
        </Notice>
      )}
    </>
  );
}

function Basis({ plan, results }: { plan: Plan; results: Results }) {
  return (
    <div className="space-y-2 px-1 text-sm text-muted-foreground">
      <p>
        Balances from {monthName(plan.asOf)}. Amounts are after tax. This is not financial advice.
      </p>
      <p>
        We assume that pay, pensions and spending all rise with prices, {percent(plan.inflation)} a
        year. Real pensions can rise more slowly; mark one as fixed to see the harder case.
      </p>
      {results.reducedSavingMonths > 0 && (
        <p>
          In {duration(results.reducedSavingMonths)} of this plan there is not enough money to save
          as much as you entered, so less is saved.
        </p>
      )}
      <TextLink to="/help">How this is worked out</TextLink>
    </div>
  );
}
