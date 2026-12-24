import { CalendarPlus, X } from 'lucide-react';
import type { Plan } from '../engine';
import { canWithdraw, describeDecision, isCounted, withdraw } from '../state/decisions';
import { hasPension } from '../state/next-steps';
import { useStore } from '../state/store';
import { facts } from '../state/trial';
import type { Decision } from '../state/validate';
import { duration, money, monthName } from '../ui/format';
import { Button, Card } from '../ui/kit';
import { remind, withUndo } from './actions';

/** What this person has decided to do: a promise to themselves, not yet a fact. */
export function Decisions({ plan }: { plan: Plan }) {
  const decisions = useStore((s) => s.decisions);
  const setDecisions = useStore((s) => s.setDecisions);
  const keepChanges = useStore((s) => s.keepChanges);
  if (decisions.length === 0) return null;
  const open = decisions.filter((d) => !d.done);

  const remove = (d: Decision) =>
    withUndo(
      isCounted(d) && canWithdraw(d) && !d.done
        ? 'Decision removed. Your plan no longer counts on it.'
        : 'Decision removed.',
      () =>
        keepChanges(
          // Something that has already happened stays in the plan.
          d.done ? plan : withdraw(plan, d),
          decisions.filter((x) => x !== d),
        ),
    );

  return (
    <Card>
      <h2 className="text-lg font-bold tracking-tight">My decisions</h2>
      <p className="text-sm text-muted-foreground">
        {open.some(isCounted)
          ? 'Your result already counts on these. Tick them off once they are real.'
          : open.length > 0
            ? 'Tick them off once they are done.'
            : 'All done. Well done!'}
      </p>
      <ul className="mt-2 divide-y divide-border">
        {decisions.map((d, i) => {
          const text = describeDecision(d);
          return (
            <li key={i} className="flex items-center gap-1 py-1">
              <label className="flex min-h-[44px] min-w-0 flex-1 cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  checked={d.done}
                  onChange={(e) =>
                    setDecisions(
                      decisions.map((x) => (x === d ? { ...x, done: e.target.checked } : x)),
                    )
                  }
                  className="h-5 w-5 shrink-0 accent-primary"
                />
                <span className="min-w-0 break-words">
                  <span className={d.done ? 'text-muted-foreground line-through' : 'font-medium'}>
                    {text}
                  </span>
                  {!d.done && (
                    <span className="block text-sm text-muted-foreground">
                      {progress(d, plan) ?? `Decided in ${monthName(d.since)}`}
                    </span>
                  )}
                </span>
              </label>
              <button
                type="button"
                aria-label={`Remove: ${text}`}
                onClick={() => remove(d)}
                className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted"
              >
                <X aria-hidden className="h-5 w-5" />
              </button>
            </li>
          );
        })}
      </ul>
      <Button variant="secondary" className="mt-2 w-full" onClick={remind}>
        <CalendarPlus aria-hidden className="h-5 w-5" />
        Remind me in 6 months
      </Button>
    </Card>
  );
}

function progress(d: Decision, plan: Plan): string | null {
  if (d.kind === 'pension') {
    return hasPension(plan)
      ? 'It is in your plan now.'
      : 'Your national pension statement shows it.';
  }
  if (d.kind !== 'buffer') return null;
  if (plan.cash >= d.amount) return `You have it: ${money(plan.cash)} in cash.`;
  const { room } = facts(plan);
  const wait = room >= 10 ? Math.ceil((d.amount - plan.cash) / room) : null;
  return `${money(plan.cash)} so far${wait !== null && wait <= 120 ? `, about ${duration(wait)} to go` : ''}`;
}
