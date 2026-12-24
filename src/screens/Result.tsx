import type { ReactNode } from 'react';
import { monthsBetween, type Evaluation, type Plan, type Results } from '../engine';
import { currentMonth } from '../state/clock';
import { useStore } from '../state/store';
import { Chart } from '../components/Chart';
import { duration, money, monthName, percent, years } from '../ui/format';
import { Button, Card, Notice, RowLink } from '../ui/kit';
import { navigate } from '../ui/route';
import { exportPlan } from '../components/actions';

export function Result({ plan, evaluation }: { plan: Plan; evaluation: Evaluation }) {
  const preview = useStore((s) => s.preview);
  const { results } = evaluation.expected;
  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4 lg:grid lg:h-full lg:max-w-none lg:grid-cols-[380px_minmax(0,1fr)] lg:gap-4 lg:space-y-0">
      <div className="space-y-4 lg:min-h-0 lg:overflow-y-auto lg:pr-1">
        <Headline plan={plan} evaluation={evaluation} />
        <Answers plan={plan} results={results} />
        {!preview && <Advice plan={plan} />}
        <Basis plan={plan} results={results} />
      </div>
      <Chart plan={plan} evaluation={evaluation} />
    </div>
  );
}

function Headline({ plan, evaluation }: { plan: Plan; evaluation: Evaluation }) {
  const { expected, cautious, verdict } = evaluation;
  const [gap, next] = expected.results.shortfalls;
  const cautiousGap = cautious.results.shortfalls[0];
  const short = gap !== undefined;

  return (
    <section
      className={`rounded-2xl border p-5 ${short ? 'border-red-300 bg-red-50' : verdict === 'holds' ? 'border-emerald-300 bg-emerald-50' : 'border-amber-300 bg-amber-50'}`}
    >
      <h1>
        <span className="block text-base font-medium">Money lasts until</span>{' '}
        <span className="block text-4xl font-bold tracking-tight" data-testid="money-lasts">
          {short ? `age ${years(gap.startAgeMonths)}` : `past age ${plan.planningAge}`}
        </span>
      </h1>
      <div className="mt-2 space-y-2 text-sm">
        {short && gap.lasting && (
          <p>
            From then on your income does not cover your spending, and your savings are used up. By
            age {plan.planningAge} you would be short of {money(gap.depth)} in total.
          </p>
        )}
        {short && !gap.lasting && (
          <p>
            Then you are short for {duration(gap.months)}, by up to {money(gap.depth)}. After that
            it recovers
            {next ? `, until money falls short again at ${years(next.startAgeMonths)}` : ''}.
          </p>
        )}
        {short && <p>Borrowing to fill the gap would cost more, because we add no interest.</p>}
        {verdict === 'holds' && (
          <p>It also holds if investments earn 2 points less and prices rise 1 point faster.</p>
        )}
        {verdict === 'expected-only' && cautiousGap && (
          <p>
            Only if things go as expected. If investments earn 2 points less and prices rise 1 point
            faster, money falls short at age {years(cautiousGap.startAgeMonths)}.
          </p>
        )}
        {short && cautiousGap && cautiousGap.startAgeMonths < gap.startAgeMonths && (
          <p>In the cautious case it falls short at age {years(cautiousGap.startAgeMonths)}.</p>
        )}
      </div>
    </section>
  );
}

function Answer({ title, value, children }: { title: string; value: string; children: ReactNode }) {
  return (
    <div className="py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="font-medium">{title}</h2>
        <p className="text-xl font-bold tabular-nums">{value}</p>
      </div>
      <p className="mt-0.5 text-sm text-muted-foreground">{children}</p>
    </div>
  );
}

function Answers({ plan, results: r }: { plan: Plan; results: Results }) {
  const { monthlyMargin: margin, bufferMonths: buffer, debtFree, retirement } = r;
  return (
    <Card>
      <div className="divide-y divide-border">
        <Answer
          title={margin < 0 ? 'Short each month' : 'Left each month'}
          value={money(Math.abs(margin))}
        >
          {margin < 0
            ? 'You spend more than comes in, averaged over the next 12 months.'
            : 'Before saving, averaged over the next 12 months.'}
        </Answer>
        <Answer
          title="Safety buffer"
          value={
            buffer === null ? '–' : buffer >= 100 ? '100+ months' : `${buffer.toFixed(1)} months`
          }
        >
          {buffer === null
            ? 'Add your spending to see how long your cash would last.'
            : buffer >= plan.bufferTarget
              ? `Your cash covers the ${plan.bufferTarget} months you aim for.`
              : `Your cash covers less than the ${plan.bufferTarget} months you aim for.`}
        </Answer>
        <Answer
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
          title="Missing in retirement"
          value={retirement === null ? '–' : `${money(retirement.gap)} a month`}
        >
          {retirement === null
            ? 'Retirement starts after the age you plan to.'
            : retirement.gap < 0.5
              ? `Your income covers your spending from ${years(retirement.startAgeMonths)}.`
              : `From ${years(retirement.startAgeMonths)}, savings must cover this. In today's euros.`}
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
        Balances from {monthName(plan.asOf)}. Prices rise {percent(plan.inflation)} a year. Amounts
        are after tax, in today&apos;s euros. This is not financial advice.
      </p>
      {results.reducedSavingMonths > 0 && (
        <p>
          In {duration(results.reducedSavingMonths)} of this plan there is not enough money to save
          as much as you entered, so less is saved.
        </p>
      )}
      <a
        href="#/help"
        onClick={(e) => {
          e.preventDefault();
          navigate('/help');
        }}
        className="inline-flex min-h-[44px] items-center font-semibold text-indigo-700 underline"
      >
        How this is worked out
      </a>
    </div>
  );
}
