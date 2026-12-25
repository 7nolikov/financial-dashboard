import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Plan } from '../../src/engine';
import { debt, expense, income, investment, plan } from '../engine/helpers';

/** What someone saved must survive every action of the app (D1, U4). */
const load = async () => {
  const store = await import('../../src/state/store');
  const { useLived } = await import('../../src/state/lived');
  const { useShown } = await import('../../src/state/shown');
  return { ...store, useLived, useShown };
};
const saved = () =>
  (JSON.parse(localStorage.getItem('flt-state')!) as { state: { plan: Plan } }).state;

beforeEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  localStorage.clear();
  vi.resetModules();
});

describe('changing a plan', () => {
  it('adds, replaces and removes entries, and forgets the loan of a home', async () => {
    const { useStore } = await load();
    const s = useStore.getState();
    const loan = debt(100_000, 0.03, 500);
    s.setPlan(plan({ debts: [loan], home: { value: 200_000, debtId: loan.id } }), { rough: true });
    expect(useStore.getState().rough).toBe(true);
    const pay = income(2000);
    s.save('incomes', pay);
    s.save('incomes', { ...pay, amount: 2500 });
    s.save('expenses', expense(900));
    expect(saved().plan.incomes).toEqual([{ ...pay, amount: 2500 }]);
    expect(saved().plan.expenses).toHaveLength(1);
    expect(useStore.getState().rough).toBe(false);
    s.remove('incomes', pay.id);
    expect(saved().plan.incomes).toEqual([]);
    s.remove('debts', loan.id);
    expect(saved().plan.home).toEqual({ value: 200_000 });
    s.setHome({ value: 300_000 });
    expect(saved().plan.home).toEqual({ value: 300_000 });
    s.setHome(undefined);
    expect(saved().plan.home).toBeUndefined();
    s.update({ cash: 5 });
    expect(saved().plan.cash).toBe(5);
  });

  it('does nothing without a plan, and deleting keeps only the settings', async () => {
    const { useStore, saveBalances } = await load();
    const s = useStore.getState();
    s.save('incomes', income(1));
    s.remove('incomes', 'x');
    saveBalances({ cash: 1, byId: {}, done: new Set() });
    expect(useStore.getState().plan).toBeNull();
    s.setStartDraft({ birth: '1990-01-01' });
    s.setPlan(plan({ cash: 10 }));
    expect(useStore.getState().startDraft).toEqual({});
    s.setEuros('future');
    s.markSafetyTipSeen();
    s.setLife({ paths: [[{ id: 'a', kind: 'child', values: { age: 45 } }]], at: 0, tests: [] });
    s.setDecisions([{ kind: 'buffer', amount: 1, since: '2026-01', done: false }]);
    s.keepChanges(plan({ cash: 20 }), []);
    expect(saved()).toMatchObject({ plan: { cash: 20 }, decisions: [], euros: 'future' });
    s.deletePlan();
    expect(saved()).toMatchObject({
      plan: null,
      euros: 'future',
      safetyTipSeen: true,
      life: { paths: [[]] },
    });
  });

  it('a check-in moves the plan, and keeps how it stood before', async () => {
    vi.useFakeTimers({ now: new Date(2026, 6, 15) });
    const { useStore, saveBalances } = await load();
    const fund = investment(1000);
    useStore
      .getState()
      .setPlan(plan({ cash: 12_000, expenses: [expense(1000)], investments: [fund] }));
    saveBalances({ cash: 9000, byId: { [fund.id]: 1500 }, done: new Set() });
    const { plan: next, checkIns } = useStore.getState();
    expect(next).toMatchObject({ asOf: '2026-07', cash: 9000, investments: [{ balance: 1500 }] });
    // €13,000 lasted 13 months from the age of 40.
    expect(checkIns).toEqual([{ asOf: '2026-01', shortAt: 40 * 12 + 13, netWorth: 13_000 }]);
    // Again in the same month: a correction, not another check-in.
    saveBalances({ cash: 8000, byId: {}, done: new Set() });
    expect(useStore.getState().checkIns).toHaveLength(1);
  });
});

describe('when the browser does not cooperate', () => {
  it('says that nothing is saved, and stops saying so once it works again', async () => {
    const { useStore, useStorageStatus } = await load();
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    useStore.getState().setPlan(plan({ cash: 1 }));
    expect(useStorageStatus.getState().saveFailed).toBe(true);
    expect(useStore.getState().plan!.cash).toBe(1);
    // Another tab must not overwrite what exists only here.
    window.dispatchEvent(new StorageEvent('storage', { key: 'flt-state', newValue: '{}' }));
    expect(useStore.getState().plan!.cash).toBe(1);
    full.mockRestore();
    useStore.getState().update({ cash: 2 });
    expect(useStorageStatus.getState().saveFailed).toBe(false);
  });

  it('opens without storage at all', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { useStore, readStored, useStorageStatus } = await load();
    expect(useStore.getState().plan).toBeNull();
    expect(readStored('flt-state')).toBeNull();
    expect(useStorageStatus.getState().damaged).toBe(false);
  });

  it('keeps the original when there is no room for a copy of damaged data', async () => {
    localStorage.setItem('flt-state', '{oops');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    const { useStorageStatus } = await load();
    expect(useStorageStatus.getState().damaged).toBe(true);
    expect(localStorage.getItem('flt-state')).toBe('{oops');
  });

  it('takes over what another tab saved', async () => {
    const { useStore } = await load();
    useStore.getState().setPlan(plan({ cash: 1 }));
    const other = JSON.parse(localStorage.getItem('flt-state')!) as { state: { plan: Plan } };
    other.state.plan.cash = 77;
    localStorage.setItem('flt-state', JSON.stringify(other));
    window.dispatchEvent(new StorageEvent('storage', { key: 'flt-state', newValue: 'x' }));
    expect(useStore.getState().plan!.cash).toBe(77);
    other.state.plan.cash = 78;
    localStorage.setItem('flt-state', JSON.stringify(other));
    document.dispatchEvent(new Event('visibilitychange'));
    expect(useStore.getState().plan!.cash).toBe(78);
  });
});

describe('what the screens show', () => {
  /** Runs a hook once and returns what it gave. */
  async function use<T>(hook: () => T): Promise<T> {
    let result!: T;
    const Probe = () => {
      result = hook();
      return null;
    };
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    const root = createRoot(document.createElement('div'));
    await act(async () => root.render(createElement(Probe)));
    await act(async () => root.unmount());
    return result;
  }

  it('an example first, then the plan with its decisions and the other path', async () => {
    const { useStore, useLived, useShown } = await load();
    const first = await use(useShown);
    expect(first).toMatchObject({ hasPlan: false });
    expect(first.preview!.summary).toBeTruthy();
    expect((await use(useLived))!.path.length).toBeGreaterThan(0);

    const child = { id: 'a', kind: 'child' as const, values: { age: 45 } };
    useStore.getState().setPlan(plan({ cash: 100_000, expenses: [expense(100)] }), {
      life: { paths: [[child], []], at: 0, tests: [] },
    });
    expect((await use(useShown)).preview).toBeNull();
    const lived = (await use(useLived))!;
    expect(lived.steps.map((s) => s.choice)).toEqual([child]);
    expect(lived.plan.expenses.length).toBeGreaterThan(lived.base.expenses.length);
    // The other path is without the child, so more is left.
    const left = (e: typeof lived.evaluation) => e.expected.points.at(-1)!.cash;
    expect(left(lived.other!)).toBeGreaterThan(left(lived.evaluation));
  });

  it('no example when the own plan could not be read', async () => {
    localStorage.setItem('flt-state', '{oops');
    const { useLived, useShown } = await load();
    expect(await use(useShown)).toMatchObject({ preview: null, active: null });
    expect(await use(useLived)).toBeNull();
  });
});
