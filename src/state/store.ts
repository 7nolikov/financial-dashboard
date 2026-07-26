import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { sanitizeSharedState } from '../lib/validation/shared-state';
import { presets, STATE_VERSION } from './presets';

export type AgeMonth = { ageYears: number; monthIndex: number };

export type Recurrence =
  | { kind: 'one_time'; at: AgeMonth }
  | { kind: 'recurring'; start: AgeMonth; end?: AgeMonth; everyMonths: number };

export type Income = {
  id: string;
  label: string;
  amount: number;
  recurrence: Recurrence;
  category?: string;
};
export type Expense = {
  id: string;
  label: string;
  amount: number;
  recurrence: Recurrence;
  category?: string;
};

export type Investment = {
  id: string;
  label: string;
  principal: number;
  recurringAmount?: number;
  recurrence: Recurrence;
  model: {
    type: 'fixed' | 'yearlyTable';
    fixedRate?: number;
    yearlyRates?: Record<number, number>;
  };
};

export type Loan = {
  id: string;
  label: string;
  principal: number; // initial loan amount
  monthlyPayment: number; // fixed monthly payment
  recurrence: Recurrence; // when payments start/end
  interestRate: number; // APR
  category?: string; // mortgage, student, car, etc.
};

export type SafetySavingsRule = {
  id: string;
  label: string;
  start: AgeMonth;
  end?: AgeMonth;
  monthsCoverage: number;
  monthlyExpenses: number;
};
export type Retirement = { age: number; withdrawalRate: number };
export type Milestone = { id: string; at: AgeMonth; label: string };

export type InflationConfig = {
  mode: 'single' | 'yearlyTable' | 'imported';
  baseYear: number;
  singleRate?: number;
  yearlyRates?: Record<number, number>;
  importedMeta?: { name: string; rows: number };
  display: { seriesMode: 'nominal' | 'real' };
};

export type CoreState = {
  version: number;
  dobISO: string;
  incomes: Income[];
  expenses: Expense[];
  investments: Investment[];
  loans: Loan[];
  safetySavings: SafetySavingsRule[];
  retirement?: Retirement;
  milestones: Milestone[];
  inflation: InflationConfig;
  chart: { zoom: { minMonth: number; maxMonth: number } };
};

export type PresetName = 'worker' | 'investor' | 'businessman' | 'loaner' | 'gig' | 'average';

export type Store = CoreState & {
  // Which preset is currently loaded, or 'custom' once the user edits anything.
  // UI-only (not persisted) — drives the always-visible scenario switcher.
  activePreset: PresetName | 'custom';
  setDOB: (iso: string) => void;
  addIncome: (i: Income) => void;
  addExpense: (e: Expense) => void;
  addInvestment: (inv: Investment) => void;
  addLoan: (loan: Loan) => void;
  removeIncome: (id: string) => void;
  removeExpense: (id: string) => void;
  removeInvestment: (id: string) => void;
  removeLoan: (id: string) => void;
  removeSafetySavings: (id: string) => void;
  setZoom: (minMonth: number, maxMonth: number) => void;
  setInflation: (infl: Partial<InflationConfig>) => void;
  setRetirement: (r: Retirement) => void;
  openShare: boolean;
  setOpenShare: (v: boolean) => void;
  loadPreset: (presetName: PresetName) => void;
  reset: () => void;
  clearAllData: () => void;
};

const CURRENT_VERSION = STATE_VERSION;
const STORAGE_KEY = 'flt-state';

const dummyState = (): CoreState => presets.worker();

function migrateState(persisted: unknown): CoreState {
  if (!persisted || typeof persisted !== 'object') return dummyState();
  // Add future migrations here based on persisted.version.
  // Sanitize before merging: localStorage can be corrupted or edited, and a
  // malformed shape here would crash computeSeries() on every load. Validated
  // fields override the defaults; invalid ones fall back to the defaults.
  const safe = sanitizeSharedState(persisted) ?? {};
  return { ...dummyState(), ...safe, version: CURRENT_VERSION };
}

export const useStore = create<Store>()(
  persist(
    (set, get) => ({
      ...dummyState(),
      // dummyState() is the worker preset, so that's the initial active scenario.
      activePreset: 'worker',
      // Any manual edit means the state no longer matches a named preset.
      setDOB: (iso) => set({ dobISO: iso, activePreset: 'custom' }),
      addIncome: (i) => set({ incomes: [...get().incomes, i], activePreset: 'custom' }),
      addExpense: (e) => set({ expenses: [...get().expenses, e], activePreset: 'custom' }),
      addInvestment: (inv) =>
        set({ investments: [...get().investments, inv], activePreset: 'custom' }),
      addLoan: (loan) => set({ loans: [...get().loans, loan], activePreset: 'custom' }),
      removeIncome: (id) =>
        set({ incomes: get().incomes.filter((i) => i.id !== id), activePreset: 'custom' }),
      removeExpense: (id) =>
        set({ expenses: get().expenses.filter((e) => e.id !== id), activePreset: 'custom' }),
      removeInvestment: (id) =>
        set({ investments: get().investments.filter((i) => i.id !== id), activePreset: 'custom' }),
      removeLoan: (id) =>
        set({ loans: get().loans.filter((l) => l.id !== id), activePreset: 'custom' }),
      removeSafetySavings: (id) =>
        set({
          safetySavings: get().safetySavings.filter((s) => s.id !== id),
          activePreset: 'custom',
        }),
      setZoom: (minMonth, maxMonth) => set({ chart: { zoom: { minMonth, maxMonth } } }),
      setInflation: (infl) =>
        set({ inflation: { ...get().inflation, ...infl }, activePreset: 'custom' }),
      setRetirement: (r) => set({ retirement: r, activePreset: 'custom' }),
      openShare: false,
      setOpenShare: (v) => set({ openShare: v }),
      loadPreset: (presetName) => set({ ...presets[presetName](), activePreset: presetName }),
      reset: () => set({ ...presets.worker(), activePreset: 'worker' }),
      clearAllData: () =>
        set({
          ...presets.worker(),
          incomes: [],
          expenses: [],
          investments: [],
          loans: [],
          safetySavings: [],
          milestones: [],
          activePreset: 'custom',
        }),
    }),
    {
      name: STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      version: CURRENT_VERSION,
      migrate: (persisted, _version) => migrateState(persisted),
      // Persist only financial data — exclude UI-only fields (zoom, openShare)
      // so that zooming and opening modals does NOT write to localStorage.
      partialize: ({
        version,
        dobISO,
        incomes,
        expenses,
        investments,
        loans,
        safetySavings,
        retirement,
        milestones,
        inflation,
      }) => ({
        version,
        dobISO,
        incomes,
        expenses,
        investments,
        loans,
        safetySavings,
        retirement,
        milestones,
        inflation,
      }),
    },
  ),
);
