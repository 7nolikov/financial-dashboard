import type { Case, Plan } from '../engine';
import { workSpan } from '../state/trial';
import { years } from '../ui/format';

/**
 * The plan as one line from today to the planning age: working, retired, and the
 * stretches where money is short. The text beside it says the same in words.
 */
export function LifeBar({
  plan,
  results,
  compact = false,
}: {
  plan: Plan;
  results: Case['results'];
  /** Without the legend, where space is short. */
  compact?: boolean;
}) {
  const from = results.ageMonths;
  const to = Math.max(from + 1, plan.planningAge * 12);
  const at = (month: number) => Math.min(100, Math.max(0, ((month - from) / (to - from)) * 100));
  const work = workSpan(plan);
  const [workFrom, retire] = work ? [at(work.from), at(work.to)] : [0, 0];
  const gap = results.shortfalls[0];
  const gapAt = gap ? at(gap.startAgeMonths) : null;
  /** Labels need room: 14% of the bar is about 40 px on the smallest phone. */
  const fits = (p: number, others: number[]) => others.every((o) => Math.abs(p - o) >= 14);

  return (
    <div aria-hidden className={compact ? 'mt-2' : 'mt-4'}>
      <div className="relative h-3 overflow-hidden rounded-full bg-primary/35">
        <div
          className="absolute inset-y-0 bg-primary"
          style={{ left: `${workFrom}%`, width: `${retire - workFrom}%` }}
        />
        {results.shortfalls.map((s) => (
          <div
            key={s.startAgeMonths}
            className="absolute inset-y-0 min-w-[4px] border-l-2 border-card bg-short"
            style={{
              left: `${at(s.startAgeMonths)}%`,
              width: `${at(s.startAgeMonths + s.months) - at(s.startAgeMonths)}%`,
            }}
          />
        ))}
      </div>
      <div className="relative mt-1.5 h-5 text-sm tabular-nums text-muted-foreground">
        <span className="absolute left-0">{years(from)}</span>
        {gapAt !== null && fits(gapAt, [0, 100]) && (
          <span
            className="absolute -translate-x-1/2 font-bold text-short"
            style={{ left: `${gapAt}%` }}
          >
            {years(gap!.startAgeMonths)}
          </span>
        )}
        {fits(retire, gapAt === null ? [0, 100] : [0, 100, gapAt]) && (
          <span className="absolute -translate-x-1/2" style={{ left: `${retire}%` }}>
            {work && years(work.to)}
          </span>
        )}
        <span className="absolute right-0">{plan.planningAge}</span>
      </div>
      {!compact && (
        <div className="mt-1 flex flex-wrap gap-x-4 text-sm text-muted-foreground">
          {retire > 0 && <Key className="bg-primary">Working</Key>}
          <Key className="bg-primary/35">Not working</Key>
          {gap && <Key className="bg-short">Money short</Key>}
        </div>
      )}
    </div>
  );
}

function Key({ className, children }: { className: string; children: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`h-2.5 w-2.5 rounded-full ${className}`} />
      {children}
    </span>
  );
}
