import { useMemo } from 'react';
import { currentMonth } from './clock';
import { EXAMPLES, type Example } from './examples';
import { useStorageStatus, useStore, type Preview } from './store';

export const previewOf = (e: Example): Preview => ({
  title: e.title,
  summary: e.summary,
  plan: e.build(currentMonth()),
});

/**
 * What the screens display. Until someone makes a plan they see an example, which
 * is never saved. It stays hidden when their own saved plan could not be read, so
 * that nobody mistakes the example for their data.
 */
export function useShown() {
  const plan = useStore((s) => s.plan);
  const chosen = useStore((s) => s.preview);
  const damaged = useStorageStatus((s) => s.damaged);
  const first = useMemo(() => previewOf(EXAMPLES[0]!), []);
  const preview = chosen ?? (plan || damaged ? null : first);
  return { preview, active: preview?.plan ?? plan, hasPlan: plan !== null };
}
