import { useLayoutEffect, useRef, useState } from 'react';
import type { Key } from './chart-rows';

/** Validated for colour-blind separation and contrast on white; see docs/DESIGN.md. */
export const SERIES = {
  spendable: { label: 'Spendable money', color: '#0e8a6d', dash: undefined },
  cautious: { label: 'Cautious case', color: '#0e8a6d', dash: '2 3' },
  netWorth: { label: 'Net worth', color: '#4a3aa7', dash: undefined },
  debt: { label: 'Debts', color: '#c98500', dash: undefined },
  before: { label: 'Without changes', color: '#6b7a74', dash: undefined },
} as const;
export const ALL_KEYS = Object.keys(SERIES) as Key[];

/** The size of the space for the chart, and how much larger the reader has set the text. */
export function useSize() {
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
