import { evaluate, type Case, type Evaluation, type Plan } from '../engine';
import { roughMoney, years } from '../ui/format';
import { answerOf, missingIn, tightest } from './answer';
import { describeKind, layLife, type Choice, type Laid, type Path } from './life';
import { testLife } from './lived';

/** Two lives side by side, in the same words (ADR-0010). */
export type Side = { path: Path; steps: Laid[]; plan: Plan; evaluation: Evaluation };
export type Row = { name: string; cells: [string, string] };

export function sideOf(base: Plan, path: Path): Side {
  const { plan, steps } = layLife(base, path);
  return { path, steps, plan, evaluation: evaluate(plan) };
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The month it is hardest, and what is missing or left in it. */
function hardest({ evaluation, plan }: Side): string {
  const { points, results } = evaluation.expected;
  // How it ends has its own row, so a shortage on the way comes first, the deepest of them.
  const passing = results.shortfalls.filter((s) => !s.lasting);
  const worst = passing.length
    ? passing.reduce((x, y) => (y.depth.today > x.depth.today ? y : x))
    : results.shortfalls[0];
  if (worst) return `Age ${years(worst.startAgeMonths)}: ${missingIn(points, worst)} missing`;
  const low = tightest(points);
  if (!low) return `No tight moment before ${plan.planningAge}`;
  const p = points[low.index]!;
  return `Age ${years(low.ageMonths)}: ${roughMoney(p.spendable / p.index)} left`;
}

/** A shortage that passes is not the end of money, in the expected and in the harder case. */
const lasting = (c: Case, goal: number) => {
  const a = answerOf(c, goal);
  return a.passing ? `Falls short ${a.text}` : capital(a.text);
};

function moneyAt({ evaluation }: Side, month: number, of: 'spendable' | 'netWorth') {
  const { points } = evaluation.expected;
  const p = points[Math.min(points.length - 1, Math.max(0, month - points[0]!.ageMonths))]!;
  const left = p[of] / p.index;
  return left < 1 ? 'Nothing' : roughMoney(left);
}

const describe = (c: Choice, age = c.values['age']) => `${describeKind(c.kind).title}, ${age}`;
const same = (x: Choice, y: Choice) =>
  x.kind === y.kind && JSON.stringify(x.values) === JSON.stringify(y.values);
/** At the ages that are counted, which can differ from an age saved before the plan changed. */
const only = (s: Side, o: Side) =>
  s.steps
    .filter(({ choice }) => !o.path.some((d) => same(choice, d)))
    .map(({ choice, values }) => describe(choice, values['age']));

export function comparePaths(base: Plan, a: Side, b: Side, tests: Choice[]) {
  const goal = base.planningAge;
  const now = a.evaluation.expected.results.ageMonths;
  const stop = Math.min(a.plan.retirementAge, b.plan.retirementAge) * 12;
  const later = stop - now >= 24 ? stop : Math.min(now + 120, goal * 12);
  const row = (name: string, cell: (s: Side) => string): Row => ({
    name,
    cells: [cell(a), cell(b)],
  });
  const rows = [
    row('Money lasts', (s) => lasting(s.evaluation.expected, goal)),
    row('If returns and prices are worse', (s) => lasting(s.evaluation.cautious, goal)),
    row('Hardest moment', hardest),
    row(`Money to spend at ${years(later)}`, (s) => moneyAt(s, later, 'spendable')),
    row(`Everything owned at ${goal}`, (s) => moneyAt(s, goal * 12, 'netWorth')),
    ...tests.map((t) =>
      row(`Test: ${describe(t)}`, (s) => {
        const { step, evaluation } = testLife({ ...s, base }, t);
        return step.blocked ? 'Not possible' : lasting(evaluation.expected, goal);
      }),
    ),
  ];
  return { onlyA: only(a, b), onlyB: only(b, a), rows };
}
