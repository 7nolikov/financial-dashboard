import type { Evaluation, Plan } from '../engine';
import { shortMoney, years } from '../ui/format';

const W = 320;
const H = 112;
const BOTTOM = 18;

/**
 * Two lives as two lines, small enough to stay in view while a slider moves. The words
 * beside it say the same, so it is decoration for screen readers.
 */
export function LifeLines({
  plan,
  main,
  other,
  names,
}: {
  plan: Plan;
  main: Evaluation;
  other: Evaluation;
  names: [string, string];
}) {
  const [a, b] = [main.expected, other.expected];
  const now = a.results.ageMonths;
  const worth = (p: (typeof a.points)[number]) => Math.max(0, p.spendable) / p.index;
  const top = Math.max(1000, ...a.points.map(worth), ...b.points.map(worth));
  const last = a.points.length - 1;
  const x = (i: number) => (i / last) * W;
  const y = (v: number) => H - BOTTOM - (v / top) * (H - BOTTOM - 6);
  // Every third month: finer than a pixel on this width, for lives of up to 80 years.
  const line = (points: typeof a.points) =>
    points
      .map((p, i) =>
        i % 3 === 0 || i === last ? `${x(i).toFixed(1)},${y(worth(p)).toFixed(1)}` : '',
      )
      .filter(Boolean)
      .join(' ');
  const stop = plan.retirementAge * 12 - now;
  return (
    <div aria-hidden data-testid="life-lines">
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" fontSize={11} fill="#495d56">
        {a.results.shortfalls.map((s) => (
          <rect
            key={s.startAgeMonths}
            x={x(s.startAgeMonths - now)}
            width={Math.max(3, x(s.months))}
            height={H - BOTTOM}
            fill="#c5283d"
            opacity={0.14}
          />
        ))}
        <line x2={W} y1={y(0)} y2={y(0)} stroke="#83958e" />
        {stop > 0 && stop < last && (
          <line x1={x(stop)} x2={x(stop)} y2={H - BOTTOM} stroke="#7b8d86" strokeDasharray="3 3" />
        )}
        <polyline points={line(b.points)} fill="none" stroke="#6b7a74" strokeWidth={1.75} />
        <polyline points={line(a.points)} fill="none" stroke="#0e8a6d" strokeWidth={2.5} />
        <text x={2} y={12}>
          {shortMoney(Number(top.toPrecision(2)))}
        </text>
        <text y={H - 4}>{years(now)}</text>
        {x(stop) > 40 && x(stop) < W - 40 && (
          <text x={x(stop)} y={H - 4} textAnchor="middle">
            {plan.retirementAge}
          </text>
        )}
        <text x={W} y={H - 4} textAnchor="end">
          {plan.planningAge}
        </text>
      </svg>
      <p className="mt-1 flex flex-wrap gap-x-4 text-sm text-muted-foreground">
        {(['#0e8a6d', '#6b7a74'] as const).map((color, i) => (
          <span key={color} className="inline-flex items-center gap-1.5">
            <span className="h-[3px] w-4 rounded-full" style={{ background: color }} />
            {names[i]}
          </span>
        ))}
      </p>
    </div>
  );
}
