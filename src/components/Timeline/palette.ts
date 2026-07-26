/**
 * Chart series palette — single source of truth for every place a series
 * shows its color (chart marks, legend, tooltip, snapshot KPI dots).
 *
 * The five categorical hues were validated with the dataviz palette validator
 * (OKLab CVD simulation, lightness band, chroma floor, ≥3:1 contrast on the
 * white card surface) in legend order netWorth → invest → loans → income →
 * expense; that order is the adjacency order and is part of the spec. Two
 * pairs sit in the 6–8 ΔE warn band (loans↔income, income↔expense) and are
 * covered by secondary encoding: mark shape (dashed vs area vs thick line)
 * and direct end-labels on visible series. See docs/DESIGN.md §3 before
 * changing any value here.
 *
 * Safety is a slate reference line (a threshold, not a categorical series).
 */
export const SERIES_COLORS = {
  netWorth: '#4a3aa7',
  invest: '#2a78d6',
  loans: '#c98500',
  income: '#008300',
  expense: '#e34948',
  safety: '#64748b',
} as const;

export type SeriesColorKey = keyof typeof SERIES_COLORS;
