import { describe, it, expect } from 'vitest';
import { useStore, type PresetName } from '../../src/state/store';
import { presets } from '../../src/state/presets';
import { computeSeries } from '../../src/state/selectors';

/**
 * Preset integrity + archetype-outcome tests.
 *
 * The six presets are designed as extremal financial archetypes (see
 * docs/DATA_DESIGN.md). These tests pin the *shape* of each life story — if a
 * data tweak breaks a narrative (e.g. the entrepreneur no longer dips into the
 * red, or the median European suddenly retires rich), a test fails.
 * All series values below are REAL (today's €) — the presets' display default.
 */

const NAMES: PresetName[] = ['worker', 'investor', 'businessman', 'loaner', 'gig', 'average'];

function series(name: PresetName) {
  return computeSeries(presets[name]());
}

function at(s: ReturnType<typeof computeSeries>, age: number) {
  return s[age * 12]!;
}

/** FIRE number as OverviewCard computes it: 25× annual expenses at current age. */
function fireNumber(name: PresetName) {
  const state = presets[name]();
  const s = computeSeries(state);
  const dobYear = new Date(state.dobISO).getFullYear();
  const cur = s[Math.min((2026 - dobYear) * 12, s.length - 1)]!;
  return cur.expense * 12 * 25;
}

function fireAge(name: PresetName): number | null {
  const target = fireNumber(name);
  const p = series(name).find((p) => p.invest >= target);
  return p ? Math.floor(p.m / 12) : null;
}

describe('preset data integrity (all six)', () => {
  it('every preset simulates to finite values over the full century', () => {
    for (const name of NAMES) {
      const s = series(name);
      expect(s).toHaveLength(1200);
      for (const p of s) {
        expect(Number.isFinite(p.income)).toBe(true);
        expect(Number.isFinite(p.expense)).toBe(true);
        expect(Number.isFinite(p.netWorth)).toBe(true);
        expect(Number.isFinite(p.invest)).toBe(true);
        expect(Number.isFinite(p.loans)).toBe(true);
        expect(Number.isFinite(p.cashFlow)).toBe(true);
      }
    }
  });

  it('salary phases never overlap — no month double-counts employment income', () => {
    for (const name of NAMES) {
      const incomes = presets[name]().incomes.filter(
        (i) =>
          i.category === 'employment' &&
          i.recurrence.kind === 'recurring' &&
          i.recurrence.everyMonths === 1,
      );
      for (let m = 0; m < 1200; m++) {
        const active = incomes.filter((i) => {
          const r = i.recurrence;
          if (r.kind !== 'recurring') return false;
          return m >= r.start.monthIndex && (r.end == null || m <= r.end.monthIndex);
        });
        if (active.length > 1) {
          throw new Error(
            `${name}: ${active.length} monthly employment incomes active at month ${m}: ` +
              active.map((i) => i.label).join(', '),
          );
        }
      }
    }
  });

  it('loan payments are never duplicated as expense entries', () => {
    // The engine subtracts loan payments from cash flow; an expense line for
    // the same payment would double-charge it (the old presets did this).
    const forbidden = /loan|credit card|mortgage payment/i;
    for (const name of NAMES) {
      for (const e of presets[name]().expenses) {
        expect(e.label).not.toMatch(forbidden);
      }
    }
  });

  it('every preset includes a state pension starting at its statutory age', () => {
    for (const name of NAMES) {
      const pension = presets[name]().incomes.find((i) => i.category === 'government');
      expect(pension, `${name} has no state pension`).toBeDefined();
      expect(pension!.amount).toBeGreaterThan(500);
    }
  });

  it('uses the EU HICP inflation table with real-terms display by default', () => {
    for (const name of NAMES) {
      const infl = presets[name]().inflation;
      expect(infl.mode).toBe('yearlyTable');
      expect(infl.baseYear).toBe(2026);
      expect(infl.yearlyRates?.[2022]).toBeCloseTo(0.084); // energy-shock year
      expect(infl.yearlyRates?.[2050]).toBeCloseTo(0.02); // ECB target forward
      expect(infl.display.seriesMode).toBe('real');
    }
  });

  it('default zoom starts at age 18 so the flat childhood years are cropped', () => {
    for (const name of NAMES) {
      expect(presets[name]().chart.zoom.minMonth).toBe(18 * 12);
    }
  });
});

describe('archetype outcomes', () => {
  it('worker: no negative cash-flow months, FIRE just before retiring at 67', () => {
    const s = series('worker');
    const negative = s.filter((p) => p.m >= 22 * 12 && p.m < 67 * 12 && p.cashFlow < 0);
    expect(negative).toHaveLength(0);
    const f = fireAge('worker');
    expect(f).not.toBeNull();
    expect(f!).toBeGreaterThanOrEqual(60);
    expect(f!).toBeLessThan(67);
    expect(at(s, 67).netWorth).toBeGreaterThan(500_000);
  });

  it('investor: financially independent in their late 30s, never depletes', () => {
    const f = fireAge('investor');
    expect(f).not.toBeNull();
    expect(f!).toBeLessThanOrEqual(40);
    const s = series('investor');
    expect(s.some((p) => p.savingsDepleted)).toBe(false);
    // Lives off the portfolio from 45 to 100 and still ends a millionaire.
    expect(at(s, 92).netWorth).toBeGreaterThan(1_000_000);
  });

  it('businessman: valley of death in the early 30s, step-jump exit at 50', () => {
    const s = series('businessman');
    let minNW = Infinity;
    for (const p of s) {
      if (p.m >= 29 * 12 && p.m < 35 * 12) minNW = Math.min(minNW, p.netWorth);
    }
    expect(minNW).toBeLessThan(-40_000); // leveraged lean years
    // The €400k exit lands as a visible step in investments at 50 (the
    // one-time principal is injected in the month it occurs).
    const before = s[50 * 12 - 1]!.invest;
    const after = at(s, 50).invest;
    expect(after - before).toBeGreaterThan(250_000);
  });

  it('loaner (student): starts ~€40k in the red, net worth positive by 33', () => {
    const s = series('loaner');
    expect(at(s, 24).netWorth).toBeLessThan(-30_000);
    expect(at(s, 33).netWorth).toBeGreaterThan(0);
    // Still reaches an ordinary retirement — the recoverable bad start.
    const f = fireAge('loaner');
    expect(f).not.toBeNull();
    expect(f!).toBeLessThan(67);
  });

  it('gig: never reaches FIRE and outlives their savings in their 80s', () => {
    expect(fireAge('gig')).toBeNull();
    const s = series('gig');
    const depleted = s.find((p) => p.m > 67 * 12 && p.savingsDepleted);
    expect(depleted).toBeDefined();
    const deplAge = Math.floor(depleted!.m / 12);
    expect(deplAge).toBeGreaterThan(75);
    expect(deplAge).toBeLessThan(95);
  });

  it('average: the median European runs out of money in their 80s', () => {
    expect(fireAge('average')).toBeNull();
    const s = series('average');
    const depleted = s.find((p) => p.m > 67 * 12 && p.savingsDepleted);
    expect(depleted).toBeDefined();
    const deplAge = Math.floor(depleted!.m / 12);
    expect(deplAge).toBeGreaterThan(75);
    expect(deplAge).toBeLessThan(95);
  });

  it('wealth at 67 is ordered: investor > businessman > worker > loaner > average/gig', () => {
    // Compared at the traditional retirement age — after 67 the entrepreneur
    // rightly spends their wealth down while the worker's pension carries them.
    const nw67 = (n: PresetName) => at(series(n), 67).netWorth;
    expect(nw67('investor')).toBeGreaterThan(nw67('businessman'));
    expect(nw67('businessman')).toBeGreaterThan(nw67('worker'));
    expect(nw67('worker')).toBeGreaterThan(nw67('loaner'));
    expect(nw67('loaner')).toBeGreaterThan(nw67('average'));
    expect(nw67('loaner')).toBeGreaterThan(nw67('gig'));
  });
});

describe('store preset actions', () => {
  it('loadPreset loads the preset and tracks activePreset', () => {
    const store = useStore.getState();
    store.loadPreset('investor');
    const state = useStore.getState();
    expect(state.dobISO).toBe('1992-01-01');
    expect(state.activePreset).toBe('investor');
    expect(state.incomes.length).toBeGreaterThan(0);
  });

  it('clearAllData empties the plan but keeps basic settings', () => {
    const store = useStore.getState();
    store.loadPreset('investor');
    store.clearAllData();
    const state = useStore.getState();
    expect(state.incomes).toHaveLength(0);
    expect(state.expenses).toHaveLength(0);
    expect(state.investments).toHaveLength(0);
    expect(state.loans).toHaveLength(0);
    expect(state.safetySavings).toHaveLength(0);
    expect(state.milestones).toHaveLength(0);
    expect(state.inflation).toBeDefined();
    expect(state.activePreset).toBe('custom');
  });
});
