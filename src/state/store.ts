import { create } from 'zustand';
import { persist, type PersistStorage, type StorageValue } from 'zustand/middleware';
import {
  evaluate,
  type Debt,
  type Expense,
  type Home,
  type Income,
  type Investment,
  type Plan,
} from '../engine';
import { moveToMonth, type NewBalances } from './balances';
import { currentMonth } from './clock';
import { migrateV1 } from './migrate-v1';
import { NO_TRIAL, type Trial } from './trial';
import { isRecord, num, readPlan } from './validate';

export const STORAGE_KEY = 'flt-state';
export const V1_BACKUP_KEY = 'flt-state-v1-backup';
export const DAMAGED_KEY = 'flt-state-damaged';
export const STATE_VERSION = 2;

/** Raw answers of the first-use steps, kept so an interrupted visit loses nothing. */
export type StartDraft = Record<string, string | boolean>;

/** Show amounts at today's prices, or in the euros of each future year. */
export type EuroMode = 'today' | 'future';

/** How the plan stood before an update, to show progress since then. */
export type CheckIn = {
  asOf: string;
  /** Age in months when money first fell short; null when it never did. */
  shortAt: number | null;
  netWorth: number;
};

type Saved = {
  plan: Plan | null;
  /** Built from the five first-use answers only. */
  rough: boolean;
  /** Migrated from version 1; results wait until balances are entered. */
  needsBalances: boolean;
  startDraft: StartDraft;
  /** The "protect your data" explanation is shown once. */
  safetyTipSeen: boolean;
  euros: EuroMode;
  /** Oldest first. */
  checkIns: CheckIn[];
};

export type Lists = {
  incomes: Income;
  expenses: Expense;
  investments: Investment;
  debts: Debt;
};
export type ListName = keyof Lists;

/** An example or a shared plan being looked at. Never replaces the user's own. */
export type Preview = {
  title: string;
  /** Only examples have one. */
  summary?: string;
  plan: Plan;
};

type Store = Saved & {
  preview: Preview | null;
  /** Changes being tried on the plan on screen. Never saved. */
  trial: Trial;
  setTrial: (trial: Trial) => void;
  setPlan: (plan: Plan, options?: { rough?: boolean }) => void;
  update: (change: Partial<Plan>) => void;
  /** Replaces the plan with a changed version of itself. */
  keepChanges: (plan: Plan) => void;
  save: <K extends ListName>(list: K, item: Lists[K]) => void;
  remove: (list: ListName, id: string) => void;
  setHome: (home: Home | undefined) => void;
  deletePlan: () => void;
  setPreview: (preview: Preview | null) => void;
  setStartDraft: (draft: StartDraft) => void;
  markSafetyTipSeen: () => void;
  setEuros: (euros: EuroMode) => void;
};

const EMPTY: Saved = {
  plan: null,
  rough: false,
  needsBalances: false,
  startDraft: {},
  safetyTipSeen: false,
  euros: 'today',
  checkIns: [],
};

/** Problems with this browser's storage. Separate, so reporting one never saves. */
export const useStorageStatus = create<{ damaged: boolean; saveFailed: boolean }>(() => ({
  damaged: false,
  saveFailed: false,
}));

function keepCopy(key: string, content: string | null) {
  try {
    if (content) localStorage.setItem(key, content);
  } catch {
    // No room for a copy; the original is still under its own key.
  }
}

function readCheckIns(raw: unknown): CheckIn[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(-MAX_CHECK_INS).flatMap((c): CheckIn[] => {
    if (!isRecord(c) || typeof c['asOf'] !== 'string') return [];
    const netWorth = num(c['netWorth'], -1e12, 1e12);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(c['asOf']) || netWorth === undefined) return [];
    return [{ asOf: c['asOf'], shortAt: num(c['shortAt'], 0, 1440) ?? null, netWorth }];
  });
}
const MAX_CHECK_INS = 60;

/** Reads any saved state safely. Runs on every load, not only on upgrades (D1). */
export function readSaved(raw: unknown): Saved {
  if (!isRecord(raw)) return EMPTY;
  const plan = readPlan(raw['plan']);
  const draft: StartDraft = {};
  if (isRecord(raw['startDraft'])) {
    for (const [k, v] of Object.entries(raw['startDraft']).slice(0, 20)) {
      if (typeof v === 'boolean' || (typeof v === 'string' && v.length < 100)) draft[k] = v;
    }
  }
  return {
    plan,
    rough: plan !== null && raw['rough'] === true,
    needsBalances: plan !== null && raw['needsBalances'] === true,
    startDraft: draft,
    safetyTipSeen: raw['safetyTipSeen'] === true,
    euros: raw['euros'] === 'future' ? 'future' : 'today',
    checkIns: plan ? readCheckIns(raw['checkIns']) : [],
  };
}

/** Whether saved data held a plan that could not be read. */
const lostPlan = (raw: unknown, saved: Saved) =>
  saved.plan === null && isRecord(raw) && raw['plan'] !== null && raw['plan'] !== undefined;

const storage: PersistStorage<Saved> = {
  getItem: (name) => {
    let content: string | null = null;
    try {
      content = localStorage.getItem(name);
      if (content === null) return null;
      const stored: unknown = JSON.parse(content);
      if (!isRecord(stored) || !isRecord(stored['state'])) throw new Error('Unexpected shape');

      if (stored['version'] === STATE_VERSION) {
        const state = readSaved(stored['state']);
        if (lostPlan(stored['state'], state)) throw new Error('Unreadable plan');
        return { version: STATE_VERSION, state };
      }
      const plan = migrateV1(stored['state'], currentMonth());
      if (!plan) throw new Error('Unreadable version 1 plan');
      keepCopy(V1_BACKUP_KEY, content);
      return { version: STATE_VERSION, state: { ...EMPTY, plan, needsBalances: true } };
    } catch {
      keepCopy(DAMAGED_KEY, content);
      if (content !== null) useStorageStatus.setState({ damaged: true });
      return null;
    }
  },
  setItem: (name, value: StorageValue<Saved>) => {
    try {
      localStorage.setItem(name, JSON.stringify(value));
      if (useStorageStatus.getState().saveFailed) useStorageStatus.setState({ saveFailed: false });
    } catch {
      useStorageStatus.setState({ saveFailed: true });
    }
  },
  removeItem: (name) => localStorage.removeItem(name),
};

export const useStore = create<Store>()(
  persist(
    (set, get) => {
      const edit = (change: (plan: Plan) => Plan) => {
        const { plan } = get();
        if (plan) set({ plan: change(plan) });
      };
      return {
        ...EMPTY,
        preview: null,
        trial: NO_TRIAL,
        setTrial: (trial) => set({ trial }),
        setPlan: (plan, options) =>
          set({
            trial: NO_TRIAL,
            checkIns: [],
            plan,
            rough: options?.rough ?? false,
            needsBalances: false,
            preview: null,
            startDraft: {},
          }),
        keepChanges: (plan) => set({ plan, trial: NO_TRIAL }),
        update: (change) => edit((plan) => ({ ...plan, ...change })),
        save: (list, item) => {
          edit((plan) => {
            const items = plan[list] as { id: string }[];
            const exists = items.some((i) => i.id === item.id);
            return {
              ...plan,
              [list]: exists ? items.map((i) => (i.id === item.id ? item : i)) : [...items, item],
            };
          });
          set({ rough: false });
        },
        remove: (list, id) =>
          edit((plan) => {
            const next = {
              ...plan,
              [list]: (plan[list] as { id: string }[]).filter((i) => i.id !== id),
            };
            if (list === 'debts' && plan.home?.debtId === id) {
              next.home = { ...plan.home };
              delete next.home.debtId;
            }
            return next;
          }),
        setHome: (home) => {
          edit((plan) => {
            const next = { ...plan };
            delete next.home;
            return home ? { ...next, home } : next;
          });
          set({ rough: false });
        },
        deletePlan: () => {
          const { safetyTipSeen, euros } = get();
          set({ ...EMPTY, safetyTipSeen, euros, preview: null, trial: NO_TRIAL });
        },
        setPreview: (preview) => set({ preview, trial: NO_TRIAL }),
        setStartDraft: (startDraft) => set({ startDraft }),
        markSafetyTipSeen: () => set({ safetyTipSeen: true }),
        setEuros: (euros) => set({ euros }),
      };
    },
    {
      name: STORAGE_KEY,
      version: STATE_VERSION,
      storage,
      partialize: ({ plan, rough, needsBalances, startDraft, safetyTipSeen, euros, checkIns }) => ({
        plan,
        rough,
        needsBalances,
        startDraft,
        safetyTipSeen,
        euros,
        checkIns,
      }),
    },
  ),
);

/** Saves today's balances and moves the plan's starting month to now. */
export function saveBalances(balances: NewBalances) {
  const { plan, checkIns } = useStore.getState();
  if (!plan) return;
  const today = currentMonth();
  const { expected } = evaluate(plan);
  const before: CheckIn = {
    asOf: plan.asOf,
    shortAt: expected.results.shortfalls[0]?.startAgeMonths ?? null,
    netWorth: Math.round(expected.points[0]!.netWorth),
  };
  useStore.setState({
    plan: moveToMonth(plan, today, balances),
    needsBalances: false,
    trial: NO_TRIAL,
    checkIns: plan.asOf === today ? checkIns : [...checkIns, before].slice(-MAX_CHECK_INS),
  });
}

/**
 * Takes over what another tab saved, so that two open tabs never overwrite each
 * other. Skipped while this tab cannot save: its changes exist only in memory.
 */
function syncTabs() {
  if (!useStorageStatus.getState().saveFailed) void useStore.persist.rehydrate();
}
window.addEventListener('storage', (e) => {
  if (e.key === STORAGE_KEY && e.newValue !== null) syncTabs();
});
// Phones freeze background tabs, which then miss the event above.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') syncTabs();
});
