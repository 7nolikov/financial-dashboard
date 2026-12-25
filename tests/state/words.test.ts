import { afterEach, describe, expect, it, vi } from 'vitest';
import { addDecision, describeDecision, withdraw } from '../../src/state/decisions';
import {
  KINDS,
  paramText,
  paramsFor,
  valuesOf,
  type ChoiceKind,
  type Param,
} from '../../src/state/life';
import { saveReminder } from '../../src/state/reminder';
import { download } from '../../src/state/transfer';
import type { Decision } from '../../src/state/validate';
import { debt, expense, income, plan } from '../engine/helpers';

const decision = (kind: Decision['kind'], amount: number, more: Partial<Decision> = {}) => ({
  kind,
  amount,
  since: '2026-01',
  done: false,
  ...more,
});

describe('words for what was decided', () => {
  it.each([
    [decision('buffer', 4500), 'Build a buffer of €4,500'],
    [decision('spend', 80), 'Spend €80 less a month'],
    [decision('earn', 300), 'Bring in €300 more a month'],
    [decision('job', 1800), 'Find a job that pays €1,800 a month'],
    [decision('invest', 200), 'Invest €200 a month'],
    [decision('cash', 9000), 'Invest €9,000 of cash'],
    [decision('retire', 69), 'Stop working at 69'],
    [decision('debt', 50, { label: 'Car' }), 'Pay €50 more a month on “Car”'],
    [decision('clear', 700), 'Repay €700 of “debt”'],
    [decision('ask', 0, { label: 'Card' }), 'Ask for a lower rate on “Card”'],
    [decision('pension', 0), 'Find out my state pension'],
  ])('%o', (d, text) => expect(describeDecision(d)).toBe(text));

  it('a second decision of the same kind adds up, or replaces the first', () => {
    const list = addDecision(
      [decision('retire', 69, { before: 67 })],
      decision('retire', 70, { before: 69 }),
    );
    expect(list).toEqual([decision('retire', 70, { before: 67 })]);
    const debts = addDecision(
      [decision('debt', 50, { ref: 'a' })],
      decision('debt', 30, { ref: 'a' }),
    );
    expect(debts).toEqual([decision('debt', 80, { ref: 'a' })]);
    expect(addDecision(list, decision('earn', 100))).toHaveLength(2);
    expect(addDecision([decision('earn', 100)], decision('earn', 100))).toHaveLength(2);
  });

  it('what was decided about a loan or a job can be taken back; money moved cannot', () => {
    const loan = debt(5000, 0.05, 150);
    const job = income(500);
    const p = plan({ debts: [loan], incomes: [job], expenses: [expense(1)] });
    expect(withdraw(p, decision('debt', 50, { ref: loan.id })).debts[0]!.payment).toBe(100);
    expect(withdraw(p, decision('job', 500, { ref: job.id })).incomes).toEqual([]);
    expect(withdraw(p, decision('clear', 500, { ref: loan.id }))).toBe(p);
  });
});

describe('words beside a slider', () => {
  const text = (unit: Param['unit'], n: number) => paramText({ unit } as Param, n);
  it.each([
    ['money', 1200, '€1,200'],
    ['change', 150, '+€150'],
    ['change', -150, '−€150'],
    ['change', 0, '€0'],
    ['percent', 3.5, '3.5%'],
    ['years', 1, '1 year'],
    ['older', 0, 'the same as yours'],
    ['older', 3, '3 years older'],
    ['older', -1, '1 year younger'],
    ['age', 45, '45'],
  ] as const)('%s %s is "%s"', (unit, n, said) => expect(text(unit, n)).toBe(said));

  it('every kind says its main figure in words', () => {
    const p = plan({
      cash: 50_000,
      incomes: [income(2500)],
      expenses: [expense(1500)],
      home: { value: 200_000 },
    });
    for (const kind of Object.keys(KINDS) as ChoiceKind[]) {
      const params = paramsFor(p, kind);
      const [low, high] = (['min', 'max'] as const).map((end) =>
        KINDS[kind].detail(Object.fromEntries(params.map((x) => [x.name, x[end]]))),
      );
      for (const said of [low, high, KINDS[kind].detail(valuesOf(params))])
        expect(said, kind).not.toMatch(/NaN|undefined|^$/);
    }
  });
});

describe('files', () => {
  afterEach(() => void vi.useRealTimers());

  it('are offered under their name, and freed afterwards', () => {
    vi.useFakeTimers();
    const names: string[] = [];
    URL.createObjectURL = () => 'blob:x';
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download);
    });
    download('plan.json', '{}');
    saveReminder();
    vi.runAllTimers();
    expect(names).toEqual(['plan.json', 'money-check-in.ics']);
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
  });
});
