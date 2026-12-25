import { lazy, type ComponentType } from 'react';

const JUST_NOW = 10_000;

/**
 * A screen that is loaded when it is opened. A new version removes the files of the old one,
 * so a tab that was open all along can ask for a file that is gone. Loading the page again
 * brings the new version at the same address; if that did not help, the error is shown.
 */
export function lazyScreen<M, P extends object>(
  load: () => Promise<M>,
  pick: (module: M) => ComponentType<P>,
) {
  return lazy(async () => {
    try {
      return { default: pick(await load()) };
    } catch (error) {
      const state = history.state as { reloadedAt?: number } | null;
      if (!navigator.onLine || Date.now() - (state?.reloadedAt ?? 0) < JUST_NOW) throw error;
      history.replaceState({ ...state, reloadedAt: Date.now() }, '');
      window.location.reload();
      // Nothing is shown until the page is there again.
      return await new Promise<never>(() => undefined);
    }
  });
}
