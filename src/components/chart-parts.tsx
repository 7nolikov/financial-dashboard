import { ChevronDown } from 'lucide-react';
import { money, roughMoney, years } from '../ui/format';
import { SERIES } from './chart-series';
import type { Key, Row } from './chart-rows';

/** The figures behind the chart, for reading and for screen readers. */
export function ChartTable({
  rows: all,
  keys: KEYS,
  nameOf,
  gap,
}: {
  rows: Row[];
  keys: Key[];
  nameOf: (k: Key) => string;
  gap: boolean;
}) {
  const now = all[0]!.ageMonths;
  return (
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
  );
}

export function Swatch({ k }: { k: Key }) {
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

/** What happens in this life, in words. Each entry leads to its place on the chart. */
export function ChartEvents({
  events,
  onPick,
}: {
  events: { ageMonths: number; text: string }[];
  onPick: (ageMonths: number) => void;
}) {
  if (events.length === 0) return null;
  return (
    <div className="mt-4">
      <h3 className="font-bold">What changes and when</h3>
      <ul className="mt-1">
        {events.map((e, i) => (
          <li key={i}>
            <button
              type="button"
              onClick={() => onPick(e.ageMonths)}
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
  );
}
