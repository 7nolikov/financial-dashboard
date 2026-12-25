import { Armchair, CreditCard, Umbrella, Wallet, type LucideIcon } from 'lucide-react';
import { Suspense, useMemo, type ReactNode } from 'react';
import { exportPlan, withUndo } from '../components/actions';
import { Decisions } from '../components/Decisions';
import { Headline } from '../components/Headline';
import { LifeCard } from '../components/LifeCard';
import { LIFE_ICONS } from '../components/life-icons';
import { outlook, type Plan, type Results } from '../engine';
import { currentMonth } from '../state/clock';
import { addDecision } from '../state/decisions';
import { EXAMPLES } from '../state/examples';
import { foldRetirement } from '../state/life';
import type { Lived } from '../state/lived';
import { nextSteps } from '../state/next-steps';
import { previewOf, useShown } from '../state/shown';
import { useStore } from '../state/store';
import { facts } from '../state/trial';
import type { Decision } from '../state/validate';
import { duration, money, monthName, percent, roughMoney, years } from '../ui/format';
import { Button, Card, Details, IconBadge, Notice, TextLink } from '../ui/kit';
import { lazyScreen } from '../ui/lazy-screen';
import { navigate, useMediaQuery } from '../ui/route';

/** The heaviest part of the screen: the answer above it does not wait for it. */
const Chart = lazyScreen(
  () => import('../components/Chart'),
  (m) => m.Chart,
);

export function Result({ lived }: { lived: Lived }) {
  const { plan, evaluation, steps, other } = lived;
  const { preview, hasPlan } = useShown();
  const wide = useMediaQuery('(min-width: 1024px)');
  const decisions = useStore((s) => s.decisions);
  const rough = useStore((s) => s.rough);
  const lastCheckIn = useStore((s) => s.checkIns.at(-1));
  const { results } = evaluation.expected;
  const known = outlook(plan, evaluation) !== 'unknown';
  const marks = useMemo(
    () =>
      steps
        .filter((s) => !s.blocked)
        .map((s) => ({ age: s.values['age']!, icon: LIFE_ICONS[s.choice.kind] })),
    [steps],
  );
  const chart = known && (
    // As high as the chart itself, so nothing moves when it arrives.
    <Suspense fallback={<Card className="h-[480px]"> </Card>}>
      <Chart
        plan={plan}
        evaluation={evaluation}
        before={other ?? undefined}
        beforeName="The other path"
        marks={marks}
        onAdd={(age) => navigate(`/life/add/${age}`)}
      />
    </Suspense>
  );
  return (
    <div className="mx-auto max-w-2xl p-4 lg:grid lg:h-full lg:max-w-[1500px] lg:grid-cols-[400px_minmax(0,1fr)] lg:gap-5 lg:space-y-0 lg:p-5">
      <div className="space-y-3 lg:space-y-4 lg:-m-2 lg:min-h-0 lg:overflow-y-auto lg:p-2">
        {!hasPlan && preview?.summary && <Intro title={preview.title} summary={preview.summary} />}
        <Headline
          lived={lived}
          since={preview ? undefined : lastCheckIn}
          decisions={preview ? NONE : decisions}
          rough={rough && !preview}
        />
        {!wide && chart}
        {known && <LifeCard lived={lived} />}
        <NextSteps lived={lived} />
        {!preview && <Decisions plan={lived.base} />}
        {known && <Answers plan={plan} results={results} wide={wide} />}
        {!preview && <Advice plan={lived.base} />}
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
      <p className="text-[1.1rem] font-bold leading-tight tracking-tight lg:text-[1.3rem]">
        Try big decisions before you make them
      </p>
      <div
        role="group"
        aria-label="Example people"
        className="-mx-5 mt-1 flex gap-2 overflow-x-auto px-5 py-1 lg:mx-0 lg:flex-wrap lg:gap-1.5 lg:px-0"
      >
        {EXAMPLES.map((e) => (
          <button
            key={e.id}
            type="button"
            aria-pressed={e.title === title}
            onClick={() => setPreview(previewOf(e))}
            className={`min-h-[44px] shrink-0 whitespace-nowrap rounded-full border px-4 text-sm lg:px-3 font-semibold ${e.title === title ? 'border-primary bg-primary text-white' : 'border-border bg-card hover:bg-muted'}`}
          >
            {e.short}
          </button>
        ))}
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        <strong className="text-foreground">This is an example.</strong> {summary}.
      </p>
    </div>
  );
}

const NONE: Decision[] = [];

/** One thing to do now. What comes after it appears when this is done. */
function NextSteps({ lived: { base, path, evaluation } }: { lived: Lived }) {
  const setTrial = useStore((s) => s.setTrial);
  const { preview } = useShown();
  const own = useStore((s) => s.decisions);
  const decisions = preview ? NONE : own;
  const [first] = useMemo(() => {
    const now = foldRetirement(base, path);
    return nextSteps(now.plan, evaluation, currentMonth(), decisions, now.path);
  }, [base, path, evaluation, decisions]);
  if (!first) return null;
  const { action, later: postpone } = first;
  const decideOn = (d: Decision) => {
    if (preview) navigate('/start/1');
    else {
      withUndo('Added to your to-do list.', () =>
        useStore.getState().setDecisions(addDecision(own, d)),
      );
    }
  };
  return (
    <section className="rounded-2xl bg-accent p-4" data-testid="next-step">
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
        <TextLink to="/help">How this is worked out</TextLink>
      </Details>
    </div>
  );
}
