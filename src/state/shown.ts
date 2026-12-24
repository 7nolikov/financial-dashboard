import { currentMonth } from './clock';
import { EXAMPLES, type Example } from './examples';
import { NO_LIFE } from './life';
import { useStorageStatus, useStore, type Preview } from './store';

export const previewOf = (e: Example): Preview => ({
  title: e.title,
  summary: e.summary,
  plan: e.build(currentMonth()),
  ...(e.life ? { life: e.life } : {}),
});

let first: Preview | undefined;
/** The example someone sees before they have a plan or have chosen one. */
export function shownPreview(chosen: Preview | null, hasPlan: boolean): Preview | null {
  if (chosen || hasPlan || useStorageStatus.getState().damaged) return chosen;
  return (first ??= previewOf(EXAMPLES[0]!));
}

/**
 * What the screens display. Until someone makes a plan they see an example, which
 * is never saved. It stays hidden when their own saved plan could not be read, so
 * that nobody mistakes the example for their data.
 */
export function useShown() {
  const plan = useStore((s) => s.plan);
  const chosen = useStore((s) => s.preview);
  const own = useStore((s) => s.life);
  // Read again when storage turns out to be damaged.
  useStorageStatus((s) => s.damaged);
  const preview = shownPreview(chosen, plan !== null);
  return {
    preview,
    active: preview?.plan ?? plan,
    hasPlan: plan !== null,
    life: preview ? (preview.life ?? NO_LIFE) : own,
  };
}
