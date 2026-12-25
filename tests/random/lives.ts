import type { Income, Plan } from '../../src/engine';
import {
  KINDS,
  layLife,
  paramsFor,
  type Choice,
  type ChoiceKind,
  type Path,
} from '../../src/state/life';

/** Lives nobody thought of. The same seed always gives the same life, so a failure can be repeated. */

/** Mulberry32. */
export function dice(seed: number) {
  let a = seed * 0x9e3779b1;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const chance = (p: number) => next() < p;
  /** A multiple of `step` from `min` to `max`. */
  const pick = (min: number, max: number, step = 1) =>
    min + Math.floor(next() * (Math.floor((max - min) / step) + 1)) * step;
  const one = <T>(from: readonly T[]): T => from[Math.floor(next() * from.length)]!;
  return { next, chance, pick, one };
}
type Dice = ReturnType<typeof dice>;

const some = <T>(d: Dice, most: number, make: (i: number) => T): T[] =>
  Array.from({ length: d.pick(0, most) }, (_, i) => make(i));

export function randomPlan(seed: number): Plan {
  const d = dice(seed);
  const age = d.pick(18, 84);
  const birthMonth = String(d.pick(1, 12)).padStart(2, '0');
  const retirementAge = d.pick(55, 72);
  const pay: Income[] =
    age < retirementAge && d.chance(0.85)
      ? [
          {
            id: 'pay',
            label: 'Pay',
            kind: 'employment',
            frequency: 'monthly',
            amount: d.pick(600, 6000, 50),
          },
        ]
      : [];
  const spending = d.pick(500, 4500, 50);
  const home = d.chance(0.35);
  const mortgage = home && d.chance(0.6);
  const optionalAge = (p: number) => (d.chance(p) ? d.pick(age, 90) : undefined);
  const plan: Plan = {
    asOf: `2026-${String(d.pick(1, 12)).padStart(2, '0')}`,
    birthDate: `${2025 - age}-${birthMonth}-10`,
    retirementAge,
    planningAge: d.pick(88, 100),
    inflation: d.one([0, 0.02, 0.02, 0.03, 0.06]),
    cash: d.chance(0.15) ? 0 : d.pick(100, d.one([3000, 30_000, 300_000]), 100),
    cashRate: d.one([0, 0, 0.01, 0.03]),
    bufferTarget: d.pick(1, 12),
    incomes: [
      ...pay,
      ...(d.chance(0.8)
        ? [
            {
              id: 'pension',
              label: 'State pension',
              kind: 'pension' as const,
              frequency: 'monthly' as const,
              amount: d.pick(300, 2500, 50),
              fromAge: d.pick(60, 70),
              ...(d.chance(0.1) ? { fixed: true } : {}),
            },
          ]
        : []),
      ...some(d, 2, (i): Income => {
        const fromAge = optionalAge(0.5);
        const frequency = d.one(['monthly', 'yearly', 'once'] as const);
        return {
          id: `in${i}`,
          label: `Income ${i}`,
          kind: d.one(['employment', 'other'] as const),
          frequency,
          amount: d.pick(50, 3000, 50),
          ...(frequency === 'once'
            ? { fromAge: fromAge ?? age + 1 }
            : fromAge === undefined
              ? {}
              : { fromAge }),
          ...(frequency !== 'once' && d.chance(0.5) ? { toAge: d.pick(age + 1, 95) } : {}),
          ...(d.chance(0.2) ? { fixed: true } : {}),
        };
      }),
    ],
    expenses: [
      { id: 'living', label: 'Everyday spending', frequency: 'monthly', amount: spending },
      ...some(d, 3, (i) => {
        const frequency = d.one(['monthly', 'yearly', 'once'] as const);
        const fromAge = optionalAge(0.5);
        return {
          id: `out${i}`,
          label: d.one(['Rent', 'Childcare', 'Car', 'Holiday']),
          frequency,
          amount: frequency === 'monthly' ? d.pick(20, 900, 10) : d.pick(100, 15_000, 100),
          ...(frequency === 'once'
            ? { fromAge: fromAge ?? age + 2 }
            : fromAge === undefined
              ? {}
              : { fromAge }),
          ...(frequency !== 'once' && d.chance(0.5) ? { toAge: d.pick(age + 1, 95) } : {}),
          ...(d.chance(0.2) ? { fixed: true } : {}),
        };
      }),
    ],
    investments: some(d, 2, (i) => ({
      id: `fund${i}`,
      label: `Fund ${i}`,
      balance: d.pick(0, d.one([5000, 80_000]), 100),
      contribution: d.chance(0.5) ? d.pick(20, 600, 10) : 0,
      rate: d.one([0, 0.02, 0.04, 0.06]),
      ...(d.chance(0.3) ? { availableFromAge: d.pick(55, 68) } : {}),
      ...(d.chance(0.2) ? { contributeToAge: d.pick(age + 1, 70) } : {}),
    })),
    debts: [
      ...(mortgage
        ? [
            {
              id: 'mortgage',
              label: 'Mortgage',
              balance: d.pick(20_000, 250_000, 1000),
              rate: d.one([0.01, 0.035, 0.05]),
              payment: d.pick(300, 1500, 10),
            },
          ]
        : []),
      ...some(d, 2, (i) => ({
        id: `debt${i}`,
        label: `Loan ${i}`,
        balance: d.pick(500, 20_000, 100),
        rate: d.one([0, 0.03, 0.09, 0.19]),
        payment: d.pick(50, 700, 10),
        ...(d.chance(0.25) ? { startAge: d.pick(age, 80) } : {}),
      })),
    ],
  };
  if (home)
    plan.home = {
      value: d.pick(60_000, 500_000, 5000),
      ...(d.chance(0.3) ? { growth: d.one([0, 0.01, 0.03]) } : {}),
      ...(d.chance(0.2) ? { sellAge: d.pick(age + 1, 90) } : {}),
      ...(mortgage ? { debtId: 'mortgage' } : {}),
    };
  return plan;
}

const NAMES = Object.keys(KINDS) as ChoiceKind[];

/** A decision with values someone could set with the sliders. */
export function randomChoice(d: Dice, plan: Plan, id: string, test = false): Choice {
  const kind = d.one(NAMES.filter((k) => 'test' in KINDS[k] === test));
  const values = Object.fromEntries(
    paramsFor(plan, kind)
      .filter((p) => p.name === 'age' || d.chance(0.5))
      .map((p) => [p.name, d.pick(p.min, p.max, p.step)]),
  );
  return { id, kind, values };
}

export function randomPath(seed: number, plan: Plan, most = 3): Path {
  const d = dice(seed + 77_777);
  const path: Path = [];
  for (let i = d.pick(0, most); i > 0; i--)
    path.push(randomChoice(d, layLife(plan, path).plan, `c${i}`));
  return path;
}
