import { beforeEach, describe, expect, it, vi } from 'vitest';
import { evaluate, projectPlan } from '../../src/engine';
import { NO_LIFE } from '../../src/state/life';
import { EXAMPLES } from '../../src/state/examples';
import { migrateV1 } from '../../src/state/migrate-v1';
import { planFromFile, planFromHash, planLink, planToFile } from '../../src/state/transfer';
import { readPlan } from '../../src/state/validate';
import v1 from './v1-fixture.json';

const example = () => EXAMPLES[1]!.build('2026-12');
const hashOf = (link: string) => new URL(link).hash;

describe('example plans', () => {
  it.each(EXAMPLES.map((e) => [e.id, e] as const))('%s is valid and conserves money', (_, e) => {
    const plan = e.build('2026-12');
    expect(readPlan(plan)).toEqual(plan);
    const points = projectPlan(plan);
    for (let t = 1; t < points.length; t++) {
      const p = points[t]!;
      const change =
        p.interest -
        p.shortfallGrowth +
        p.income -
        p.expenses -
        p.debtPayments -
        p.contributions +
        p.withdrawals +
        p.loanProceeds +
        p.homeSale -
        p.homePurchase -
        p.debtRepaidFromSale;
      expect(Math.abs(p.cash - points[t - 1]!.cash - change)).toBeLessThan(0.01);
      // C5: nothing is sold while cash remains.
      if (p.withdrawals > 0) expect(p.cash).toBeLessThanOrEqual(0.005);
    }
  });

  it('a full evaluation of both cases stays within the time budget', () => {
    const plan = example();
    evaluate(plan);
    const start = performance.now();
    for (let i = 0; i < 20; i++) evaluate(plan);
    expect((performance.now() - start) / 20).toBeLessThan(20); // two projections of ≤10 ms
  });
});

describe('readPlan', () => {
  it('refuses plans without usable dates', () => {
    expect(readPlan(null)).toBeNull();
    expect(readPlan({ ...example(), birthDate: '' })).toBeNull();
    expect(readPlan({ ...example(), birthDate: '1990-02-30' })).toBeNull();
    expect(readPlan({ ...example(), asOf: '1900-01' })).toBeNull();
  });

  it('drops broken entries and clamps hostile numbers', () => {
    const plan = readPlan({
      ...example(),
      cash: Infinity,
      planningAge: 1e9,
      inflation: -5,
      incomes: [null, 'x', { amount: 1e300 }, { amount: NaN, frequency: 'once' }],
      debts: 'nope',
    })!;
    expect(plan).toMatchObject({ cash: 0, planningAge: 100, inflation: 0, debts: [] });
    expect(plan.incomes).toHaveLength(1);
    expect(plan.incomes[0]!.amount).toBe(1e9);
    expect(plan.home!.debtId).toBeUndefined();
    expect(projectPlan(plan).every((p) => Number.isFinite(p.netWorth))).toBe(true);
  });

  it('gives duplicate ids a new id', () => {
    const e = { id: 'same', label: 'A', amount: 1, frequency: 'monthly' };
    const ids = readPlan({ ...example(), expenses: [e, e] })!.expenses.map((x) => x.id);
    expect(new Set(ids).size).toBe(2);
  });
});

describe('links and files', () => {
  it('a plan link round-trips without the exact birth date', () => {
    const plan = { ...example(), birthDate: '1985-12-24' };
    plan.incomes[0]!.label = 'Zażółć 💶';
    const life = EXAMPLES[0]!.life!;
    const link = planLink(plan, life);
    expect(planFromHash(hashOf(link), '2026-12')).toEqual({
      plan: { ...plan, birthDate: '1985-12-01' },
      life,
    });
  });

  it('tells a broken link from an ordinary address', () => {
    expect(planFromHash('#/plan', '2026-12')).toBeUndefined();
    expect(planFromHash('#plan=%%%', '2026-12')).toBeNull();
    expect(planFromHash('#plan=e30', '2026-12')).toBeNull();
  });

  it('still opens version 1 links', () => {
    const hash = `#state=${btoa(JSON.stringify(v1.state))}`;
    expect(planFromHash(hash, '2026-01')!.plan.incomes).toHaveLength(3);
  });

  it('an exported file round-trips; other files are refused', () => {
    const checkIns = [{ asOf: '2025-12', shortAt: 936, netWorth: 12_000 }];
    const decisions = [{ kind: 'buffer' as const, amount: 5700, since: '2026-01', done: false }];
    const life = {
      paths: [[{ id: 'a', kind: 'child' as const, values: { age: 45, cost: 400 } }], []],
      at: 1,
      tests: [{ id: 'b', kind: 'job' as const, values: { age: 50 } }],
    };
    const file = planToFile(example(), { checkIns, decisions, life });
    expect(planFromFile(file)).toEqual({ plan: example(), checkIns, decisions, life });
    // Files saved before check-ins existed still open.
    const older = JSON.parse(file);
    delete older.checkIns;
    delete older.decisions;
    delete older.life;
    expect(planFromFile(JSON.stringify(older))).toEqual({
      plan: example(),
      checkIns: [],
      decisions: [],
      life: NO_LIFE,
    });
    expect(planFromFile('{}')).toBeNull();
    expect(planFromFile('not json')).toBeNull();
  });
});

describe('version 1 migration', () => {
  const plan = migrateV1(v1.state, '2026-01')!; // exactly 40

  it('keeps current and future income and drops what has ended', () => {
    expect(plan.incomes.map(({ label, kind, fromAge }) => ({ label, kind, fromAge }))).toEqual([
      { label: 'Salary', kind: 'employment', fromAge: undefined },
      { label: 'State pension', kind: 'pension', fromAge: 67 },
      { label: 'Inheritance', kind: 'other', fromAge: 55 },
    ]);
    expect(plan.expenses.map((e) => e.toAge)).toEqual([undefined, 50]);
  });

  it('does not invent balances', () => {
    expect(plan.cash).toBe(0);
    expect(plan.investments).toMatchObject([
      { label: 'ETF', balance: 0, contribution: 200, rate: 0.05, contributeToAge: 65 },
    ]);
  });

  it('keeps a debt alive past its old end date: 12,000 − 24 × 100 = 9,600', () => {
    expect(plan.debts).toMatchObject([{ label: 'Car', balance: 9600, payment: 100 }]);
  });

  it('keeps settings', () => {
    expect(plan).toMatchObject({ retirementAge: 66, inflation: 0.025, birthDate: '1986-01-01' });
  });
});

describe('saved state', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
  });
  const load = () => import('../../src/state/store');

  it('upgrades version 1, keeps a copy and asks for balances', async () => {
    localStorage.setItem('flt-state', JSON.stringify(v1));
    const { useStore, V1_BACKUP_KEY } = await load();
    expect(useStore.getState()).toMatchObject({ needsBalances: true });
    expect(useStore.getState().plan!.incomes[0]!.label).toBe('Salary');
    expect(JSON.parse(localStorage.getItem(V1_BACKUP_KEY)!)).toEqual(v1);
  });

  it.each([
    ['broken JSON', '{oops'],
    ['wrong shape', '{"state":null,"version":2}'],
    ['unusable plan', '{"state":{"plan":{"incomes":null}},"version":2}'],
    ['unusable version 1', '{"state":{"version":1,"incomes":null},"version":1}'],
  ])('survives %s and keeps a copy', async (_, content) => {
    localStorage.setItem('flt-state', content);
    const { useStore, useStorageStatus, DAMAGED_KEY } = await load();
    expect(useStore.getState().plan).toBeNull();
    expect(useStorageStatus.getState().damaged).toBe(true);
    expect(localStorage.getItem(DAMAGED_KEY)).toBe(content);
  });

  it('checks same-version data on every load', async () => {
    const plan = { ...example(), cash: 'lots', expenses: null };
    localStorage.setItem('flt-state', JSON.stringify({ state: { plan }, version: 2 }));
    const { useStore } = await load();
    expect(useStore.getState().plan).toMatchObject({ cash: 0, expenses: [] });
  });

  it('a preview never touches the saved plan', async () => {
    const { useStore } = await load();
    useStore.getState().setPlan(example());
    useStore.getState().setPreview({ title: 'X', plan: EXAMPLES[0]!.build('2026-12') });
    const saved = JSON.parse(localStorage.getItem('flt-state')!);
    expect(saved.state.plan).toEqual(example());
    expect(saved.state.preview).toBeUndefined();
  });
});
