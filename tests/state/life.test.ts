import { describe, expect, it } from 'vitest';
import { evaluate, type Plan } from '../../src/engine';
import { answerOf, impact, isAtOnce, missingIn, tightest } from '../../src/state/answer';
import { moveToMonth } from '../../src/state/balances';
import { earliestAge, fitOf, shortageText, wayOut } from '../../src/state/fit';
import { EXAMPLES } from '../../src/state/examples';
import {
  KINDS,
  NO_LIFE,
  applyLife,
  foldRetirement,
  isTest,
  layLife,
  loanPayment,
  paramsFor,
  readLife,
  type Choice,
  type ChoiceKind,
  type Values,
} from '../../src/state/life';
import { NO_TRIAL, absorbDue, applyTrial, facts, findWays, settle } from '../../src/state/trial';
import { readPlan } from '../../src/state/validate';
import { debt, expense, income, plan } from '../engine/helpers';
import { PEOPLE } from '../people/people';

const ALL = Object.keys(KINDS) as ChoiceKind[];
const choice = (kind: ChoiceKind, values: Values, id: string = kind): Choice => ({
  id,
  kind,
  values,
});

/** 40, no inflation: €2,000 from work, €1,000 of pension from 67, €1,500 of spending. */
const typical = (over: Partial<Plan> = {}) =>
  plan({
    incomes: [income(2000), income(1000, { kind: 'pension', fromAge: 67 })],
    expenses: [expense(900), expense(600)],
    ...over,
  });
const live = (base: Plan, ...path: Choice[]) => {
  const { points } = evaluate(applyLife(base, path)).expected;
  /** The first month at that age. */
  return (age: number) => points.find((p) => p.ageMonths === age * 12 + 1)!;
};

describe('each decision, worked out by hand', () => {
  it('a child costs €400 for 18 years, and €300 more in the first 3', () => {
    const at = live(typical(), choice('child', { age: 42, cost: 400, early: 300 }));
    expect([41, 42, 44, 45, 59, 60].map((a) => at(a).expenses)).toEqual([
      1500, 2200, 2200, 1900, 1900, 1500,
    ]);
  });

  it('supporting a relative costs €300 for 5 years and then stops', () => {
    const at = live(typical(), choice('support', { age: 50, cost: 300, years: 5 }));
    expect([49, 50, 54, 55].map((a) => at(a).expenses)).toEqual([1500, 1800, 1800, 1500]);
  });

  it('a big cost and a gift each count once, in the month of the birthday', () => {
    const at = live(
      typical(),
      choice('cost', { age: 45, cost: 10_000 }),
      choice('gift', { age: 50, amount: 20_000 }),
    );
    expect([44, 45, 46].map((a) => at(a).expenses)).toEqual([1500, 11_500, 1500]);
    expect([49, 50, 51].map((a) => at(a).income)).toEqual([2000, 22_000, 2000]);
    // €500 left in each of 121 months, less the cost, plus the gift.
    expect(at(50).cash).toBe(121 * 500 - 10_000 + 20_000);
  });

  it('a partner 3 years younger works until I am 70, then has a pension', () => {
    const at = live(
      typical(),
      choice('partner', { age: 42, pay: 1800, cost: 700, pension: 900, older: -3, savings: 5000 }),
    );
    expect(at(41).income).toBe(2000);
    expect(at(42).income).toBe(2000 + 1800 + 5000);
    expect(at(43).income).toBe(3800);
    expect(at(43).expenses).toBe(2200);
    // I stop at 67 with €1,000; they stop at 67, when I am 70.
    expect([at(67).income, at(69).income, at(70).income]).toEqual([2800, 2800, 1900]);
  });

  it('a separation ends their pay and the costs for two, and savings are given up', () => {
    const path = [choice('partner', { age: 40, pay: 1800, cost: 700, pension: 900 })];
    const at = live(typical(), ...path, choice('separate', { age: 50, savings: 9000, cost: 200 }));
    expect([at(49).income, at(50).income]).toEqual([3800, 2000]);
    expect(at(50).expenses).toBe(1500 + 200 + 9000);
    expect(at(51).expenses).toBe(1700);
    expect(at(67).income).toBe(1000);
    // Without another number it is half of the savings: 60 months × (3,800 − 2,200) / 2.
    const together = applyLife(typical(), path);
    expect(paramsFor(together, 'separate').find((p) => p.name === 'savings')!.start).toBe(48_000);
  });

  it('a home is paid from savings and a loan, with fees and upkeep, and rent stops', () => {
    // €160,000 at 3.5% over 300 months is €801.00 by the annuity formula.
    expect(loanPayment(160_000, 0.035, 25)).toBeCloseTo(801, 1);
    expect(loanPayment(1200, 0, 1)).toBe(100);
    const base = typical({
      cash: 80_000,
      expenses: [expense(800, { label: 'Rent' }), expense(700)],
    });
    const home = { age: 43, price: 200_000, deposit: 40_000, fees: 10, upkeep: 1.5, rate: 3.5 };
    const at = live(base, choice('home', home));
    expect(at(42).expenses).toBe(1500);
    const month = at(43);
    expect(month.homePurchase - month.loanProceeds).toBe(40_000);
    // 1.5% of €200,000 a year is €250 a month; the fees are €20,000.
    expect(month.expenses).toBe(700 + 250 + 20_000);
    expect(at(44).expenses).toBe(950);
    expect(at(44).debtPayments).toBeCloseTo(801, 1);
    expect([at(67).debtPayments, at(69).debtPayments]).toEqual([expect.closeTo(801, 1), 0]);
  });

  it('moving to a cheaper place counts from then on, also after a dearer one', () => {
    const at = live(
      typical(),
      choice('move', { age: 45, change: 300, cost: 1000 }, 'a'),
      choice('move', { age: 50, change: -200, cost: 0 }, 'b'),
    );
    expect([44, 45, 46, 49, 50].map((a) => at(a).expenses)).toEqual([1500, 2800, 1800, 1800, 1600]);
  });

  it('selling repays the loan, pays the costs and the next home', () => {
    const mortgage = debt(50_000, 0, 100);
    const base = typical({ debts: [mortgage], home: { value: 300_000, debtId: mortgage.id } });
    const at = live(base, choice('sell', { age: 50, price: 150_000, rent: 0, fees: 5 }));
    // 120 payments of €100 leave €38,000, and the one in this month €37,900.
    expect(at(50).homeSale - at(50).debtRepaidFromSale).toBe(300_000 - 37_900);
    expect(at(50).oneOffExpenses).toBe(150_000 + 15_000);
    expect([at(51).home, at(51).debt]).toEqual([0, 0]);
  });

  it('a new job replaces pay, and part-time work later follows from it', () => {
    const at = live(
      typical(),
      choice('part-time', { age: 60, share: 50 }),
      choice('newjob', { age: 45, pay: 2600 }),
    );
    expect([44, 45, 59, 60, 66].map((a) => at(a).income)).toEqual([2000, 2600, 2600, 1300, 1300]);
    // Seven years at half: 3.5 years × 2.5% = 8.75% less pension.
    expect(at(67).income).toBe(912.5);
  });

  it('a business costs money first, earns little, then more', () => {
    const at = live(
      typical(),
      choice('business', { age: 45, cost: 8000, years: 3, early: 400, pay: 3000 }),
    );
    expect([44, 45, 47, 48, 67].map((a) => at(a).income)).toEqual([2000, 400, 400, 3000, 1000]);
    expect(at(45).oneOffExpenses).toBe(8000);
  });

  it('time off and stopping early leave the pension of a partner alone', () => {
    const base = typical();
    const theirs = { ...base.incomes.find((i) => i.kind === 'pension')! };
    base.incomes.push({ ...theirs, id: 'theirs', label: "Partner's pension", amount: 1000 });
    for (const path of [[choice('break', { age: 45, years: 2 })], [choice('retire', { age: 60 })]])
      expect(applyLife(base, path).incomes.find((i) => i.id === 'theirs')!.amount).toBe(1000);
  });

  it('two years off work stop pay and lower the pension by 5%', () => {
    const at = live(typical(), choice('break', { age: 45, years: 2, benefit: 700 }));
    expect([44, 45, 46, 47, 67].map((a) => at(a).income)).toEqual([2000, 700, 700, 2000, 950]);
  });

  it('stopping work at 60 lowers the pension by 17.5%, wherever it stands in the list', () => {
    const path = [choice('part-time', { age: 58, share: 50 }), choice('retire', { age: 60 })];
    const at = live(typical(), ...path);
    expect([57, 58, 60].map((a) => at(a).income)).toEqual([2000, 1000, 0]);
    // 825, and one year in total lost to part-time work: 2.5% less.
    expect(at(67).income).toBeCloseTo(825 * 0.975, 2);
  });

  it('bad luck: a lost job, illness, care, and the death of a partner', () => {
    const job = live(typical(), choice('job', { age: 45, years: 1, benefit: 900 }));
    expect([44, 45, 46].map((a) => job(a).income)).toEqual([2000, 900, 2000]);
    const ill = live(typical(), choice('illness', { age: 45, years: 2, share: 60, cost: 100 }));
    expect([44, 45, 46, 47].map((a) => ill(a).income)).toEqual([2000, 1200, 1200, 2000]);
    expect([46, 47].map((a) => ill(a).expenses)).toEqual([1600, 1500]);
    const care = live(typical(), choice('care', { age: 85, cost: 1000 }));
    expect([84, 85, 94].map((a) => care(a).expenses)).toEqual([1500, 2500, 2500]);
    const left = live(
      typical(),
      choice('partner', { age: 40, pay: 1800, cost: 700, pension: 900 }),
      choice('widow', { age: 70, pension: 500 }),
    );
    expect([69, 70].map((a) => left(a).income)).toEqual([1900, 1500]);
    expect([69, 70].map((a) => left(a).expenses)).toEqual([2200, 1500]);
  });
});

describe('a path', () => {
  it('says what cannot happen instead of counting it', () => {
    const reasons = (...path: Choice[]) =>
      layLife(typical(), path).steps.map((s) => s.blocked !== null);
    expect(reasons(choice('sell', { age: 50 }))).toEqual([true]);
    expect(reasons(choice('separate', { age: 50 }))).toEqual([true]);
    // In the order of life, not of the list: the home is bought before it is sold.
    expect(reasons(choice('sell', { age: 70 }), choice('home', { age: 45 }))).toEqual([
      false,
      false,
    ]);
    expect(reasons(choice('home', { age: 45 }), choice('home', { age: 50 }, 'b'))).toEqual([
      false,
      true,
    ]);
    const alone = typical();
    expect(applyLife(alone, [choice('sell', { age: 50 })])).toBe(alone);
  });

  it('an end of work counts for someone whose job is still ahead', () => {
    const base = { ...typical(), incomes: typical().incomes.filter((i) => i.kind === 'pension') };
    const path = [choice('retire', { age: 60 }), choice('newjob', { age: 45, pay: 2000 })];
    const { plan, steps } = layLife(base, path);
    expect(steps.map((s) => s.blocked)).toEqual([null, null]);
    expect(plan.retirementAge).toBe(60);
    expect(layLife(base, [path[0]!]).steps[0]!.blocked).toMatch(/no pay from work/);
  });

  it('two children and two breaks each count', () => {
    const at = live(
      typical(),
      choice('child', { age: 41, cost: 400 }, 'a'),
      choice('child', { age: 43, cost: 400 }, 'b'),
      choice('break', { age: 41, years: 1 }, 'c'),
      choice('break', { age: 43, years: 1 }, 'd'),
    );
    expect([42, 43, 59].map((a) => at(a).expenses)).toEqual([1900, 2300, 1900]);
    expect([41, 42, 43, 44].map((a) => at(a).income)).toEqual([0, 2000, 0, 2000]);
  });

  it('a home bought before a check-in costs no upkeep after it is sold', () => {
    const path = [choice('home', { age: 41 }), choice('sell', { age: 50 })];
    const { plan, life } = absorbDue(typical(), { paths: [path], at: 0, tests: [] }, '2027-03');
    expect(life.paths[0]!.map((c) => c.kind)).toEqual(['sell']);
    const upkeep = applyLife(plan, life.paths[0]!).expenses.find((e) => /Upkeep/.test(e.label));
    expect(upkeep).toMatchObject({ fromAge: 41, toAge: 50 });
  });

  it('a check-in turns what has happened into entries, and keeps what is ahead', () => {
    const life = {
      paths: [
        [choice('child', { age: 41, cost: 400 }), choice('home', { age: 45, price: 200_000 })],
        [choice('newjob', { age: 41, pay: 9000 })],
      ],
      at: 0,
      tests: [choice('job', { age: 41 })],
    };
    const next = absorbDue(typical(), life, '2027-03');
    expect(next.life.paths.map((p) => p.map((c) => c.kind))).toEqual([['home'], []]);
    expect(next.life.tests).toHaveLength(1);
    expect(next.plan.expenses.at(-1)).toMatchObject({ label: 'Child', amount: 400, fromAge: 41 });
    expect(next.plan.incomes).toHaveLength(2);
    const same = absorbDue(typical(), life, '2026-05');
    expect(same.life).toBe(life);
    // A home whose time has come is asked about, and can be marked as bought.
    const later = absorbDue(typical(), { ...life, at: 0 }, '2031-03');
    const moved = moveToMonth(later.plan, '2031-03', {
      cash: 1000,
      byId: {},
      done: new Set(['done-buy-home', `done-debt-${later.plan.home!.debtId}`]),
    });
    expect(moved.home).toMatchObject({ value: 200_000 });
    expect(moved.home!.buyAge).toBeUndefined();
  });
});

describe('the answer about a whole life', () => {
  it('a year without pay is a shortage to bridge, not the end of money', () => {
    // 12 × €500 = €6,000 is saved by 41 and lasts 4 months without pay. The other 8 months
    // cost €12,000, which €500 a month refills in 24 months: short for 8 + 23 months.
    const p = applyLife(
      typical({ incomes: [income(2000), income(1500, { kind: 'pension', fromAge: 67 })] }),
      [choice('job', { age: 41, years: 1 })],
    );
    const e = evaluate(p);
    expect(answerOf(e.expected, 95)).toMatchObject({
      passing: true,
      text: 'at age 41',
      until: 41 * 12 + 4,
    });
    const without = evaluate(
      typical({ incomes: [income(2000), income(1500, { kind: 'pension', fromAge: 67 })] }),
    );
    expect(impact(without, e, p).text).toMatch(/^Short for 2 years 7 months at 41, by /);
  });

  it('names the end when a short shortage comes before a lasting one', () => {
    // €6,000 saved by 41, then €700 a month too much for a year: 3 or 4 months short, and
    // €500 a month brings it back.
    const tight = typical({
      expenses: [expense(1500), expense(1200, { fromAge: 41, toAge: 42 })],
    });
    const answer = answerOf(evaluate(tight).expected, 95);
    // 8 × 700 = 5,600 fits in 6,000; the ninth month does not. −2,400 needs five months.
    expect(answer.early).toMatchObject({ startAgeMonths: 41 * 12 + 8, months: 4 + 4 });
    expect(answer.text).toMatch(/^age \d\d$/);
    expect(answer.passing).toBe(false);
  });

  it('a payment nobody can make is the answer, with the sum missing on that day', () => {
    // €6,500 at the end of that month, against a car for €7,000.
    const p = typical({
      expenses: [expense(1500), expense(7000, { frequency: 'once', fromAge: 41, label: 'Car' })],
    });
    const { expected } = evaluate(p);
    const answer = answerOf(expected, 95);
    expect(answer).toMatchObject({ atOnce: true, passing: true, text: 'at age 41' });
    expect(missingIn(expected.points, answer.gap!)).toBe('about €500 at once');
  });

  it('finds the tightest moment: €10,000 saved, €9,000 paid at 41', () => {
    const p = typical({
      incomes: [income(2000), income(1500, { kind: 'pension', fromAge: 67 })],
      cash: 4000,
      expenses: [expense(1500), expense(9000, { frequency: 'once', fromAge: 41 })],
    });
    const { points } = evaluate(p).expected;
    const low = tightest(points)!;
    // 4,000 + 13 × 500 − 9,000 = 1,500
    expect(low.ageMonths).toBe(41 * 12 + 1);
    expect(points[low.index]!.spendable).toBe(1500);
  });
});

describe('for all fifty people and every decision (W18)', () => {
  it.each(PEOPLE)('$who', ({ plan: base }) => {
    const couple = applyLife(base, [choice('partner', { age: facts(base).age })]);
    for (const p of [base, couple]) {
      for (const kind of ALL) {
        const { plan: next, steps } = layLife(p, [choice(kind, {})]);
        const { blocked, values } = steps[0]!;
        const text = `${kind}: ${blocked ?? ''} ${KINDS[kind].detail(values)}`;
        expect(text).not.toMatch(/NaN|undefined|Infinity/);
        if (blocked) {
          expect(next).toBe(p);
          continue;
        }
        for (const v of Object.values(values)) expect(Number.isFinite(v), text).toBe(true);
        // What a check-in would save is a valid plan, without borrowed ids.
        const saved = settle(next).plan;
        expect(readPlan(JSON.parse(JSON.stringify(saved))), text).toEqual(saved);
        expect(JSON.stringify(saved)).not.toContain('whatif-');
        const ids = [...saved.incomes, ...saved.expenses].map((f) => f.id);
        expect(new Set(ids).size).toBe(ids.length);
        const effect = impact(evaluate(p), evaluate(next), next);
        expect(effect.text, text).not.toMatch(/NaN|undefined|Infinity|€0/);
        // A cost never looks like a gain, nor a gift like a loss.
        const bad = ['child', 'support', 'cost', 'job', 'illness', 'care'].includes(kind);
        if (bad) expect(effect.tone, `${text} ${effect.text}`).not.toBe('better');
        if (kind === 'gift') expect(effect.tone, `${text} ${effect.text}`).not.toBe('worse');
      }
    }
  });
});

describe('whether a decision can be paid for (W24)', () => {
  it('a home, by hand: €500 a month and no savings', () => {
    // Deposit €10,000 and 10% of €100,000 in fees: €20,000. After 40 months of €500 it is there,
    // and the purchase comes in month 12n + 1: 37 months are not enough at 43, 49 are at 44.
    const home = choice('home', {
      age: 41,
      price: 100_000,
      deposit: 10_000,
      fees: 10,
      upkeep: 0,
      rent: 600,
    });
    const fit = fitOf(typical(), [home], home)!;
    // 13 × 500 = 6,500, and €600 of rent has stopped: 20,000 − 7,100 = 12,900.
    expect(shortageText(fit)).toBe('At 41 about €13,000 is missing at once.');
    expect(fit.age).toBe(44);
    expect(fitOf(typical(), [home], { ...home, values: { ...home.values, age: 44 } })).toBeNull();
    expect(wayOut('home', fit)).toMatch(/^From 44/);
  });

  it.each(PEOPLE)('what is said about $who is true', ({ plan: base }) => {
    for (const kind of ['home', 'business', 'cost', 'move', 'break'] as const) {
      const c = choice(kind, {});
      const { plan: next, steps } = layLife(base, [c]);
      if (steps[0]!.blocked) continue;
      const [before, after] = [evaluate(base), evaluate(next)];
      const { points, results } = after.expected;
      const effect = impact(before, after, next);
      const said = [effect.text, ...results.shortfalls.map((g) => missingIn(points, g))].join(' ');
      for (const g of results.shortfalls) {
        const p = points[g.startAgeMonths - points[0]!.ageMonths + 1]!;
        const text = missingIn(points, g);
        // A sum that is missing on one day is never spread over months, and the sum is right.
        expect(/at once/.test(text), said).toBe(isAtOnce(points, g));
        if (!isAtOnce(points, g)) continue;
        const sum = Number(/€([\d,]+)/.exec(text)![1]!.replaceAll(',', ''));
        expect(Math.abs(sum - -p.cash / p.index)).toBeLessThanOrEqual(
          Math.max(5, (-p.cash / p.index) * 0.051),
        );
      }
      const fit = fitOf(base, [c], c);
      // Also when money was short before: a payment nobody can make never "changes little".
      if (fit?.shortage.atOnce) {
        expect(effect.tone, said).toBe('worse');
        expect(effect.text).toMatch(/^Not enough money at \d+: about €[\d,]+ at once$/);
        expect(shortageText(fit)).toContain(/€[\d,]+/.exec(effect.text)![0]);
      }
      // Whatever is offered instead really works.
      const works = (values: Values) => {
        const other = { ...c, values: { ...steps[0]!.values, ...values } };
        const about = `${kind} ${JSON.stringify(values)}`;
        expect(fitOf(base, [other], other), about).toBeNull();
        const { plan } = layLife(base, [other]);
        const from = other.values['age']! * 12;
        const until = Math.max(plan.retirementAge * 12, from + 24);
        const short = evaluate(plan).expected.results.shortfalls.filter(
          (s) => s.startAgeMonths < until && s.startAgeMonths + s.months > from,
        );
        expect(short, about).toEqual([]);
        expect(from).toBeLessThan(plan.planningAge * 12);
      };
      if (fit?.age != null) works({ age: fit.age });
      if (fit?.size) works(fit.size.change);
      if (kind === 'home') {
        const first = earliestAge(base, [c], c);
        if (first !== null) works({ age: first });
      }
    }
  });

  it.each(PEOPLE)('care is never small for $who, also when money is short already', ({ plan }) => {
    const { plan: next, steps } = layLife(plan, [choice('care', {})]);
    // At 94 with a plan until 95, care would start after the plan ends.
    if (steps[0]!.blocked || steps[0]!.values['age']! >= plan.planningAge) return;
    const effect = impact(evaluate(plan), evaluate(next), next, true);
    expect(effect.tone).toBe('worse');
    expect(effect.text).toMatch(/€|less|longer/);
  });

  it.each(PEOPLE)('losing a partner is never good news for $who', ({ plan: base }) => {
    const couple = applyLife(base, [choice('partner', { age: facts(base).age })]);
    for (const kind of ['widow', 'separate'] as const) {
      const { plan: next } = layLife(couple, [choice(kind, {})]);
      expect(impact(evaluate(couple), evaluate(next), next, true).tone).not.toBe('better');
    }
  });
});

describe('small changes on top of big decisions', () => {
  it.each(EXAMPLES)('what is suggested is enough in the life of the $short', (e) => {
    const { plan: base, path } = foldRetirement(e.build('2026-01'), e.life!.paths[0]!);
    const { goal, ways } = findWays(base, path);
    for (const w of ways) {
      const after = evaluate(applyTrial(base, { ...NO_TRIAL, ...w.levers }, path));
      const { shortfalls } = (goal === 'expected' ? after.expected : after.cautious).results;
      expect(shortfalls.length === 0, w.title).toBe(w.shortAt === null);
    }
  });

  it('a decision about the end of work can be folded into the plan without a change', () => {
    const path = [choice('retire', { age: 60 }), choice('child', { age: 45 })];
    const base = typical();
    const folded = foldRetirement(base, path);
    expect(folded.plan.retirementAge).toBe(60);
    expect(applyLife(folded.plan, folded.path)).toEqual(applyLife(base, path));
  });
});

describe('reading saved decisions', () => {
  it('keeps what is valid and drops the rest', () => {
    const good = choice('child', { age: 45, cost: 400 });
    expect(readLife({ paths: [[good], []], at: 1, tests: [choice('job', { age: 50 })] })).toEqual({
      paths: [[good], []],
      at: 1,
      tests: [choice('job', { age: 50 })],
    });
    for (const raw of [null, 1, 'x', [], {}, { paths: 'x' }, { paths: [] }])
      expect(readLife(raw)).toEqual(NO_LIFE);
    const bad = [
      choice('job', { age: 50 }),
      { id: 'x', kind: 'constructor', values: { age: 50 } },
      { id: 'x', kind: 'child', values: {} },
      { id: 'x', kind: 'child', values: { age: 'NaN' } },
      null,
    ];
    expect(readLife({ paths: [bad], at: 7, tests: [good] })).toEqual(NO_LIFE);
  });

  it('examples have decisions that count', () => {
    for (const e of EXAMPLES) {
      expect(readLife(e.life)).toEqual(e.life);
      const base = e.build('2026-01');
      for (const path of e.life!.paths)
        expect(layLife(base, path).steps.every((s) => !s.blocked)).toBe(true);
      expect(e.life!.tests.every(isTest)).toBe(true);
    }
  });
});
