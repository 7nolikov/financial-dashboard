import { Armchair, CreditCard, Umbrella, Wallet, type LucideIcon } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { exportPlan, withUndo } from '../components/actions';
import { Chart } from '../components/Chart';
import { Decisions } from '../components/Decisions';
import { Headline } from '../components/Headline';
import { outlook, type Evaluation, type Plan, type Results } from '../engine';
import { currentMonth } from '../state/clock';
import { addDecision } from '../state/decisions';
import { EXAMPLES } from '../state/examples';
import { nextSteps } from '../state/next-steps';
import { previewOf, useShown } from '../state/shown';
import { useStore } from '../state/store';
import { facts } from '../state/trial';
import type { Decision } from '../state/validate';
import { duration, money, monthName, percent, roughMoney, years } from '../ui/format';
import { Button, Card, Details, IconBadge, Notice, RowLink, TextLink } from '../ui/kit';
import { navigate, useMediaQuery } from '../ui/route';

export function Result({ plan, evaluation }: { plan: Plan; evaluation: Evaluation }) {
  const { preview, hasPlan } = useShown();
  const wide = useMediaQuery('(min-width: 1024px)');
  const decisions = useStore((s) => s.decisions);
  const lastCheckIn = useStore((s) => s.checkIns.at(-1));
  const { results } = evaluation.expected;
  const known = outlook(plan, evaluation) !== 'unknown';
  const chart = known && <Chart plan={plan} evaluation={evaluation} />;
  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4 lg:grid lg:h-full lg:max-w-[1500px] lg:grid-cols-[400px_minmax(0,1fr)] lg:gap-5 lg:space-y-0 lg:p-5">
      <div className="space-y-4 lg:-m-2 lg:min-h-0 lg:overflow-y-auto lg:p-2">
        {!hasPlan && preview?.summary && <Intro title={preview.title} summary={preview.summary} />}
        <Headline
          plan={plan}
          evaluation={evaluation}
          since={preview ? undefined : lastCheckIn}
          decisions={preview ? NONE : decisions}
        />
        <NextSteps plan={plan} evaluation={evaluation} />
        {!preview && <Decisions plan={plan} />}
        {!wide && chart}
        {known && <Answers plan={plan} results={results} wide={wide} />}
        {!preview && <Advice plan={plan} />}
        <Basis plan={plan} results={results} />
      </div>
      {wide && chart}
    </div>
  );
}

/** First visit: say what the app does, and let people switch between seven lives. */
function Intro({ title, summary }: { title: string; summary: string }) {
  const setPreview = useStore((s) => s.setPreview);
  return (
    <div className="px-1 pt-1">
      <p className="text-[1.7rem] font-bold leading-tight tracking-tight">
        Will your money cover your life?
      </p>
      <div
        role="group"
        aria-label="Example people"
        className="-mx-5 mt-2 flex gap-2 overflow-x-auto px-5 py-1 lg:mx-0 lg:flex-wrap lg:px-0"
      >
        {EXAMPLES.map((e) => (
          <button
            key={e.id}
            type="button"
            aria-pressed={e.title === title}
            onClick={() => setPreview(previewOf(e))}
            className={`min-h-[44px] shrink-0 whitespace-nowrap rounded-full border px-4 text-sm font-semibold ${e.title === title ? 'border-primary bg-primary text-white' : 'border-border bg-card hover:bg-muted'}`}
          >
            {e.short}
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-sm text-muted-foreground">
        <strong className="text-foreground">This is an example.</strong> {summary}.
      </p>
    </div>
  );
}

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

const NONE: Decision[] = [];

/** One thing to do now, and what comes after it. */
function NextSteps({ plan, evaluation }: { plan: Plan; evaluation: Evaluation }) {
  const setTrial = useStore((s) => s.setTrial);
  const { preview } = useShown();
  const own = useStore((s) => s.decisions);
  const decisions = preview ? NONE : own;
  const [first, ...later] = useMemo(
    () => nextSteps(plan, evaluation, currentMonth(), decisions),
    [plan, evaluation, decisions],
  );
  if (!first) return null;
  const { action, later: postpone } = first;
  const next = later.filter((s) => !s.status);
  const decideOn = (d: Decision) => {
    if (preview) navigate('/start/1');
    else {
      withUndo('Added to your decisions.', () =>
        useStore.getState().setDecisions(addDecision(own, d)),
      );
    }
  };
  return (
    <section className="rounded-2xl bg-accent p-5" data-testid="next-step">
      <p className="text-sm font-semibold text-primary">
        {first.status ? 'Where you stand' : 'Your next step'}
      </p>
      <h2 className="mt-0.5 text-xl font-bold leading-snug tracking-tight">{first.title}</h2>
      <p className="mt-1">{first.text}</p>
      {action && (
        <Button
          className="mt-3 w-full"
          onClick={() => {
            if (action.trial) setTrial(action.trial);
            if (action.to) navigate(action.to);
            if (action.decide) decideOn(action.decide);
          }}
        >
          {preview && action.decide ? 'Start my own plan' : action.label}
        </Button>
      )}
      {postpone && !preview && (
        <Button
          variant="secondary"
          className="mt-2 w-full"
          onClick={() => decideOn(postpone.decide)}
        >
          {postpone.label}
        </Button>
      )}
      {next.length > 0 && (
        <p className="mt-3 text-sm text-muted-foreground">
          <strong>After that:</strong>{' '}
          {next
            .slice(0, 2)
            .map((s) => lowerFirst(s.title))
            .join(', then ')}
          .
        </p>
      )}
    </section>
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

function Answers({ plan, results: r, wide }: { plan: Plan; results: Results; wide: boolean }) {
  const euros = useStore((s) => s.euros);
  const isRough = useStore((s) => s.rough);
  const { preview } = useShown();
  const rough = isRough && !preview;
  const { monthlyMargin: margin, bufferMonths: buffer, debtFree, retirement } = r;
  const { saving, working, stopsSoon, deficit } = facts(plan);
  const overspends = working && deficit >= 1;
  // Once someone lives on a pension, the first answer already says what savings cover.
  const ahead = retirement === null || retirement.startAgeMonths > r.ageMonths;
  return (
    <Card className="!py-2">
      <Details title="Money each month, buffer and debt" open={wide}>
        <div className="divide-y divide-border">
          <Answer
            icon={Wallet}
            title={
              margin >= 0
                ? 'Left each month'
                : overspends
                  ? 'Short each month'
                  : 'From savings each month'
            }
            value={money(Math.abs(margin))}
          >
            {margin < 0
              ? stopsSoon
                ? 'Averaged over the next 12 months, in which your pay ends.'
                : 'More goes out than comes in, averaged over the next 12 months.'
              : saving > 0
                ? `Averaged over the next 12 months. You plan to save ${money(saving)} of it.`
                : `Averaged over the next 12 months. The plan keeps it in cash at ${percent(plan.cashRate)}.`}
          </Answer>
          <Answer
            icon={Umbrella}
            title="Safety buffer"
            value={
              buffer === null ? '–' : buffer >= 100 ? '100+ months' : `${buffer.toFixed(1)} months`
            }
          >
            {buffer !== null && (
              <span
                aria-hidden
                className="my-1.5 block h-1.5 overflow-hidden rounded-full bg-muted"
              >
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
          {debtFree.status !== 'none' && (
            <Answer
              icon={CreditCard}
              title="Debt-free"
              value={
                debtFree.status === 'age' ? `Age ${years(debtFree.ageMonths)}` : 'Not in this plan'
              }
            >
              {debtFree.status === 'age'
                ? `In ${duration(debtFree.ageMonths - r.ageMonths)}, with the payments you entered.`
                : `Still in debt at ${plan.planningAge} with the payments you entered.`}
            </Answer>
          )}
          {ahead && (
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
            </Answer>
          )}
        </div>
      </Details>
      {rough && (
        <Details title="Make this estimate exact">
          <RowLink to="/plan/debts/new" title="Add a debt" detail="A loan, a mortgage or a card" />
          <RowLink to="/plan/home" title="Add your home" />
          <RowLink to="/plan/investments/new" title="Add investments or a workplace pension" />
        </Details>
      )}
    </Card>
  );
}

/** How to keep the plan safe. */
function Advice({ plan }: { plan: Plan }) {
  const tipSeen = useStore((s) => s.safetyTipSeen);
  const markTipSeen = useStore((s) => s.markSafetyTipSeen);

  if (tipSeen) return null;
  return (
    <Notice>
      <p>
        <strong>Keep your plan safe.</strong> It is stored only in this browser. Safari can delete
        it after about a week of use without a visit. Save a copy, or choose “Add to Home Screen” in
        your browser&apos;s menu.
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
  );
}

function Basis({ plan, results }: { plan: Plan; results: Results }) {
  return (
    <div className="space-y-1 px-1 text-sm text-muted-foreground">
      <p>
        Balances from {monthName(plan.asOf)}. Amounts are after tax. This is not financial advice.
      </p>
      <Details title="What we assume">
        <div className="space-y-2">
          <p>
            We assume that pay, pensions and spending all rise with prices,{' '}
            {percent(plan.inflation)} a year. Real pensions can rise more slowly: to see the harder
            case, open yours in My plan and tick “The amount never rises with prices”.
          </p>
          {results.reducedSavingMonths > 0 && (
            <p>
              In {duration(results.reducedSavingMonths)} of this plan there is not enough money to
              save as much as you entered, so less is saved.
            </p>
          )}
        </div>
      </Details>
      <TextLink to="/help">How this is worked out</TextLink>
    </div>
  );
}
