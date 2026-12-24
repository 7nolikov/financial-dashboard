import { curveLinear } from '@visx/curve';
import { scaleLinear } from '@visx/scale';
import { AreaClosed, LinePath } from '@visx/shape';
import { useEffect, useId, useMemo, useRef, useState, type PointerEvent } from 'react';
import { toast } from 'sonner';
import type { Evaluation, MonthPoint, Plan } from '../engine';
import { money, shortMoney, years } from '../ui/format';
import { Button, Card } from '../ui/kit';
import { lifeEvents } from './events';

/** Validated for colour-blind separation and contrast on white; see docs/DESIGN.md. */
const SERIES = {
  spendable: { label: 'Spendable money', color: '#2a78d6', dash: undefined },
  cautious: { label: 'Cautious case', color: '#2a78d6', dash: '5 4' },
  netWorth: { label: 'Net worth', color: '#4a3aa7', dash: undefined },
  debt: { label: 'Debts', color: '#c98500', dash: undefined },
} as const;
type Key = keyof typeof SERIES;
const KEYS = Object.keys(SERIES) as Key[];

type Range = 'ten' | 'retirement' | 'all';
type Row = { ageMonths: number } & Record<Key, number>;

/** Room for the axis labels at the normal text size. */
const PAD = { left: 52, right: 12, top: 12, bottom: 28 };

export function Chart({ plan, evaluation }: { plan: Plan; evaluation: Evaluation }) {
  const [range, setRange] = useState<Range>('all');
  const [todaysEuros, setTodaysEuros] = useState(true);
  const [shown, setShown] = useState<Record<Key, boolean>>({
    spendable: true,
    cautious: true,
    netWorth: false,
    debt: false,
  });
  const [picked, setPicked] = useState(0);
  const card = useRef<HTMLDivElement>(null);
  const clip = useId();
  const { ref, width, height, textScale } = useSize();
  const padLeft = PAD.left * textScale;
  const padBottom = PAD.bottom * textScale;

  const { expected, cautious } = evaluation;
  const now = expected.results.ageMonths;
  const retirement = plan.retirementAge * 12;

  const all = useMemo<Row[]>(() => {
    const euro = (p: MonthPoint, v: number) => (todaysEuros ? v / p.index : v);
    return expected.points.map((p, i) => {
      const c = cautious.points[i]!;
      return {
        ageMonths: p.ageMonths,
        spendable: euro(p, p.spendable),
        cautious: euro(c, c.spendable),
        netWorth: euro(p, p.netWorth),
        debt: euro(p, p.debt),
      };
    });
  }, [expected, cautious, todaysEuros]);

  const canShowRetirement = retirement - now >= 12;
  const count =
    range === 'ten'
      ? 121
      : range === 'retirement' && canShowRetirement
        ? retirement - now + 1
        : all.length;
  const rows = all.slice(0, count);
  const index = Math.min(picked, rows.length - 1);
  const row = rows[index]!;
  const visible = KEYS.filter((k) => shown[k]);

  const innerW = Math.max(1, width - padLeft - PAD.right);
  const innerH = Math.max(1, height - PAD.top - padBottom);
  const last = rows.at(-1)!;
  const x = scaleLinear<number>({ domain: [now, last.ageMonths], range: [0, innerW] });
  const values = rows.flatMap((r) => visible.map((k) => r[k]));
  const y = scaleLinear<number>({
    domain: [
      values.reduce((a, b) => Math.min(a, b), 0),
      values.reduce((a, b) => Math.max(a, b), 1000),
    ],
    range: [innerH, 0],
    nice: 4,
  });
  const span = (last.ageMonths - now) / 12;
  const step = (span <= 12 ? 2 : span <= 35 ? 5 : 10) * (textScale > 1.5 ? 2 : 1);
  const ageTicks: number[] = [];
  for (let a = Math.ceil(now / 12 / step) * step; a * 12 <= last.ageMonths; a += step)
    ageTicks.push(a);

  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const left = e.currentTarget.getBoundingClientRect().left + padLeft;
    const month = Math.round(x.invert(e.clientX - left)) - now;
    setPicked(Math.min(rows.length - 1, Math.max(0, month)));
  };

  const saveImage = async () => {
    try {
      const { toPng } = await import('html-to-image');
      const a = document.createElement('a');
      a.href = await toPng(card.current!, { backgroundColor: '#ffffff', pixelRatio: 2 });
      a.download = 'my-money-chart.png';
      a.click();
    } catch {
      toast.error('The image could not be created. A screenshot works too.');
    }
  };

  const marker = (ageMonths: number, color: string) =>
    ageMonths > now &&
    ageMonths <= last.ageMonths && (
      <line
        x1={x(ageMonths)}
        x2={x(ageMonths)}
        y1={0}
        y2={innerH}
        stroke={color}
        strokeWidth={1.5}
      />
    );
  const firstGap = expected.results.shortfalls[0];
  const events = lifeEvents(plan, expected);

  return (
    <Card className="lg:flex lg:h-full lg:min-h-0 lg:flex-col lg:overflow-y-auto">
      <div ref={card} className="bg-card lg:flex lg:min-h-[340px] lg:flex-1 lg:flex-col">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Your money over time</h2>
          <Choice
            label="Period"
            value={range}
            onChange={setRange}
            options={[
              ['ten', '10 years'],
              ...(canShowRetirement
                ? ([['retirement', 'To retirement']] as [Range, string][])
                : []),
              ['all', 'All'],
            ]}
          />
        </div>

        <div
          aria-live="polite"
          className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm"
        >
          <p className="font-semibold">{index === 0 ? 'Now' : `Age ${years(row.ageMonths)}`}</p>
          {visible.map((k) => (
            <p key={k} className="flex flex-wrap items-baseline gap-x-1.5">
              <Swatch k={k} />
              <span className="text-muted-foreground">{SERIES[k].label}</span>
              <strong className="font-semibold tabular-nums">{money(row[k])}</strong>
            </p>
          ))}
        </div>

        <div ref={ref} className="mt-2 h-[240px] lg:h-auto lg:min-h-[200px] lg:flex-1">
          <svg
            width={width}
            height={height}
            role="img"
            aria-label="Line chart of your money by age. The same figures are in the table below."
            className="block touch-pan-y select-none"
            onPointerDown={pick}
            onPointerMove={pick}
          >
            <defs>
              <clipPath id={clip}>
                <rect x={0} y={y(0)} width={innerW} height={Math.max(0, innerH - y(0))} />
              </clipPath>
            </defs>
            <g
              transform={`translate(${padLeft},${PAD.top})`}
              fontSize={12 * textScale}
              fill="#475569"
            >
              {y.ticks(4).map((v) => (
                <g key={v}>
                  <line x2={innerW} y1={y(v)} y2={y(v)} stroke={v === 0 ? '#64748b' : '#e2e8f0'} />
                  <text x={-8} y={y(v)} dy="0.32em" textAnchor="end">
                    {shortMoney(v)}
                  </text>
                </g>
              ))}
              {ageTicks.map((a) => (
                <text key={a} x={x(a * 12)} y={innerH + 20 * textScale} textAnchor="middle">
                  {a}
                </text>
              ))}
              {marker(retirement, '#94a3b8')}
              {firstGap && marker(firstGap.startAgeMonths, '#dc2626')}
              {shown.spendable && (
                <g clipPath={`url(#${clip})`}>
                  <AreaClosed<Row>
                    data={rows}
                    x={(r) => x(r.ageMonths)}
                    y={(r) => y(r.spendable)}
                    y0={y(0)}
                    yScale={y}
                    curve={curveLinear}
                    fill="#dc2626"
                    opacity={0.2}
                  />
                </g>
              )}
              {visible.map((k) => (
                <LinePath<Row>
                  key={k}
                  data={rows}
                  x={(r) => x(r.ageMonths)}
                  y={(r) => y(r[k])}
                  curve={curveLinear}
                  stroke={SERIES[k].color}
                  strokeWidth={2}
                  strokeDasharray={SERIES[k].dash}
                />
              ))}
              <line x1={x(row.ageMonths)} x2={x(row.ageMonths)} y2={innerH} stroke="#0f172a" />
              {visible.map((k) => (
                <circle
                  key={k}
                  cx={x(row.ageMonths)}
                  cy={y(row[k])}
                  r={4}
                  fill={SERIES[k].color}
                  stroke="#fff"
                  strokeWidth={2}
                />
              ))}
            </g>
          </svg>
        </div>
      </div>

      <label className="mt-1 flex flex-wrap items-center gap-x-3 text-sm">
        <span className="shrink-0">Look at age</span>
        <input
          type="range"
          min={0}
          max={rows.length - 1}
          value={index}
          onChange={(e) => setPicked(Number(e.target.value))}
          aria-valuetext={`Age ${years(row.ageMonths)}, spendable money ${money(row.spendable)}`}
          className="h-11 min-w-[7rem] flex-1 accent-indigo-600"
        />
      </label>

      <div className="mt-1 flex flex-wrap gap-2">
        {KEYS.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={shown[k]}
            onClick={() => setShown((s) => ({ ...s, [k]: !s[k] }))}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-3 text-sm font-medium ${shown[k] ? 'border-slate-500 bg-muted' : 'border-border text-muted-foreground'}`}
          >
            <Swatch k={k} />
            {SERIES[k].label}
          </button>
        ))}
        <Choice
          label="Euros"
          value={todaysEuros ? 'today' : 'future'}
          onChange={(v) => setTodaysEuros(v === 'today')}
          options={[
            ['today', "Today's €"],
            ['future', 'Future €'],
          ]}
        />
      </div>

      {events.length > 0 && (
        <div className="mt-4">
          <h3 className="font-semibold">What changes and when</h3>
          <p className="text-sm text-muted-foreground">
            On the chart, the grey line marks when you stop working
            {firstGap ? ' and the red line when money first falls short' : ''}.
          </p>
          <ul className="mt-1 text-sm">
            {events.map((e, i) => (
              <li key={i} className="flex gap-3 py-1">
                <span className="w-14 shrink-0 font-semibold">Age {years(e.ageMonths)}</span>
                <span className="min-w-0 break-words">{e.text}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <details className="mt-3 text-sm">
        <summary className="cursor-pointer py-3 font-semibold">Show the figures as a table</summary>
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Figures by age">
          <table className="w-full text-right tabular-nums">
            <thead>
              <tr>
                <th scope="col" className="py-1 text-left">
                  Age
                </th>
                {KEYS.map((k) => (
                  <th key={k} scope="col" className="py-1 pl-3">
                    {SERIES[k].label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {all
                .filter((r, i) => i === 0 || i === all.length - 1 || r.ageMonths % 60 === 0)
                .map((r) => (
                  <tr key={r.ageMonths} className="border-t border-border">
                    <th scope="row" className="py-1 text-left font-medium">
                      {years(r.ageMonths)}
                    </th>
                    {KEYS.map((k) => (
                      <td key={k} className="py-1 pl-3">
                        {money(r[k])}
                      </td>
                    ))}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </details>
      <div className="mt-2">
        <Button variant="secondary" onClick={saveImage}>
          Save chart as image
        </Button>
      </div>
    </Card>
  );
}

function Swatch({ k }: { k: Key }) {
  return (
    <svg width={16} height={8} aria-hidden className="shrink-0 self-center">
      <line
        x2={16}
        y1={4}
        y2={4}
        stroke={SERIES[k].color}
        strokeWidth={3}
        strokeDasharray={SERIES[k].dash}
      />
    </svg>
  );
}

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex max-w-full flex-wrap rounded-lg border border-border"
    >
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === value}
          onClick={() => onChange(v)}
          className={`min-h-[44px] rounded-lg px-3 text-sm font-medium ${v === value ? 'bg-accent text-accent-foreground' : 'text-muted-foreground'}`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

function useSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 320, height: 240, textScale: 1 });
  useEffect(() => {
    const el = ref.current!;
    const measure = () => {
      // Axis labels follow the reader's text size, up to 200%.
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      const textScale = Math.min(2, Math.max(1, rem / 16));
      setSize({ width: el.clientWidth, height: el.clientHeight, textScale });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    measure();
    return () => observer.disconnect();
  }, []);
  return { ref, ...size };
}
