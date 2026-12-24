import { ArrowDown, ArrowUp, Minus, Plus, Scale } from 'lucide-react';
import { useMemo } from 'react';
import { evaluate } from '../engine';
import { impact, type Impact } from '../state/answer';
import { testLife, type Lived } from '../state/lived';
import {
  applyLife,
  blockedNow,
  describeKind,
  isTest,
  otherPath,
  type ChoiceKind,
  type Laid,
} from '../state/life';
import { useShown } from '../state/shown';
import { Button, Card, Choice as Switch, IconBadge } from '../ui/kit';
import { navigate } from '../ui/route';
import { changeLife } from './actions';
import { LIFE_ICONS } from './life-icons';

const TONES = {
  better: { icon: ArrowUp, className: 'text-good' },
  worse: { icon: ArrowDown, className: 'text-care' },
  same: { icon: Minus, className: 'text-muted-foreground' },
};

export function ImpactLine({ impact: { text, tone } }: { impact: Impact }) {
  const { icon: Icon, className } = TONES[tone];
  return (
    <span className={`flex items-start gap-1 text-sm font-medium ${className}`}>
      <Icon aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
      {text}
    </span>
  );
}

const FIRST: ChoiceKind[] = ['home', 'child', 'newjob', 'retire', 'partner'];

/** The decisions of a life, what each of them does, and what could go wrong. */
export function LifeCard({ lived }: { lived: Lived }) {
  const { life } = useShown();
  const { base, path, steps, plan, evaluation } = lived;
  const two = otherPath(life) !== undefined;

  const decisions = useMemo(
    () =>
      steps.map((step) => {
        if (step.blocked) return { step, impact: null };
        const without = applyLife(
          base,
          path.filter((c) => c !== step.choice),
        );
        return { step, impact: impact(evaluate(without), evaluation, plan) };
      }),
    [base, path, steps, plan, evaluation],
  );
  const tests = useMemo(
    () => life.tests.map((test) => ({ test, ...testLife(lived, test) })),
    [life.tests, lived],
  );
  const chips = FIRST.filter((k) => blockedNow(plan, k, path) === null).slice(0, 4);

  return (
    <Card className="overflow-hidden !p-0">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 pt-1.5">
        <h2 className="text-lg font-bold tracking-tight">Big decisions</h2>
        <button
          type="button"
          onClick={() => navigate('/life/add')}
          className="inline-flex min-h-[44px] items-center gap-1.5 font-semibold text-primary"
        >
          <Plus aria-hidden className="h-5 w-5" />
          Add
        </button>
        {two && (
          <Switch
            label="Path to show"
            className="mb-2 w-full"
            value={String(life.at)}
            onChange={(at) => changeLife(null, { ...life, at: Number(at) })}
            options={[
              ['0', 'Path A'],
              ['1', 'Path B'],
            ]}
          />
        )}
      </div>
      {decisions.length === 0 && (
        <div className="px-4 pb-3">
          <p className="text-sm text-muted-foreground">
            {two ? 'Nothing is decided in this path.' : 'What lies ahead? Try it out:'}
          </p>
          <div className="-mx-4 mt-1 flex gap-2 overflow-x-auto px-4 py-1">
            {chips.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => navigate(`/life/new/${k}`)}
                className="min-h-[44px] shrink-0 whitespace-nowrap rounded-full border border-border px-3.5 text-sm font-semibold hover:bg-muted"
              >
                {describeKind(k).title}
              </button>
            ))}
          </div>
        </div>
      )}
      <ul className="divide-y divide-border" data-testid="life-decisions">
        {decisions.map(({ step, impact: effect }) => (
          <Row key={step.choice.id} step={step} effect={effect} />
        ))}
      </ul>
      {tests.length > 0 && (
        <>
          <p className="border-t border-border bg-muted px-4 py-2 text-sm">
            <strong>If things go wrong.</strong> Tests, not counted in your result.
          </p>
          <ul className="divide-y divide-border" data-testid="life-tests">
            {tests.map(({ test, step, effect }) => (
              <Row key={test.id} step={step} effect={effect} />
            ))}
          </ul>
        </>
      )}
      {(decisions.length > 0 || two) && (
        <div className="border-t border-border p-3">
          <Button variant="secondary" className="w-full" onClick={() => navigate('/life/compare')}>
            <Scale aria-hidden className="h-5 w-5" />
            {two ? 'Compare the two paths' : 'Compare with another path'}
          </Button>
        </div>
      )}
    </Card>
  );
}

function Row({ step, effect }: { step: Laid; effect: Impact | null }) {
  const { choice, values, blocked } = step;
  const { title, detail } = describeKind(choice.kind);
  return (
    <li>
      <button
        type="button"
        onClick={() => navigate(`/life/edit/${choice.id}`)}
        className="flex min-h-[60px] w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-muted"
      >
        <IconBadge icon={LIFE_ICONS[choice.kind]} />
        <span className="min-w-0 flex-1">
          <span className="block font-medium">
            {title}
            {isTest(choice) && <span className="sr-only"> (test)</span>}
          </span>
          <span className="block text-sm text-muted-foreground">
            Age {values['age']} · {detail(values)}
          </span>
          {blocked ? (
            <span className="block text-sm font-medium text-care">Not counted. {blocked}</span>
          ) : (
            effect && <ImpactLine impact={effect} />
          )}
        </span>
      </button>
    </li>
  );
}
