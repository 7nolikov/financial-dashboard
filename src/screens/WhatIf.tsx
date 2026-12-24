import {
  Baby,
  Briefcase,
  Clock,
  HeartHandshake,
  House,
  Receipt,
  RotateCcw,
  type LucideIcon,
} from 'lucide-react';
import { useDeferredValue, useMemo, useState } from 'react';
import { withUndo } from '../components/actions';
import { Chart } from '../components/Chart';
import { OutlookBadge } from '../components/Headline';
import { LifeBar } from '../components/LifeBar';
import { evaluate, outlook, type Evaluation, type Plan } from '../engine';
import { currentMonth } from '../state/clock';
import { addDecision, alreadyDecided, decide } from '../state/decisions';
import { useShown } from '../state/shown';
import { useStore } from '../state/store';
import {
  LIFE_EVENTS,
  NO_TRIAL,
  PENSION_LOSS_PER_YEAR,
  applyTrial,
  eventValues,
  facts,
  findWays,
  isEmpty,
  keepable,
  leverLimits,
  payoff,
  type EventId,
  type Goal,
  type Trial,
} from '../state/trial';
import { lastsUntil } from '../state/lasts';
import { DEFAULTS } from '../state/validate';
import { verdict } from '../state/verdict';
import { duration, money, percent, roughMoney, years } from '../ui/format';
import { Button, Card, Details, IconBadge, TextLink } from '../ui/kit';
import { navigate, useMediaQuery } from '../ui/route';
import { Slider } from '../ui/slider';

/** Play with the plan on screen and see at once what it does. Nothing is saved until asked. */
export function WhatIf({ plan, evaluation }: { plan: Plan; evaluation: Evaluation }) {
  const trial = useStore((s) => s.trial);
  const wide = useMediaQuery('(min-width: 1024px)');
  const tried = useMemo(() => applyTrial(plan, trial), [plan, trial]);
  const after = useMemo(() => evaluate(tried), [tried]);
  const empty = isEmpty(trial);
  if (outlook(plan, evaluation) === 'unknown') {
    return (
      <div className="mx-auto max-w-lg space-y-4 p-4 pt-6">
        <h1 className="text-[1.7rem] font-bold leading-tight tracking-tight">
          First add what you spend
        </h1>
        <p>Then you can move sliders here and see what each change does.</p>
        <Button onClick={() => navigate('/plan/expenses/new')}>Add spending</Button>
      </div>
    );
  }
  const chart = empty ? (
    <Chart plan={plan} evaluation={evaluation} />
  ) : (
    <Chart plan={tried} evaluation={after} before={evaluation} />
  );

  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4 pt-0 lg:grid lg:h-full lg:max-w-[1500px] lg:grid-cols-[400px_minmax(0,1fr)] lg:gap-5 lg:space-y-0 lg:p-5">
      <div className="space-y-4 lg:-m-2 lg:min-h-0 lg:overflow-y-auto lg:p-2 lg:pt-0">
        <Outcome plan={plan} tried={tried} trial={trial} before={evaluation} after={after} />
        <Levers plan={plan} trial={trial} />
        <Ways plan={plan} trial={trial} />
        <Events plan={plan} trial={trial} wide={wide} />
        <div className="px-1 text-sm text-muted-foreground">
          <p>
            This compares choices; it is not financial advice. Investing here assumes{' '}
            {percent(DEFAULTS.investmentRate)} a year, which nobody can promise.
          </p>
          <TextLink to="/help">How this is worked out</TextLink>
        </div>
      </div>
      {wide ? chart : <div>{chart}</div>}
    </div>
  );
}

const lasts = (e: Evaluation, plan: Plan, which: 'expected' | 'cautious' = 'expected') => {
  const { shortfalls, ageMonths } = e[which].results;
  return lastsUntil(shortfalls[0]?.startAgeMonths, ageMonths, plan.planningAge);
};

/** What else a change does, for when the age alone would look as if it did nothing. */
function effect(plan: Plan, tried: Plan, before: Evaluation, after: Evaluation): string | null {
  const [was, now] = [before.expected.results, after.expected.results];
  if (was.debtFree.status === 'age' && now.debtFree.status !== 'never') {
    const end = now.debtFree.status === 'age' ? now.debtFree.ageMonths : now.ageMonths;
    const sooner = was.debtFree.ageMonths - end;
    const interest = (p: Plan) =>
      p.debts.reduce((total, d) => total + (payoff(d)?.interest ?? 0), 0);
    const saved = interest(plan) - interest(tried);
    if (sooner > 0 || saved >= 1) {
      return `${sooner > 0 ? `Debt-free ${duration(sooner)} sooner` : 'Same end of debt'}${saved >= 1 ? `, about ${roughMoney(saved)} less interest` : ''}`;
    }
  }
  const more = now.monthlyMargin - was.monthlyMargin;
  return Math.abs(more) >= 1
    ? `${money(Math.abs(more))} ${more > 0 ? 'more' : 'less'} left each month`
    : null;
}

/** Stays in view, so the effect is seen, and can be kept, while a slider moves. */
function Outcome({
  plan,
  tried,
  trial,
  before,
  after,
}: {
  plan: Plan;
  tried: Plan;
  trial: Trial;
  before: Evaluation;
  after: Evaluation;
}) {
  const setTrial = useStore((s) => s.setTrial);
  const { preview } = useShown();
  const empty = isEmpty(trial);
  const [was, now] = [lasts(before, plan), lasts(after, plan)];
  const lead = now.until === Infinity || now.soon ? 'Money lasts' : 'Money lasts until';
  const { trial: real, testsLeftOut } = keepable(trial);
  const extra = empty ? null : effect(plan, tried, before, after);
  return (
    <div className="sticky top-0 z-20 -mx-4 bg-background px-4 pb-1 pt-3 lg:-mx-2 lg:px-2 lg:pt-2">
      <Card className="!py-3">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <div role="status">
            <p aria-hidden className="text-sm font-medium text-muted-foreground">
              {lead}
            </p>
            <h1 className="text-2xl font-bold leading-tight tracking-tight">
              <span className="sr-only">{lead} </span>
              <span data-testid="what-if-lasts" data-until={now.until}>
                {now.text}
              </span>
              {!empty && was.text !== now.text && (
                <span className="ml-2 text-base font-medium text-muted-foreground">
                  was {was.text}
                </span>
              )}
            </h1>
            <p className="text-sm text-muted-foreground">
              Cautious case: {lasts(after, plan, 'cautious').text}
            </p>
          </div>
          <OutlookBadge state={verdict(tried, after)} />
        </div>
        {extra && (
          <p className="mt-1 text-sm font-medium" data-testid="what-if-effect">
            {extra}
          </p>
        )}
        <LifeBar plan={tried} results={after.expected.results} compact />
        {!empty && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {!preview && !isEmpty(real) && <Keep plan={plan} trial={real} left={testsLeftOut} />}
            <button
              type="button"
              onClick={() => setTrial(NO_TRIAL)}
              className="inline-flex min-h-[44px] items-center gap-2 px-1 text-sm font-semibold text-primary"
            >
              <RotateCcw aria-hidden className="h-4 w-4" />
              Undo all
            </button>
          </div>
        )}
      </Card>
    </div>
  );
}

function Levers({ plan, trial }: { plan: Plan; trial: Trial }) {
  const setTrial = useStore((s) => s.setTrial);
  const f = facts(plan);
  const limits = leverLimits(plan, trial);
  const set = (change: Partial<Trial>) => setTrial({ ...trial, ...change });
  const invest = Math.min(trial.invest, limits.invest);
  const retireAt = trial.retireAt ?? plan.retirementAge;

  return (
    <Card className="space-y-4">
      <h2 className="text-lg font-bold tracking-tight">What could you change?</h2>
      {limits.spend > 0 && (
        <Slider
          label="Everyday spending"
          text={`${money(f.everyday + trial.spend)} a month`}
          detail={
            trial.spend
              ? `${money(Math.abs(trial.spend))} ${trial.spend < 0 ? 'less' : 'more'} than now, for life.`
              : undefined
          }
          value={trial.spend}
          min={-limits.spend}
          max={limits.spend}
          step={10}
          onChange={(spend) => set({ spend })}
        />
      )}
      {(f.working || trial.earn > 0) &&
        !f.retired &&
        (limits.invest >= 10 ? (
          <Slider
            label="Invest more"
            text={`${money(invest)} a month`}
            detail={`Up to ${money(limits.invest)} is left each month. It now stays in cash at ${percent(plan.cashRate)}.`}
            value={invest}
            min={0}
            max={limits.invest}
            step={10}
            onChange={(n) => set({ invest: n })}
          />
        ) : (
          <div>
            <p className="font-semibold">Invest more</p>
            <p className="text-sm text-muted-foreground">
              Nothing is left each month to invest yet. Spending less or earning more makes room.
            </p>
          </div>
        ))}
      {limits.retire && (
        <Slider
          label="Stop working"
          text={`at ${retireAt}`}
          detail={
            retireAt === plan.retirementAge
              ? undefined
              : retireAt < plan.retirementAge
                ? `Counts a state pension about ${percent((plan.retirementAge - retireAt) * PENSION_LOSS_PER_YEAR)} lower. Your pension office knows the real amount.`
                : 'Your state pension is kept the same here. Working longer may raise it.'
          }
          value={retireAt}
          min={limits.retire.min}
          max={limits.retire.max}
          step={1}
          onChange={(n) => set({ retireAt: n === plan.retirementAge ? undefined : n })}
        />
      )}
      <Slider
        label={f.betweenJobs ? 'Pay from a new job' : 'Extra income'}
        text={`${money(trial.earn)} a month`}
        detail={
          f.retired
            ? 'For example a benefit you have not claimed, or a room to let.'
            : f.betweenJobs && f.otherIncome > 0
              ? 'After tax. If a benefit ends when you work, give it an end age in My plan.'
              : 'After tax, from now until you stop working.'
        }
        value={trial.earn}
        min={0}
        max={limits.earn.max}
        step={limits.earn.step}
        onChange={(earn) => set({ earn })}
      />
      {f.costliest && limits.payDebt >= 10 && (
        <Slider
          label={`Pay more on “${f.costliest.label}”`}
          text={`${money(Math.min(trial.payDebt, limits.payDebt))} a month`}
          detail={`On top of ${money(f.costliest.payment)}. This debt costs ${percent(f.costliest.rate)} a year.`}
          value={Math.min(trial.payDebt, limits.payDebt)}
          min={0}
          max={limits.payDebt}
          step={10}
          onChange={(payDebt) => set({ payDebt })}
        />
      )}
      {f.costliest && limits.clearDebt > 0 && (
        <label className="flex min-h-[44px] items-center gap-3">
          <input
            type="checkbox"
            checked={trial.clearDebt}
            onChange={(e) => set({ clearDebt: e.target.checked })}
            className="h-5 w-5 shrink-0 accent-primary"
          />
          <span>
            Repay {money(limits.clearDebt)} of “{f.costliest.label}” from savings, and keep your{' '}
            {plan.bufferTarget}-month buffer
          </span>
        </label>
      )}
      {limits.cash > 0 && (
        <label className="flex min-h-[44px] items-center gap-3">
          <input
            type="checkbox"
            checked={trial.investCash}
            onChange={(e) => set({ investCash: e.target.checked })}
            className="h-5 w-5 shrink-0 accent-primary"
          />
          <span>
            Invest {money(limits.cash)} of cash, and keep your {plan.bufferTarget}-month buffer
            <span className="block text-sm text-muted-foreground">
              Investments can fall just when you need the money.
            </span>
          </span>
        </label>
      )}
    </Card>
  );
}

const GOALS: Record<Goal, (age: number) => { title: string; text: string }> = {
  expected: (age) => ({
    title: `Ways to reach ${age}`,
    text: 'The smallest change of each kind, if things go as expected. Tap one to try it.',
  }),
  cautious: (age) => ({
    title: 'Ways to be safer',
    text: `The smallest change of each kind that also lasts to ${age} in the cautious case. Tap one to try it.`,
  }),
  room: (age) => ({
    title: 'What you could afford',
    text: `Each of these on its own still lasts to ${age}, even in the cautious case. Tap one to try it.`,
  }),
};

function Ways({ plan, trial }: { plan: Plan; trial: Trial }) {
  const setTrial = useStore((s) => s.setTrial);
  const events = useDeferredValue(trial.events);
  const { preview } = useShown();
  const own = useStore((s) => s.decisions);
  const { goal, ways } = useMemo(
    () => findWays(plan, { ...NO_TRIAL, events }, alreadyDecided(preview ? [] : own)),
    [plan, events, preview, own],
  );
  const { title, text } = GOALS[goal](plan.planningAge);
  if (ways.length === 0) return null;
  return (
    <Card className="overflow-hidden !p-0">
      <div className="px-4 pb-2 pt-4">
        <h2 className="text-lg font-bold tracking-tight">{title}</h2>
        <p className="text-sm text-muted-foreground">{text}</p>
      </div>
      <div className="divide-y divide-border">
        {ways.map((w) => {
          const on = Object.entries(w.levers).every(([k, v]) => trial[k as keyof Trial] === v);
          return (
            <button
              key={w.id}
              type="button"
              aria-pressed={on}
              onClick={() => setTrial({ ...NO_TRIAL, events: trial.events, ...w.levers })}
              className={`flex min-h-[52px] w-full flex-wrap items-center justify-between gap-x-3 px-4 py-2.5 text-left ${on ? 'bg-accent' : 'hover:bg-muted'}`}
            >
              <span className="min-w-0 flex-1 basis-48 font-medium">
                {w.title}
                {w.id === 'mix' && (
                  <span className="block text-sm font-normal text-muted-foreground">
                    A little of each
                  </span>
                )}
                {w.note && (
                  <span className="block text-sm font-normal text-muted-foreground">{w.note}</span>
                )}
              </span>
              <span
                className={`text-sm font-semibold ${w.shortAt === null ? 'text-good' : 'text-muted-foreground'}`}
              >
                {w.shortAt === null
                  ? `lasts past ${plan.planningAge}`
                  : `only until ${years(w.shortAt)}`}
              </span>
            </button>
          );
        })}
      </div>
    </Card>
  );
}

const EVENT_ICONS: Record<EventId, LucideIcon> = {
  child: Baby,
  home: House,
  job: Briefcase,
  'part-time': Clock,
  cost: Receipt,
  care: HeartHandshake,
};

function Events({ plan, trial, wide }: { plan: Plan; trial: Trial; wide: boolean }) {
  const [open] = useState(() => wide || Object.keys(trial.events).length > 0);
  const setTrial = useStore((s) => s.setTrial);
  // Limits follow the changed plan, for example a later end of work.
  const base = applyTrial(plan, { ...trial, events: {} });
  const f = facts(base);
  return (
    <Card className="!py-2">
      <Details title="What if life changes?" open={open}>
        <p className="text-sm text-muted-foreground">
          A child, a home, a lost job, care. Switch on what might happen. The amounts are only
          starting points.
        </p>
        <div className="-mx-4 divide-y divide-border">
          {LIFE_EVENTS.filter((e) => e.offered(base, f)).map((e) => {
            const on = trial.events[e.id] !== undefined;
            const params = e.params(base, f);
            const values = eventValues(params, trial.events[e.id]);
            const change = (next: Record<string, number> | null) => {
              const events = { ...trial.events };
              if (next) events[e.id] = next;
              else delete events[e.id];
              setTrial({ ...trial, events });
            };
            return (
              <div key={e.id}>
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  onClick={() => change(on ? null : values)}
                  className="flex min-h-[60px] w-full items-center gap-3 px-4 py-2 text-left hover:bg-muted"
                >
                  <IconBadge icon={EVENT_ICONS[e.id]} />
                  <span className="min-w-0 flex-1 font-medium">{e.title}</span>
                  <span
                    aria-hidden
                    className={`flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors ${on ? 'justify-end bg-primary' : 'bg-[#83958e]'}`}
                  >
                    <span className="h-6 w-6 rounded-full bg-card shadow-card" />
                  </span>
                </button>
                {on && (
                  <div className="space-y-3 px-4 pb-4 pt-1">
                    <p className="text-sm text-muted-foreground">{e.note}</p>
                    {params.map((p) => (
                      <Slider
                        key={p.name}
                        label={p.label}
                        text={
                          p.unit === 'money'
                            ? money(values[p.name]!)
                            : p.unit === 'percent'
                              ? `${values[p.name]}%`
                              : String(values[p.name])
                        }
                        value={values[p.name]!}
                        min={p.min}
                        max={p.max}
                        step={p.step}
                        onChange={(n) => change({ ...values, [p.name]: n })}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Details>
    </Card>
  );
}

/** Bad luck can be tested, but only what someone can decide goes into the plan. */
function Keep({ plan, trial, left }: { plan: Plan; trial: Trial; left: boolean }) {
  const keepChanges = useStore((s) => s.keepChanges);
  const decisions = useStore((s) => s.decisions);
  return (
    <Button
      onClick={() => {
        withUndo(
          `Your plan now includes these changes.${left ? ' Losing a job or needing care was only a test, so it is left out.' : ''}`,
          () => {
            const kept = decide(plan, trial, currentMonth());
            keepChanges(kept.plan, kept.decisions.reduce(addDecision, decisions));
          },
        );
        navigate('/');
      }}
    >
      Keep in my plan
    </Button>
  );
}
