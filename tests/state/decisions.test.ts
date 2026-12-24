import { describe, expect, it } from 'vitest';
import { evaluate, outlook, type Plan } from '../../src/engine';
import { addDecision, asThingsAre, decide, withdraw } from '../../src/state/decisions';
import { nextSteps } from '../../src/state/next-steps';
import { ageRange } from '../../src/state/range';
import { reminderFile } from '../../src/state/reminder';
import {
  NO_TRIAL,
  facts,
  isEmpty,
  keepable,
  payoff,
  workSpan,
  type Trial,
} from '../../src/state/trial';
import { verdict } from '../../src/state/verdict';
import { readDecisions, readPlan, type Decision } from '../../src/state/validate';
import { debt, expense, income, plan } from '../engine/helpers';
import { PEOPLE } from '../people/people';

const trial = (over: Partial<Trial>): Trial => ({ ...NO_TRIAL, ...over });
const base = (over: Partial<Plan> = {}) =>
  plan({
    cash: 9000,
    incomes: [income(2000), income(1000, { kind: 'pension', fromAge: 67 })],
    expenses: [expense(900), expense(600)],
    ...over,
  });

describe('decisions', () => {
  it('names each thing that has to be done, and links it to its entry', () => {
    const { plan: next, decisions } = decide(
      base(),
      trial({ spend: -150, invest: 200, earn: 100, retireAt: 69 }),
      '2026-01',
    );
    expect(decisions.map((d) => [d.kind, d.amount])).toEqual([
      ['spend', 150],
      ['earn', 100],
      ['invest', 200],
      ['retire', 69],
    ]);
    expect(next.incomes.some((i) => i.id === decisions[1]!.ref)).toBe(true);
    expect(next.investments[0]!.id).toBe(decisions[2]!.ref);
    expect(readDecisions(JSON.parse(JSON.stringify(decisions)))).toEqual(decisions);
  });

  it('each one can be taken back, and then the plan is what it was', () => {
    const p = base({ debts: [debt(8000, 0.1, 200)] });
    for (const levers of [
      { spend: -150 },
      { earn: 100 },
      { invest: 200 },
      { retireAt: 62 },
      { retireAt: 70 },
      { payDebt: 100 },
    ]) {
      const { plan: next, decisions } = decide(p, trial(levers), '2026-01');
      expect(next).not.toEqual(p);
      expect(decisions).toHaveLength(1);
      expect(withdraw(next, decisions[0]!)).toEqual(p);
    }
  });

  it('two cuts become one decision: €80 + €70 = €150', () => {
    const cut = (amount: number): Decision => ({
      kind: 'spend',
      amount,
      since: '2026-01',
      done: false,
    });
    expect(addDecision([cut(80)], cut(70))).toEqual([cut(150)]);
  });

  it('drops broken entries from storage', () => {
    expect(readDecisions([{ kind: 'x' }, null, { kind: 'buffer', amount: 'a' }, 3])).toEqual([]);
    expect(readDecisions('no')).toEqual([]);
  });
});

describe('limits count what was already decided (W9)', () => {
  // Spends 1,600 after a cut of 400: 20% of the first 2,000 is used up.
  const p = plan({
    birthDate: '1976-01-15',
    cash: 20_000,
    incomes: [income(2000), income(1200, { kind: 'pension', fromAge: 67 })],
    expenses: [expense(1600)],
  });
  const done = (kind: Decision['kind'], amount: number): Decision => ({
    kind,
    amount,
    since: p.asOf,
    done: true,
  });
  const asked = (decisions: Decision[]) => {
    const gap = nextSteps(p, evaluate(p), p.asOf, decisions).find((s) => s.id === 'gap')!;
    return gap.action!.trial!;
  };

  it('suggests a cut or more income only while there is something left of the limit', () => {
    expect(asked([]).spend).toBeLessThan(0);
    expect(asked([done('spend', 400)]).spend).toBe(0);
    const both = asked([done('spend', 400), done('earn', 500)]);
    expect([both.spend, both.earn]).toEqual([0, 0]);
  });
});

/** Accepts every step the app offers until it only has optional ones left. */
export function follow(start: Plan) {
  let p = start;
  let decisions: Decision[] = [];
  const titles: string[] = [];
  for (let i = 0; i < 12; i++) {
    const step = nextSteps(p, evaluate(p), p.asOf, decisions)[0]!;
    titles.push(step.title.replace(/[\d,.]+/g, '#'));
    const { trial: t, decide: now } = step.action ?? {};
    const own = now ?? step.later?.decide;
    if (own) decisions = addDecision(decisions, own);
    else if (t && !isEmpty(t) && !['track', 'room'].includes(step.id)) {
      const kept = decide(p, t, p.asOf);
      p = kept.plan;
      decisions = kept.decisions.reduce(addDecision, decisions);
    } else return { plan: p, decisions, titles, end: step.id };
  }
  return { plan: p, decisions, titles, end: 'never' };
}

describe.each(PEOPLE)('following every step: $who', ({ plan: start }) => {
  const { plan: end, decisions, titles, end: last } = follow(start);

  it('comes to an end without hearing the same advice twice', () => {
    expect(last, titles.join(' > ')).not.toBe('never');
    expect(new Set(titles).size, titles.join(' > ')).toBe(titles.length);
  });

  it('is asked for no more than is reasonable in total', () => {
    const cut = decisions.filter((d) => d.kind === 'spend').reduce((s, d) => s + d.amount, 0);
    const before = facts(start);
    // Overspending has to stop, however much it is; freeing up money for a buffer is 5%.
    const limit = Math.max(
      before.everyday * 0.25,
      before.deficit * 1.1 + before.everyday * 0.2 + 10,
    );
    expect(cut).toBeLessThanOrEqual(limit);
    expect(end.retirementAge).toBeLessThanOrEqual(Math.max(70, start.retirementAge));
  });

  it('ends on track, with things left to do, or with an honest limit', () => {
    expect(['track', 'room', 'gap', 'carry-out', 'spending']).toContain(last);
    if (['track', 'room', 'carry-out'].includes(last)) {
      expect(['tight', 'holds']).toContain(outlook(end, evaluate(end)));
    }
    expect(readPlan(end)).toEqual(end);
  });
});

describe('the range around an answer', () => {
  it('names the number that matters most, and contains the answer itself', () => {
    for (const { plan: p } of PEOPLE) {
      const age = evaluate(p).expected.results.shortfalls[0]?.startAgeMonths ?? Infinity;
      const { low, high } = ageRange(p);
      expect(low ?? Infinity).toBeLessThanOrEqual(age);
      expect(high ?? Infinity).toBeGreaterThanOrEqual(age);
    }
  });

  it('works out by hand: €12,000 for a €100 gap; 5% of €1,100 makes it €155 or €45', () => {
    const p = plan({
      birthDate: '1954-01-15', // 72
      cash: 12_000,
      incomes: [income(1000, { kind: 'pension', fromAge: 67 })],
      expenses: [expense(1100)],
    });
    // 12,000 / 155 = 77.4 months; 12,000 / 45 = 266.7 months.
    expect(ageRange(p)).toEqual({ check: 'spending', low: 72 * 12 + 77, high: 72 * 12 + 266 });
  });
});

describe('the calendar reminder', () => {
  it('starts in six months, also at the end of a long month, and holds no plan data', () => {
    const file = reminderFile(new Date(2026, 7, 31, 12), 'https://example.org/app/');
    expect(file).toContain('DTSTART;VALUE=DATE:20270201');
    expect(file).toContain('RRULE:FREQ=MONTHLY;INTERVAL=6');
    expect(file).not.toContain('€');
    expect(file.split('\r\n').at(-2)).toBe('END:VCALENDAR');
  });
});

describe('what is real and what is only intended', () => {
  it('things as they are leave out what is not done', () => {
    const p = base();
    const { plan: next, decisions } = decide(p, trial({ spend: -150, earn: 300 }), '2026-01');
    expect(asThingsAre(next, decisions)).toEqual(p);
    const done = decisions.map((d) => ({ ...d, done: true }));
    expect(asThingsAre(next, done)).toEqual(next);
  });

  it('a shortfall after work without a pension is about the missing entry', () => {
    const p = base({ incomes: [income(1600)] });
    expect(verdict(p, evaluate(p))).toBe('noPension');
    // Money that runs out while still working is a real problem.
    const poor = base({ incomes: [income(1200)] });
    expect(verdict(poor, evaluate(poor))).toBe('short');
  });

  it('bad luck is tested, never decided', () => {
    const both = trial({ spend: -50, events: { job: {}, child: {} } });
    expect(keepable(both)).toEqual({
      trial: trial({ spend: -50, events: { child: {} } }),
      testsLeftOut: true,
    });
  });
});

it('payoff by hand: €300 at 12% with €110 a month', () => {
  // 300 + 3.00 - 110 = 193.00; + 1.93 - 110 = 84.93; + 0.85 = 85.78, paid in month 3.
  const { months, interest } = payoff({ balance: 300, rate: 0.12, payment: 110 })!;
  expect(months).toBe(3);
  expect(interest).toBeCloseTo(5.78, 2);
  expect(payoff({ balance: 1000, rate: 0.12, payment: 10 })).toBeNull();
});

it('working years need work', () => {
  const p = base();
  const now = 40 * 12;
  expect(workSpan({ ...p, birthDate: '1986-01-15', asOf: '2026-01' })).toEqual({
    from: now,
    to: p.retirementAge * 12,
  });
  expect(workSpan(base({ incomes: [income(900, { kind: 'pension', fromAge: 67 })] }))).toBeNull();
  const short = base({
    birthDate: '1986-01-15',
    incomes: [income(900, { fromAge: 45, toAge: 50 })],
  });
  expect(workSpan(short)).toEqual({ from: 540, to: 600 });
});
