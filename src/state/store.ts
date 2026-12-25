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
import { NO_LIFE, applyLife, currentPath, readLife, type Life } from './life';
import { NO_TRIAL, type Trial } from './trial';
import {
  isRecord,
  MAX_CHECK_INS,
  readCheckIns,
  readDecisions,
  readPlan,
  type CheckIn,
  type Decision,
} from './validate';

export const STORAGE_KEY = 'flt-state';
export const V1_BACKUP_KEY = 'flt-state-v1-backup';
export const DAMAGED_KEY = 'flt-state-damaged';
export const STATE_VERSION = 2;

/** Raw answers of the first-use steps, kept so an interrupted visit loses nothing. */
export type StartDraft = Record<string, string | boolean>;

/** Show amounts at today's prices, or in the euros of each future year. */
export type EuroMode = 'today' | 'future';

type Saved = {
  plan: Plan | null;
  /** Built from the first-use answers only. */
  rough: boolean;
  /** Migrated from version 1; results wait until balances are entered. */
  needsBalances: boolean;
  startDraft: StartDraft;
  /** The "protect your data" explanation is shown once. */
  safetyTipSeen: boolean;
  euros: EuroMode;
  /** Oldest first. */
  checkIns: CheckIn[];
  decisions: Decision[];
  /** Big decisions, and bad luck to test (ADR-0010). */
  life: Life;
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
  life?: Life;
};

type Store = Saved & {
  preview: Preview | null;
  /** Changes being tried on the plan on screen. Never saved. */
  trial: Trial;
  setTrial: (trial: Trial) => void;
  setPlan: (
    plan: Plan,
    options?: { rough?: boolean; checkIns?: CheckIn[]; decisions?: Decision[]; life?: Life },
  ) => void;
  update: (change: Partial<Plan>) => void;
  /** Replaces the plan with a changed version of itself. */
  keepChanges: (plan: Plan, decisions: Decision[]) => void;
  setDecisions: (decisions: Decision[]) => void;
  setLife: (life: Life) => void;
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
  decisions: [],
  life: NO_LIFE,
};

/** Problems with this browser's storage. Separate, so reporting one never saves. */
export const useStorageStatus = create<{ damaged: boolean; saveFailed: boolean }>(() => ({
  damaged: false,
  saveFailed: false,
}));

/** Null when there is nothing under this key, or when the browser blocks storage. */
export function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function keepCopy(key: string, content: string | null) {
  try {
    if (content) localStorage.setItem(key, content);
  } catch {
    // No room for a copy; the original is still under its own key.
  }
}

/** Reads any saved state safely. Runs on every load, not only on upgrades (D1). */
export function readSaved(raw: unknown): Saved {
  if (!isRecord(raw)) return EMPTY;
  const plan = readPlan(raw['plan']);
  const draft: StartDraft = {};
  if (isRecord(raw['startDraft'])) {
    for (const [k, v] of Object.entries(raw['startDraft']).slice(0, 40)) {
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
    decisions: plan ? readDecisions(raw['decisions']) : [],
    life: plan ? readLife(raw['life']) : NO_LIFE,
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
            checkIns: options?.checkIns ?? [],
            decisions: options?.decisions ?? [],
            life: options?.life ?? NO_LIFE,
            plan,
            rough: options?.rough ?? false,
            needsBalances: false,
            preview: null,
            startDraft: {},
          }),
        keepChanges: (plan, decisions) => set({ plan, decisions, trial: NO_TRIAL }),
        setDecisions: (decisions) => set({ decisions }),
        setLife: (life) => set({ life }),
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
      partialize: ({
        plan,
        rough,
        needsBalances,
        startDraft,
        safetyTipSeen,
        euros,
        checkIns,
        decisions,
        life,
      }) => ({
        plan,
        rough,
        needsBalances,
        startDraft,
        safetyTipSeen,
        euros,
        checkIns,
        decisions,
        life,
      }),
    },
  ),
);

const same = (p: Plan) => p;

/** Saves today's balances and moves the plan's starting month to now. */
export function saveBalances(
  balances: NewBalances,
  decisions = useStore.getState().decisions,
  /** What becomes of decisions, before and after today's numbers are filled in. */
  change: { before?: (p: Plan) => Plan; after?: (p: Plan) => Plan; life?: Life } = {},
) {
  const { plan, checkIns, life } = useStore.getState();
  if (!plan) return;
  const today = currentMonth();
  const { expected } = evaluate(applyLife(plan, currentPath(life)));
  const before: CheckIn = {
    asOf: plan.asOf,
    shortAt: expected.results.shortfalls[0]?.startAgeMonths ?? null,
    netWorth: Math.round(expected.points[0]!.netWorth),
  };
  useStore.setState({
    plan: (change.after ?? same)(moveToMonth((change.before ?? same)(plan), today, balances)),
    needsBalances: false,
    trial: NO_TRIAL,
    decisions,
    life: change.life ?? life,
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
