import { useSyncExternalStore } from 'react';

/**
 * Minimal hash routing. Every screen and open editor has its own history
 * entry, so Back closes the current view instead of leaving the app.
 */
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
window.addEventListener('popstate', notify);
window.addEventListener('hashchange', notify);

export const currentPath = () => {
  const hash = window.location.hash;
  return hash.startsWith('#/') ? hash.slice(1) : '/';
};

export function navigate(path: string, options: { replace?: boolean } = {}) {
  if (window.location.hash === `#${path}`) return;
  if (options.replace) history.replaceState(history.state, '', `#${path}`);
  else history.pushState({ inApp: true }, '', `#${path}`);
  notify();
}

/** Closes a view: a real Back when we opened it, otherwise go to its parent. */
export function goBack(parent: string) {
  if ((history.state as { inApp?: boolean } | null)?.inApp) history.back();
  else navigate(parent, { replace: true });
}

export function usePath(): string {
  return useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, currentPath);
}

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (l) => {
      const m = window.matchMedia(query);
      m.addEventListener('change', l);
      return () => m.removeEventListener('change', l);
    },
    () => window.matchMedia(query).matches,
  );
}
