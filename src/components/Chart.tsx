import { curveLinear } from '@visx/curve';
import { scaleLinear } from '@visx/scale';
import { AreaClosed, LinePath } from '@visx/shape';
import { ChevronDown, ImageDown, Plus, type LucideIcon } from 'lucide-react';
import { useId, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { toast } from 'sonner';
import type { Evaluation, Plan } from '../engine';
import { money, roughMoney, shortMoney, years } from '../ui/format';
import { useStore } from '../state/store';
import { workSpan } from '../state/trial';
import { Button, Card, Choice, Details, EuroChoice } from '../ui/kit';
import { useMediaQuery } from '../ui/route';
import { chartRows, drawnRows, placeLabels, type Key, type Row } from './chart-rows';
import { lifeEvents } from './events';

/** Validated for colour-blind separation and contrast on white; see docs/DESIGN.md. */
const SERIES = {
  spendable: { label: 'Spendable money', color: '#0e8a6d', dash: undefined },
  cautious: { label: 'Cautious case', color: '#0e8a6d', dash: '2 3' },
  netWorth: { label: 'Net worth', color: '#4a3aa7', dash: undefined },
  debt: { label: 'Debts', color: '#c98500', dash: undefined },
  before: { label: 'Without changes', color: '#6b7a74', dash: undefined },
} as const;
const ALL_KEYS = Object.keys(SERIES) as Key[];

type Range = 'ten' | 'retirement' | 'all';

/** Room for the axis labels at the normal text size. */
const PAD = { left: 52, right: 14, top: 26, bottom: 28 };

export function Chart({
  plan,
  evaluation,
  before,
  beforeName = 'Without changes',
  marks: steps = [],
  onAdd,
}: {
  plan: Plan;
  evaluation: Evaluation;
  /** Another life to compare with. */
  before?: Evaluation;
  beforeName?: string;
  /** Big decisions, drawn under the age at which they happen. */
  marks?: { age: number; icon: LucideIcon }[];
  /** Adds something at the age that is picked. */
  onAdd?: (age: number) => void;
}) {
  const KEYS = before ? ALL_KEYS : ALL_KEYS.filter((k) => k !== 'before');
  const nameOf = (k: Key) => (k === 'before' ? beforeName : SERIES[k].label);
  const [range, setRange] = useState<Range>('all');
  const euros = useStore((s) => s.euros);
  const todaysEuros = euros === 'today';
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

  const { expected } = evaluation;
  const { ageMonths: now, shortfalls } = expected.results;
  const retirement = plan.retirementAge * 12;

  const events = useMemo(() => lifeEvents(plan, expected), [plan, expected]);
  const all = useMemo(() => chartRows(evaluation, before, euros), [evaluation, before, euros]);
  const yearly = [...plan.incomes, ...plan.expenses].some((f) => f.frequency === 'yearly');
  const line = useMemo(
    () => drawnRows(all, events, shortfalls, yearly),
    [all, events, shortfalls, yearly],
  );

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
  /** What is drawn; the figures in words come from `row`. */
  const drawn = line.slice(0, count);
  const spot = drawn[index]!;
  const visible = KEYS.filter((k) => shown[k]);

  const innerW = Math.max(1, width - padLeft - PAD.right);
  const innerH = Math.max(1, height - padTop - padBottom);
  const last = rows.at(-1)!;
  const x = scaleLinear<number>({ domain: [now, last.ageMonths], range: [0, innerW] });
  const values = drawn.flatMap((r) => visible.map((k) => r[k]));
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

  const eventsNow = events.filter((e) => years(e.ageMonths) === years(row.ageMonths));

  // Marker names sit above the plot, so they never cover a line.
  const inView = (month: number) => month > now && month <= last.ageMonths;
  const pensionAge = plan.incomes.find((i) => i.kind === 'pension')?.fromAge;
  const pension = pensionAge === undefined ? 0 : pensionAge * 12;
  const gap = shortfalls[0];
  const marks = [
    ...(gap && inView(gap.startAgeMonths) ? [{ month: gap.startAgeMonths, name: 'Short' }] : []),
    ...(workSpan(plan) && inView(retirement) ? [{ month: retirement, name: 'Stop work' }] : []),
    ...(pension !== retirement && inView(pension) ? [{ month: pension, name: 'Pension' }] : []),
  ].map((m) => ({ ...m, at: x(m.month), red: m.name === 'Short' }));
  const anchors = placeLabels(
    marks.map((m) => ({ at: m.at, width: m.name.length * 7 * textScale })),
    -padLeft + 4,
    innerW + PAD.right,
  );
  const bands = shortfalls
    .filter((s) => s.startAgeMonths < last.ageMonths)
    .map((s) => {
      const from = x(s.startAgeMonths);
      const to = x(Math.min(last.ageMonths, s.startAgeMonths + s.months));
      return { from, width: Math.max(3, to - from), short: all[s.startAgeMonths - now + 1]?.short };
    });
  const missing = (short: Row['short']) =>
    short && `about ${roughMoney(short.amount)} ${short.monthly ? 'a month missing' : 'short'}`;
  /** Big decisions at nearly the same age stand side by side, inside the plot. */
  const strip = steps
    .filter((s) => inView(s.age * 12) || s.age === years(now))
    .sort((a, b) => a.age - b.age)
    .map((s) => ({ ...s, at: Math.max(0, x(Math.max(now, s.age * 12))) }));
  strip.forEach((s, i) => {
    if (i > 0) s.at = Math.max(s.at, strip[i - 1]!.at + 26);
  });
  for (let i = strip.length - 1, edge = innerW; i >= 0; i--, edge -= 26)
    strip[i]!.at = Math.min(strip[i]!.at, edge);
  const addAt = Math.max(years(now) + 1, years(row.ageMonths));
  /** Events at the same age are named together. */
  const keyDates = new Map<string, string[]>();
  for (const e of events.filter((e) => e.key && e.ageMonths > now).slice(0, 5)) {
    const age = String(years(e.ageMonths));
    keyDates.set(age, [...(keyDates.get(age) ?? []), e.text]);
  }

  const period = (
    <Choice
      label="Period"
      value={range}
      onChange={setRange}
      options={[
        ['ten', '10 years'],
        ...(canShowRetirement ? ([['retirement', 'To retirement']] as [Range, string][]) : []),
        ['all', 'All'],
      ]}
    />
  );

  return (
    <Card className="lg:!p-5 lg:flex lg:h-full lg:min-h-0 lg:flex-col lg:overflow-y-auto">
      <div ref={card} className="flex flex-col bg-card lg:min-h-[440px] lg:flex-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <h2 className="text-lg font-bold tracking-tight lg:text-xl">Your money over time</h2>
            <p className="text-sm text-muted-foreground">
              {todaysEuros ? "At today's prices" : 'With inflation'}
            </p>
          </div>
          {wide && period}
        </div>

        {/* Always the same height, whatever the figures, so the chart below never moves. */}
        <div
          aria-live="polite"
          className="order-1 mt-2 text-sm lg:order-none"
          data-testid="readout"
        >
          <p className="truncate font-semibold">
            {index === 0 ? 'Now' : `Age ${years(row.ageMonths)}`}
            {row.short && <span className="text-short"> · {missing(row.short)}</span>}
          </p>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-x-3 gap-y-1">
            {visible.map((k) => (
              <p key={k} className="min-w-0">
                <span className="flex items-center gap-x-1.5 text-muted-foreground">
                  <Swatch k={k} />
                  <span className="truncate">{nameOf(k)}</span>
                </span>
                {/* Every line starts from the same money, so today it is said once. */}
                <strong className="block truncate font-semibold tabular-nums">
                  {index === 0 && k !== 'spendable' && row[k] === row.spendable
                    ? 'the same today'
                    : index === 0
                      ? money(row[k])
                      : roughMoney(row[k], 3)}
                </strong>
              </p>
            ))}
          </div>
        </div>

        {strip.length > 0 && (
          <div aria-hidden className="relative mt-1 h-7 shrink-0" data-testid="life-strip">
            {strip.map(({ at, icon: Icon }, i) => (
              <span
                key={i}
                className="absolute grid h-7 w-7 -translate-x-1/2 place-items-center rounded-full border-2 border-card bg-primary text-white"
                style={{ left: padLeft + at }}
              >
                <Icon className="h-4 w-4" />
              </span>
            ))}
          </div>
        )}
        <div ref={ref} className="relative mt-1 h-[208px] lg:h-auto lg:min-h-[200px] lg:flex-1">
          {/* Lies over the chart, on the side away from the pointer. */}
          <div
            aria-live="polite"
            className="pointer-events-none absolute max-w-[55%]"
            style={{
              top: padTop + 4,
              ...(x(row.ageMonths) > innerW / 2 ? { left: padLeft + 6 } : { right: PAD.right + 6 }),
            }}
          >
            {index > 0 && eventsNow.length > 0 && (
              <ul
                data-testid="event-note"
                className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-sm shadow-card"
              >
                {eventsNow.map((e, i) => (
                  <li key={i} className="break-words">
                    {e.text}
                  </li>
                ))}
              </ul>
            )}
          </div>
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
              <linearGradient id={`${clip}-fill`} x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="0%"
                  stopColor={SERIES.spendable.color}
                  stopOpacity={shown.cautious ? 0.16 : 0.26}
                />
                <stop
                  offset="100%"
                  stopColor={SERIES.spendable.color}
                  stopOpacity={shown.cautious ? 0.1 : 0.03}
                />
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
              {bands.map((b, i) => (
                <rect
                  key={i}
                  x={b.from}
                  width={b.width}
                  height={innerH}
                  fill="#c5283d"
                  opacity={0.12}
                />
              ))}
              {marks.map((m, i) => (
                <g key={m.name} fill={m.red ? '#b22438' : '#495d56'}>
                  <line
                    x1={m.at}
                    x2={m.at}
                    y1={-4}
                    y2={innerH}
                    stroke={m.red ? '#c5283d' : '#7b8d86'}
                    strokeWidth={1.5}
                    strokeDasharray="3 3"
                  />
                  {anchors[i] && (
                    <text
                      x={m.at}
                      y={-9 * textScale}
                      fontWeight={m.red ? 700 : undefined}
                      textAnchor={anchors[i]!}
                    >
                      {m.name}
                    </text>
                  )}
                </g>
              ))}
              {(['spendable', 'cautious'] as const)
                .filter((k) => shown[k])
                .map((k) => (
                  <AreaClosed<Row>
                    key={k}
                    data={drawn}
                    x={(r) => x(r.ageMonths)}
                    y={(r) => y(r[k])}
                    y0={y(0)}
                    yScale={y}
                    curve={curveLinear}
                    fill={k === 'cautious' ? SERIES.cautious.color : `url(#${clip}-fill)`}
                    fillOpacity={k === 'cautious' ? 0.16 : undefined}
                  />
                ))}
              {visible.map((k) => (
                <LinePath<Row>
                  key={k}
                  data={drawn}
                  x={(r) => x(r.ageMonths)}
                  y={(r) => y(r[k])}
                  curve={curveLinear}
                  stroke={SERIES[k].color}
                  strokeWidth={k === 'cautious' ? 1.25 : 2.5}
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
                      cy={y(drawn[e.ageMonths - now]!.spendable)}
                      r={4}
                      fill="#fff"
                      stroke={SERIES.spendable.color}
                      strokeWidth={2}
                    />
                  ))}
              {bands.map((b, i) => {
                const words = missing(b.short ?? null)?.split(/ (?=a month|short)/);
                return (
                  words &&
                  b.width > 84 * textScale && (
                    <text
                      key={i}
                      y={18 * textScale}
                      fill="#b22438"
                      stroke="#fff"
                      strokeWidth={3}
                      paintOrder="stroke"
                      fontWeight={700}
                      textAnchor="middle"
                    >
                      {words.map((word, n) => (
                        <tspan key={n} x={b.from + b.width / 2} dy={n * 15 * textScale}>
                          {word}
                        </tspan>
                      ))}
                    </text>
                  )
                );
              })}
              <line x1={x(row.ageMonths)} x2={x(row.ageMonths)} y2={innerH} stroke="#10201c" />
              {visible.map((k) => (
                <circle
                  key={k}
                  cx={x(row.ageMonths)}
                  cy={y(spot[k])}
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

      <div className="mt-1 flex items-center gap-x-3 text-sm">
        <label className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3">
          <span className="shrink-0">Look at age</span>
          <input
            type="range"
            min={0}
            max={rows.length - 1}
            value={index}
            onChange={(e) => setPicked(Number(e.target.value))}
            aria-valuetext={`Age ${years(row.ageMonths)}, spendable money ${roughMoney(row.spendable, 3)}${row.short ? `, ${missing(row.short)}` : ''}`}
            className="h-11 min-w-[6rem] flex-1 accent-primary"
          />
        </label>
        {onAdd && (
          <button
            type="button"
            onClick={() => onAdd(addAt)}
            className="inline-flex min-h-[44px] min-w-[5.5rem] shrink-0 items-center justify-center gap-1 rounded-xl bg-accent px-3 font-semibold text-primary"
          >
            <Plus aria-hidden className="h-4 w-4" />
            <span className="sr-only">Add a big decision </span>at {addAt}
          </button>
        )}
      </div>

      {keyDates.size > 0 && (
        <p className="flex flex-wrap gap-x-4 text-sm text-muted-foreground" data-testid="key-dates">
          {[...keyDates].map(([age, texts]) => (
            <span key={age}>
              <strong className="font-semibold tabular-nums text-foreground">{age}</strong>{' '}
              {texts.join(' · ')}
            </span>
          ))}
        </p>
      )}

      <Details title="More lines, dates and a table" open={wide}>
        {!wide && period}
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
              {nameOf(k)}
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
                      {nameOf(k)}
                    </th>
                  ))}
                  {gap && (
                    <th scope="col" className="py-1 pl-3">
                      Missing
                    </th>
                  )}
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
                      {gap && (
                        <td className="py-1 pl-3">
                          {r.short
                            ? `${roughMoney(r.short.amount)}${r.short.monthly ? ' a month' : ''}`
                            : '–'}
                        </td>
                      )}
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
