import { ChevronRight, Trash2 } from 'lucide-react';
import { useDeferredValue, useMemo, useState } from 'react';
import { changeLife } from '../components/actions';
import { ImpactLine } from '../components/LifeCard';
import { LIFE_ICONS } from '../components/life-icons';
import { LifeLines } from '../components/LifeLines';
import { evaluate, outlook, type Evaluation, type Plan } from '../engine';
import { answerOf, impact, missingIn, tightest } from '../state/answer';
import { earliestAge, fitOf, shortageText, wayOut, type Fit } from '../state/fit';
import { lastsUntil } from '../state/lasts';
import {
  KINDS,
  applyLife,
  blockedNow,
  currentPath,
  describeKind,
  incomeAt,
  layLife,
  paramText,
  paramsFor,
  valuesOf,
  type Choice,
  type ChoiceKind,
  type Group,
  type Life,
  type Param,
  type Path,
  type Values,
} from '../state/life';
import { testLife } from '../state/lived';
import { useShown } from '../state/shown';
import { newId } from '../state/validate';
import { money, roughMoney, years } from '../ui/format';
import { Button, Card, Details, IconBadge, Notice } from '../ui/kit';
import { goBack, navigate } from '../ui/route';
import { Slider } from '../ui/slider';

const GROUPS: Group[] = ['Family', 'Home', 'Work', 'Money', 'If things go wrong'];
const ALL = Object.keys(KINDS) as ChoiceKind[];

/** Everything that can turn a life, for a person to pick from. */
export function LifeCatalogue({ age }: { age?: string }) {
  const { active, life } = useShown();
  if (!active) return null;
  const plan = applyLife(active, currentPath(life));
  return (
    <>
      <p>
        {age ? `What happens at ${age}?` : 'What lies ahead?'} You will see at once what it does to
        your whole life. Nothing is counted until you add it.
      </p>
      {GROUPS.map((group) => (
        <section key={group}>
          <h2 className="mb-2 px-1 text-lg font-bold tracking-tight">{group}</h2>
          {group === 'If things go wrong' && (
            <p className="-mt-1 mb-2 px-1 text-sm text-muted-foreground">
              Nobody decides these. They are tests and never change your result.
            </p>
          )}
          <Card className="divide-y divide-border overflow-hidden !p-0">
            {ALL.filter((k) => KINDS[k].group === group).map((k) => {
              const why = blockedNow(plan, k, currentPath(life));
              return (
                <button
                  key={k}
                  type="button"
                  disabled={why !== null}
                  onClick={() =>
                    navigate(`/life/new/${k}${age ? `/${age}` : ''}`, { replace: true })
                  }
                  className="flex min-h-[56px] w-full items-center gap-3 px-4 py-2 text-left hover:bg-muted disabled:hover:bg-transparent"
                >
                  <IconBadge icon={LIFE_ICONS[k]} />
                  <span className="min-w-0 flex-1">
                    <span className={`block font-medium ${why ? 'text-muted-foreground' : ''}`}>
                      {KINDS[k].title}
                    </span>
                    {why && <span className="block text-sm text-muted-foreground">{why}</span>}
                  </span>
                  {!why && (
                    <ChevronRight aria-hidden className="h-5 w-5 shrink-0 text-muted-foreground" />
                  )}
                </button>
              );
            })}
          </Card>
        </section>
      ))}
    </>
  );
}

const put = (list: Choice[], c: Choice) =>
  list.some((x) => x.id === c.id) ? list.map((x) => (x.id === c.id ? c : x)) : [...list, c];
const withPath = (life: Life, change: (p: Path) => Path): Life => ({
  ...life,
  paths: life.paths.map((p, i) => (i === life.at ? change(p) : p)),
});

/** One decision: move its sliders and watch the whole life change. */
export function ChoiceEditor({
  id,
  kind,
  age,
}: {
  /** Of an existing one. */
  id?: string;
  /** Of a new one. */
  kind?: string;
  age?: string;
}) {
  const { active, life } = useShown();
  const saved = [...currentPath(life), ...life.tests].find((c) => c.id === id);
  const which =
    saved?.kind ?? (kind && Object.hasOwn(KINDS, kind) ? (kind as ChoiceKind) : undefined);
  if (!active || !which) return <p>This decision is not in your plan any more.</p>;
  return <Editor plan={active} life={life} kind={which} saved={saved} age={Number(age)} />;
}

function Editor({
  plan: base,
  life,
  kind,
  saved,
  age,
}: {
  plan: Plan;
  life: Life;
  kind: ChoiceKind;
  saved?: Choice;
  age: number;
}) {
  const [id] = useState(() => saved?.id ?? newId());
  /** Only what this person set: the rest follows the plan. */
  const [set, setSet] = useState<Values>(() => {
    if (saved) return saved.values;
    if (Number.isFinite(age) && age > 0) return { age };
    // A home starts at the first age at which it can be paid for, if there is one.
    const first =
      kind === 'home' ? earliestAge(base, currentPath(life), { id, kind, values: {} }) : null;
    return first === null ? {} : { age: first };
  });
  const { title, note, test } = describeKind(kind);
  const others = useMemo(() => currentPath(life).filter((c) => c.id !== id), [life, id]);
  const before = useMemo(() => {
    const plan = applyLife(base, others);
    return { plan, evaluation: evaluate(plan) };
  }, [base, others]);

  const params = useMemo(() => {
    // The limits of a decision come from the life it is made in, up to its own age.
    const earlier = others.filter(
      (c) => c.kind === 'retire' || (c.values['age'] ?? 0) <= (set['age'] ?? Infinity),
    );
    return paramsFor(applyLife(base, earlier), kind);
  }, [base, others, kind, set]);
  const values = valuesOf(params, set);
  const choice = { id, kind, values };
  const live = useDeferredValue(JSON.stringify(values));
  const after = useMemo(() => {
    const laid = layLife(base, [...others, { id, kind, values: JSON.parse(live) as Values }]);
    return {
      plan: laid.plan,
      evaluation: evaluate(laid.plan),
      blocked: laid.steps.find((s) => s.choice.id === id)!.blocked,
    };
  }, [base, others, id, kind, live]);
  const effect = impact(before.evaluation, after.evaluation, after.plan, test);
  const fit = useMemo(
    () =>
      fitOf(base, [...others, { id, kind, values: JSON.parse(live) as Values }], {
        id,
        kind,
        values: JSON.parse(live) as Values,
      }),
    [base, others, id, kind, live],
  );
  const { expected } = after.evaluation;
  const answer = answerOf(expected, base.planningAge);
  const known = outlook(after.plan, after.evaluation) !== 'unknown';

  const save = () => {
    // What still follows the plan is left out, so it keeps following.
    const kept = Object.fromEntries(
      params
        .filter((p) => !p.follows || set[p.name] !== undefined)
        .map((p) => [p.name, values[p.name]!]),
    );
    const next = { ...choice, values: kept };
    changeLife(
      saved ? null : test ? 'Test added. It does not change your result.' : 'Added to your life.',
      test ? { ...life, tests: put(life.tests, next) } : withPath(life, (p) => put(p, next)),
    );
    goBack('/');
  };
  const remove = () => {
    const drop = (list: Choice[]) => list.filter((c) => c.id !== id);
    changeLife('Removed.', test ? { ...life, tests: drop(life.tests) } : withPath(life, drop));
    goBack('/');
  };
  const slider = (p: Param) => (
    <Slider
      key={p.name}
      label={p.label}
      text={paramText(p, values[p.name]!)}
      value={values[p.name]!}
      min={p.min}
      max={p.max}
      step={p.step}
      onChange={(n) => setSet((s) => ({ ...s, [p.name]: n }))}
    />
  );
  const more = params.filter((p) => p.more);

  return (
    <>
      <div className="sticky top-0 z-10 -mx-4 -mt-4 bg-background px-4 pb-1 pt-3">
        <Card className="!p-3">
          {after.blocked ? (
            <p className="font-medium text-care">Not counted. {after.blocked}</p>
          ) : (
            <>
              <div role="status" data-testid="life-impact">
                {known ? (
                  <>
                    <p className="font-bold">
                      {answer.passing
                        ? 'Money falls short '
                        : `Money lasts ${answer.text.startsWith('age') ? 'until ' : ''}`}
                      {answer.text}
                    </p>
                    <ImpactLine impact={effect} />
                  </>
                ) : (
                  <p>Add your spending first, then you can see what this does.</p>
                )}
              </div>
              <LifeLines
                plan={after.plan}
                main={after.evaluation}
                other={before.evaluation}
                names={['With it', 'Without it']}
              />
            </>
          )}
        </Card>
      </div>
      <h2 className="sr-only">{title}</h2>
      {known && !after.blocked && fit && (
        <FitCard kind={kind} fit={fit} onTry={(v) => setSet((s) => ({ ...s, ...v }))} />
      )}
      {kind === 'home' && !after.blocked && <LoanFacts plan={after.plan} id={id} />}
      <p className="text-sm text-muted-foreground">{note}</p>
      <Card className="space-y-3">
        {params.filter((p) => !p.more).map(slider)}
        {more.length > 0 && (
          <Details
            title="More options"
            open={more.some(
              (p) => saved?.values[p.name] !== undefined && saved.values[p.name] !== p.start,
            )}
          >
            <div className="space-y-3">{more.map(slider)}</div>
          </Details>
        )}
      </Card>
      <p className="text-sm text-muted-foreground">
        The amounts are starting points at today&apos;s prices, not advice. Put in your own.
      </p>
      <div className="flex gap-2">
        <Button className="flex-1" disabled={after.blocked !== null} onClick={save}>
          {saved ? 'Save' : test ? 'Add this test' : 'Add to my life'}
        </Button>
        {saved && (
          <Button variant="danger" onClick={remove}>
            <Trash2 aria-hidden className="h-5 w-5" />
            Remove
          </Button>
        )}
      </div>
    </>
  );
}

/** Says what is missing on the day, and offers what would work instead. */
function FitCard({
  kind,
  fit,
  onTry,
}: {
  kind: ChoiceKind;
  fit: Fit;
  onTry: (change: Values) => void;
}) {
  return (
    <Notice tone="warning">
      <p data-testid="fit">
        <strong>{shortageText(fit)}</strong> {wayOut(kind, fit)}
      </p>
      {(fit.age !== null || fit.size) && (
        <div className="flex flex-wrap gap-2">
          {fit.age !== null && (
            <Button variant="secondary" onClick={() => onTry({ age: fit.age! })}>
              Try at {fit.age}
            </Button>
          )}
          {fit.size && (
            <Button variant="secondary" onClick={() => onTry(fit.size!.change)}>
              Try {money(fit.size.value)}
            </Button>
          )}
        </div>
      )}
    </Notice>
  );
}

/** What a bank will look at. Whether it agrees is for the bank to say. */
function LoanFacts({ plan, id }: { plan: Plan; id: string }) {
  const loan = plan.debts.find((d) => d.id.includes(id));
  const age = plan.home?.buyAge;
  if (!loan || age === undefined) return null;
  const pay = incomeAt(plan, age);
  return (
    <p className="text-sm" data-testid="loan">
      You borrow <strong>{money(loan.balance)}</strong>, {percentOf(loan.balance, plan.home!.value)}{' '}
      of the price, and repay <strong>{money(loan.payment)} a month</strong>
      {pay > 0 && `, ${percentOf(loan.payment, pay)} of the income then`}. Ask a bank early whether
      it lends that much.
    </p>
  );
}
const percentOf = (part: number, whole: number) => `${Math.round((part / whole) * 100)}%`;

const NAMES = ['Path A', 'Path B'];

type Side = { path: Path; plan: Plan; evaluation: Evaluation };

function hardest({ evaluation, plan }: Side): string {
  const { points, results } = evaluation.expected;
  const passing = results.shortfalls.filter((s) => !s.lasting);
  const gap = passing[0] ?? results.shortfalls[0];
  if (gap) return `Age ${years(gap.startAgeMonths)}: ${missingIn(points, gap)} missing`;
  const low = tightest(points);
  if (!low) return `No tight moment before ${plan.planningAge}`;
  const p = points[low.index]!;
  return `Age ${years(low.ageMonths)}: ${roughMoney(p.spendable / p.index)} left`;
}

const lasting = (e: Evaluation['expected'], goal: number) => {
  const a = answerOf(e, goal);
  return a.passing ? `Falls short ${a.text}` : a.text.charAt(0).toUpperCase() + a.text.slice(1);
};
const at = ({ evaluation }: Side, month: number, of: 'spendable' | 'netWorth') => {
  const { points } = evaluation.expected;
  const p = points[Math.min(points.length - 1, Math.max(0, month - points[0]!.ageMonths))]!;
  return roughMoney(Math.max(0, p[of]) / p.index);
};

/** The other path has to differ to say anything, so it starts from one question. */
function StartCompare({ life }: { life: Life }) {
  const path = currentPath(life);
  const begin = (other: Path) =>
    changeLife(null, {
      ...life,
      paths: [path, other.map((c) => ({ ...c, id: newId() }))],
      at: 0,
    });
  return (
    <>
      <p>
        Path A is your life as it is now. Path B is another one, with the same money today. What
        should be different in path B?
      </p>
      <Card className="divide-y divide-border overflow-hidden !p-0">
        {path.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => begin(path.filter((x) => x !== c))}
            className="flex min-h-[56px] w-full items-center gap-3 px-4 py-2 text-left hover:bg-muted"
          >
            <IconBadge icon={LIFE_ICONS[c.kind]} />
            <span className="min-w-0 flex-1 font-medium">
              Without “{describeKind(c.kind).title}”
            </span>
            <ChevronRight aria-hidden className="h-5 w-5 shrink-0 text-muted-foreground" />
          </button>
        ))}
      </Card>
      <Button variant="secondary" className="w-full" onClick={() => begin(path)}>
        Start from a copy and change it
      </Button>
    </>
  );
}

/** Two lives side by side, in the same words. The person decides which one is better. */
export function Compare() {
  const { active, life } = useShown();
  const sides = useMemo(
    () =>
      active
        ? life.paths.map((path): Side => {
            const plan = applyLife(active, path);
            return { path, plan, evaluation: evaluate(plan) };
          })
        : [],
    [active, life.paths],
  );
  const [a, b] = sides;
  if (!active) return null;
  if (!a || !b) return <StartCompare life={life} />;
  const goal = active.planningAge;
  const both = [a, b] as const;
  const describe = (c: Choice) => `${describeKind(c.kind).title}, ${c.values['age']}`;
  const same = (x: Choice, y: Choice) =>
    x.kind === y.kind && JSON.stringify(x.values) === JSON.stringify(y.values);
  const only = (s: Side, o: Side) =>
    s.path.filter((c) => !o.path.some((d) => same(c, d))).map(describe);
  const [onlyA, onlyB] = [only(a, b), only(b, a)];
  const equal = onlyA.length + onlyB.length === 0;
  const now = a.evaluation.expected.results.ageMonths;
  const stop = Math.min(a.plan.retirementAge, b.plan.retirementAge) * 12;
  const later = stop - now >= 24 ? stop : now + 120;

  const rows: { name: string; cells: string[] }[] = [
    { name: 'Money lasts', cells: both.map((s) => lasting(s.evaluation.expected, goal)) },
    {
      name: 'If returns and prices are worse',
      cells: both.map((s) => {
        const { shortfalls, ageMonths } = s.evaluation.cautious.results;
        const { text } = lastsUntil(shortfalls[0]?.startAgeMonths, ageMonths, goal);
        return text.charAt(0).toUpperCase() + text.slice(1);
      }),
    },
    { name: 'Hardest moment', cells: both.map(hardest) },
    {
      name: `Money to spend at ${years(later)}`,
      cells: both.map((s) => at(s, later, 'spendable')),
    },
    { name: `Everything owned at ${goal}`, cells: both.map((s) => at(s, goal * 12, 'netWorth')) },
    ...life.tests.map((t) => ({
      name: `Test: ${describe(t)}`,
      cells: both.map((s) => {
        const { step, evaluation } = testLife({ ...s, base: active }, t);
        return step.blocked ? 'Not possible' : lasting(evaluation.expected, goal);
      }),
    })),
  ];
  const keep = (i: number) => {
    changeLife(`${NAMES[i]} is now your life. The other path was removed.`, {
      ...life,
      paths: [life.paths[i]!],
      at: 0,
    });
    goBack('/');
  };
  const change = (i: number) => {
    changeLife(null, { ...life, at: i });
    navigate('/', { replace: true });
  };

  return (
    <>
      {equal && (
        <Notice>
          <p>
            <strong>Both paths are the same now.</strong> Change one of them: remove a decision,
            move it to another age, or add a different one. Then come back here.
          </p>
          <Button onClick={() => change(1)}>Change path B</Button>
        </Notice>
      )}
      <Card>
        <LifeLines
          plan={a.plan}
          main={a.evaluation}
          other={b.evaluation}
          names={['Path A, short in red', 'Path B']}
        />
      </Card>
      <Card className="!px-3 !py-2">
        <table className="w-full table-fixed text-sm" data-testid="compare">
          <caption className="sr-only">Path A and path B side by side, at today’s prices</caption>
          <thead>
            <tr className="align-top text-left">
              {NAMES.map((n, i) => (
                <th key={n} scope="col" className="px-1 py-2 text-base font-bold">
                  {n}
                  <span className="block text-sm font-normal text-muted-foreground">
                    {[onlyA, onlyB][i]!.join('; ') ||
                      (equal ? 'The same decisions' : 'Without that')}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          {rows.map((r) => (
            <tbody key={r.name} className="border-t border-border align-top">
              <tr>
                <th
                  scope="rowgroup"
                  colSpan={2}
                  className="px-1 pt-2 text-left font-medium text-muted-foreground"
                >
                  {r.name}
                </th>
              </tr>
              <tr>
                {r.cells.map((c, i) => (
                  <td
                    key={i}
                    className="break-words px-1 pb-2 text-base font-semibold tabular-nums"
                  >
                    {c}
                  </td>
                ))}
              </tr>
            </tbody>
          ))}
        </table>
      </Card>
      {life.tests.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Add a test such as “Lose my job” to see which path takes it better.
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        At today&apos;s prices. “Everything owned” includes the home, minus debts. The numbers do
        not say which life is better, and this is not financial advice.
      </p>
      {!equal && (
        <div className="grid grid-cols-2 gap-2">
          {NAMES.map((n, i) => (
            <Button key={n} variant="secondary" onClick={() => change(i)}>
              Change {n.toLowerCase().replace(/[ab]$/, (l) => l.toUpperCase())}
            </Button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        {NAMES.map((n, i) => (
          <Button
            key={n}
            variant={equal && i === 0 ? 'secondary' : 'primary'}
            onClick={() => keep(i)}
          >
            {equal && i === 0 ? 'Stop comparing' : `Keep only ${n.slice(-1)}`}
          </Button>
        )).slice(0, equal ? 1 : 2)}
      </div>
    </>
  );
}
