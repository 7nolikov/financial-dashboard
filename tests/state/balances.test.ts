import { describe, expect, it } from 'vitest';
import { projectPlan, type Plan } from '../../src/engine';
import { dueEvents, estimateOwed, moveToMonth } from '../../src/state/balances';
import { debt, expense, plan } from '../engine/helpers';

const now = { cash: 1000, byId: {} };
const spentOnce = (p: Plan) => projectPlan(p).reduce((sum, m) => sum + m.oneOffExpenses, 0);
const once = expense(20_000, { frequency: 'once', fromAge: 40, label: 'Car' });

describe('updating balances in a later month', () => {
  // Aged 40 in January 2026; the updates below happen in June.
  it('drops a one-time cost that has happened, so it is not paid twice', () => {
    const p = plan({ expenses: [once] });
    const [event] = dueEvents(p, '2026-06');
    expect(event).toMatchObject({ kind: 'expense', label: 'Car' });
    const next = moveToMonth(p, '2026-06', { ...now, done: new Set([event!.key]) });
    expect(next.expenses).toEqual([]);
  });

  it('keeps one that is late, even after its age has passed', () => {
    const p = plan({ expenses: [once] });
    const next = moveToMonth(p, '2028-06', { ...now, done: new Set() });
    expect(next.expenses[0]!.fromAge).toBe(42);
    expect(spentOnce(next)).toBe(20_000);
  });

  it('asks about nothing in the month the plan was made', () => {
    expect(dueEvents(plan({ expenses: [once] }), '2026-01')).toEqual([]);
  });

  it('turns a planned loan into a debt with its real balance', () => {
    const loan = debt(100_000, 0.03, 900, { startAge: 42 });
    const p = plan({ debts: [loan] });
    expect(dueEvents(p, '2027-12')).toEqual([]);
    const [event] = dueEvents(p, '2031-01'); // 36 payments later
    // 100,000 × 1.0025^36 − 900 × (1.0025^36 − 1) / 0.0025
    expect(estimateOwed(p, loan.id, '2031-01')).toBe(75_547);
    const next = moveToMonth(p, '2031-01', {
      cash: 0,
      byId: { [loan.id]: 75_000 },
      done: new Set([event!.key]),
    });
    expect(next.debts[0]).not.toHaveProperty('startAge');
    expect(projectPlan(next)[0]!.debt).toBe(75_000);
  });

  it('handles a home that was bought or sold in between', () => {
    const buying = plan({ home: { value: 200_000, buyAge: 41 } });
    const bought = moveToMonth(buying, '2028-01', {
      cash: 0,
      byId: {},
      home: 210_000,
      done: new Set(dueEvents(buying, '2028-01').map((e) => e.key)),
    });
    expect(bought.home).toEqual({ value: 210_000 });

    const selling = plan({ home: { value: 200_000, sellAge: 41 } });
    const done = new Set(dueEvents(selling, '2028-01').map((e) => e.key));
    expect(moveToMonth(selling, '2028-01', { cash: 0, byId: {}, done }).home).toBeUndefined();
  });
});
