import { curveLinear } from '@visx/curve';
import { scaleLinear } from '@visx/scale';
import { AreaClosed, LinePath } from '@visx/shape';
import { ChevronDown, ImageDown } from 'lucide-react';
import {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { toast } from 'sonner';
import type { Evaluation, MonthPoint, Plan } from '../engine';
import { money, roughMoney, shortMoney, years } from '../ui/format';
import { useStore } from '../state/store';
import { workSpan } from '../state/trial';
import { Button, Card, Choice, Details, EuroChoice } from '../ui/kit';
import { useMediaQuery } from '../ui/route';
import { lifeEvents } from './events';

/** Validated for colour-blind separation and contrast on white; see docs/DESIGN.md. */
const SERIES = {
  spendable: { label: 'Spendable money', color: '#0e8a6d', dash: undefined },
  cautious: { label: 'Cautious case', color: '#0e8a6d', dash: '5 4' },
  netWorth: { label: 'Net worth', color: '#4a3aa7', dash: undefined },
  debt: { label: 'Debts', color: '#c98500', dash: undefined },
  before: { label: 'Without changes', color: '#6b7a74', dash: undefined },
} as const;
type Key = keyof typeof SERIES;
const ALL_KEYS = Object.keys(SERIES) as Key[];

type Range = 'ten' | 'retirement' | 'all';
type Row = { ageMonths: number } & Record<Key, number>;

/** Room for the axis labels at the normal text size. */
const PAD = { left: 52, right: 14, top: 26, bottom: 28 };

export function Chart({
  plan,
  evaluation,
  before,
}: {
  plan: Plan;
  evaluation: Evaluation;
  /** The plan without the changes being tried, for comparison. */
  before?: Evaluation;
}) {
  const KEYS = before ? ALL_KEYS : ALL_KEYS.filter((k) => k !== 'before');
  const [range, setRange] = useState<Range>('all');
  const todaysEuros = useStore((s) => s.euros) === 'today';
  const [shown, setShown] = useState<Record<Key, boolean>>({
    spendable: true,
    cautious: true,
    netWorth: false,
    debt: false,
    before: true,
  });
  const [picked, setPicked] = useState(0);
  const card = useRef<HTMLDivElement>(null);
  const clip = useId();
  const wide = useMediaQuery('(min-width: 1024px)');
  const { ref, width, height, textScale } = useSize();
  const padLeft = PAD.left * textScale;
  const padBottom = PAD.bottom * textScale;
  const padTop = PAD.top * textScale;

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
        before: before ? euro(p, before.expected.points[i]!.spendable) : 0,
      };
    });
  }, [expected, cautious, before, todaysEuros]);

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
  const innerH = Math.max(1, height - padTop - padBottom);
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

  const firstGap = expected.results.shortfalls[0];
  const events = lifeEvents(plan, expected);
  const eventsNow = events.filter((e) => years(e.ageMonths) === years(row.ageMonths));

  // Marker names sit above the plot, so they never cover a line.
  const inView = (month: number) => month > now && month <= last.ageMonths;
  const gapX = firstGap && inView(firstGap.startAgeMonths) ? x(firstGap.startAgeMonths) : null;
  const retireX = workSpan(plan) && inView(retirement) ? x(retirement) : null;
  const labelWidth = 74 * textScale;
  const crowded = gapX !== null && retireX !== null && Math.abs(gapX - retireX) < labelWidth;
  const anchor = (at: number, side?: 'start' | 'end') => {
    if (at < labelWidth / 2) return 'start';
    if (at > innerW - labelWidth / 2) return 'end';
    return side ?? 'middle';
  };

  return (
    <Card className="lg:!p-5 lg:flex lg:h-full lg:min-h-0 lg:flex-col lg:overflow-y-auto">
      <div ref={card} className="bg-card lg:flex lg:min-h-[440px] lg:flex-1 lg:flex-col">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xl font-bold tracking-tight">Your money over time</h2>
            <p className="text-sm text-muted-foreground">
              {todaysEuros ? "At today's prices" : 'With inflation'}
            </p>
          </div>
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
              <strong className="font-semibold tabular-nums">
                {index === 0 ? money(row[k]) : roughMoney(row[k], 3)}
              </strong>
            </p>
          ))}
          {index > 0 && eventsNow.length > 0 && (
            <p className="basis-full text-muted-foreground">
              {eventsNow.map((e) => e.text).join(' · ')}
            </p>
          )}
        </div>

        <div ref={ref} className="mt-2 h-[260px] lg:h-auto lg:min-h-[200px] lg:flex-1">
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
              <clipPath id={`${clip}-up`}>
                <rect x={0} y={0} width={innerW} height={Math.max(0, y(0))} />
              </clipPath>
              <linearGradient id={`${clip}-fill`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={SERIES.spendable.color} stopOpacity={0.26} />
                <stop offset="100%" stopColor={SERIES.spendable.color} stopOpacity={0.03} />
              </linearGradient>
            </defs>
            <g
              transform={`translate(${padLeft},${padTop})`}
              fontSize={12 * textScale}
              fill="#495d56"
            >
              {y.ticks(4).map((v) => (
                <g key={v}>
                  <line x2={innerW} y1={y(v)} y2={y(v)} stroke={v === 0 ? '#83958e' : '#e6ece9'} />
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
              {retireX !== null && (
                <Marker x={retireX} height={innerH} color="#7b8d86" text="#495d56">
                  <text
                    x={retireX}
                    y={-9 * textScale}
                    textAnchor={anchor(retireX, crowded && gapX! >= retireX ? 'end' : undefined)}
                  >
                    Stop work
                  </text>
                </Marker>
              )}
              {gapX !== null && (
                <Marker x={gapX} height={innerH} color="#c5283d" text="#b22438">
                  <text
                    x={crowded && gapX >= retireX! ? gapX + 4 : gapX}
                    y={-9 * textScale}
                    fontWeight={700}
                    textAnchor={anchor(gapX, crowded ? 'start' : undefined)}
                  >
                    Short
                  </text>
                </Marker>
              )}
              {shown.spendable && (
                <>
                  <g clipPath={`url(#${clip}-up)`}>
                    <AreaClosed<Row>
                      data={rows}
                      x={(r) => x(r.ageMonths)}
                      y={(r) => y(r.spendable)}
                      y0={y(0)}
                      yScale={y}
                      curve={curveLinear}
                      fill={`url(#${clip}-fill)`}
                    />
                  </g>
                  <g clipPath={`url(#${clip})`}>
                    <AreaClosed<Row>
                      data={rows}
                      x={(r) => x(r.ageMonths)}
                      y={(r) => y(r.spendable)}
                      y0={y(0)}
                      yScale={y}
                      curve={curveLinear}
                      fill="#c5283d"
                      opacity={0.16}
                    />
                  </g>
                </>
              )}
              {visible.map((k) => (
                <LinePath<Row>
                  key={k}
                  data={rows}
                  x={(r) => x(r.ageMonths)}
                  y={(r) => y(r[k])}
                  curve={curveLinear}
                  stroke={SERIES[k].color}
                  strokeWidth={k === 'cautious' ? 2 : 2.5}
                  strokeLinejoin="round"
                  strokeDasharray={SERIES[k].dash}
                />
              ))}
              {/* A dot on the line for each thing that changes; the list below names them. */}
              {shown.spendable &&
                events
                  .filter((e) => inView(e.ageMonths))
                  .map((e, i) => (
                    <circle
                      key={i}
                      cx={x(e.ageMonths)}
                      cy={y(rows[e.ageMonths - now]!.spendable)}
                      r={4}
                      fill="#fff"
                      stroke={SERIES.spendable.color}
                      strokeWidth={2}
                    />
                  ))}
              <line x1={x(row.ageMonths)} x2={x(row.ageMonths)} y2={innerH} stroke="#10201c" />
              {visible.map((k) => (
                <circle
                  key={k}
                  cx={x(row.ageMonths)}
                  cy={y(row[k])}
                  r={5}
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
          aria-valuetext={`Age ${years(row.ageMonths)}, spendable money ${roughMoney(row.spendable, 3)}`}
          className="h-11 min-w-[7rem] flex-1 accent-primary"
        />
      </label>

      <Details title="More lines, dates and a table" open={wide}>
        <div className="mt-1 flex flex-wrap gap-2">
          {KEYS.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={shown[k]}
              onClick={() => setShown((s) => ({ ...s, [k]: !s[k] }))}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors ${shown[k] ? 'border-primary/50 bg-accent text-foreground' : 'border-border text-muted-foreground hover:bg-muted'}`}
            >
              <Swatch k={k} />
              {SERIES[k].label}
            </button>
          ))}
          <EuroChoice className="lg:ml-auto" />
        </div>

        {events.length > 0 && (
          <div className="mt-4">
            <h3 className="font-bold">What changes and when</h3>
            <ul className="mt-1">
              {events.map((e, i) => (
                <li key={i}>
                  <button
                    type="button"
                    onClick={() => {
                      if (e.ageMonths > last.ageMonths) setRange('all');
                      setPicked(e.ageMonths - now);
                      if (!matchMedia('(min-width: 1024px)').matches)
                        card.current?.scrollIntoView({ block: 'nearest' });
                    }}
                    className="-mx-2 flex min-h-[44px] w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-1 text-left hover:bg-muted"
                  >
                    <span className="shrink-0 rounded-md bg-muted px-2 py-0.5 text-sm font-semibold tabular-nums">
                      Age {years(e.ageMonths)}
                    </span>
                    <span className="min-w-0 break-words">{e.text}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <details className="mt-3 text-sm">
          <summary className="flex min-h-[44px] cursor-pointer items-center gap-2 text-base font-semibold text-primary">
            Show the figures as a table
            <ChevronDown aria-hidden className="chevron h-5 w-5 transition-transform" />
          </summary>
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
                          {r.ageMonths === now ? money(r[k]) : roughMoney(r[k], 3)}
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
            <ImageDown aria-hidden className="h-5 w-5" />
            Save chart as image
          </Button>
        </div>
      </Details>
    </Card>
  );
}

function Marker(props: {
  x: number;
  height: number;
  color: string;
  text: string;
  children: ReactNode;
}) {
  return (
    <g fill={props.text}>
      <line
        x1={props.x}
        x2={props.x}
        y1={-4}
        y2={props.height}
        stroke={props.color}
        strokeWidth={1.5}
        strokeDasharray="3 3"
      />
      {props.children}
    </g>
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

function useSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 320, height: 240, textScale: 1 });
  // Before the first paint, so the chart never shows at the wrong width.
  useLayoutEffect(() => {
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
