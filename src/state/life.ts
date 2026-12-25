import { monthsBetween, type Plan } from '../engine';
import { money, percent } from '../ui/format';
import { PREFIX, clamp, facts } from './changes';
import { BAD_LUCK } from './kinds/bad-luck';
import { FAMILY } from './kinds/family';
import { HOME } from './kinds/home';
import { MONEY } from './kinds/money';
import { span, type Kind, type Param, type Values } from './kinds/tools';
import { WORK } from './kinds/work';
import { LIMITS, compact, isRecord, newId, num } from './validate';

export { incomeAt, loanPayment, type Group, type Param, type Values } from './kinds/tools';

/**
 * The big decisions of a life, and the bad luck worth testing (ADR-0010). They are kept
 * apart from the numbers of the plan and laid over them, so each can be moved, removed,
 * and compared. The engine only ever sees an ordinary plan.
 */

export type ChoiceKind = keyof typeof KINDS;
export type Choice = {
  id: string;
  kind: ChoiceKind;
  /** `age` is always there. Others are missing while they follow the plan. */
  values: Values;
};
/** Decisions of one possible life. */
export type Path = Choice[];
export type Life = {
  /** One path, or two to compare. */
  paths: Path[];
  /** The path the result shows. */
  at: number;
  /** Bad luck to test, the same for both paths. Never counted in the result. */
  tests: Choice[];
};
export const NO_LIFE: Life = { paths: [[]], at: 0, tests: [] };
export const currentPath = (life: Life): Path => life.paths[life.at] ?? [];
export const otherPath = (life: Life): Path | undefined => life.paths[1 - life.at];

export const KINDS = { ...FAMILY, ...HOME, ...WORK, ...MONEY, ...BAD_LUCK };

export const isTest = (c: Pick<Choice, 'kind'>) => KINDS[c.kind].test === true;

/** Keeps values inside their limits, which can move when something else changes. */
export function valuesOf(params: Param[], values: Values = {}): Values {
  return Object.fromEntries(
    params.map((p) => [p.name, clamp(values[p.name] ?? p.start, p.min, p.max)]),
  );
}

export type Laid = {
  choice: Choice;
  /** Complete, and as they are counted. */
  values: Values;
  /** Why it is not counted, or null. */
  blocked: string | null;
};

/** In the order of life. The end of work comes first, because the others depend on it. */
const inOrder = (path: Path) =>
  [...path].sort(
    (a, b) =>
      Number(b.kind === 'retire') - Number(a.kind === 'retire') ||
      (a.values['age'] ?? 0) - (b.values['age'] ?? 0),
  );

const STARTS_WORK: ChoiceKind[] = ['newjob', 'business'];

/** Lays decisions over a plan one after the other, each on what the earlier ones made of it. */
export function layLife(plan: Plan, path: Path): { plan: Plan; steps: Laid[] } {
  const steps: Laid[] = [];
  let next = plan;
  for (const choice of inOrder(path)) {
    const k: Kind = KINDS[choice.kind];
    const f = facts(next);
    // The end of work is laid first, so work that only starts later in the path is not there yet.
    const willWork = choice.kind === 'retire' && path.some((c) => STARTS_WORK.includes(c.kind));
    const blocked = willWork ? null : (k.blocked?.(next, f) ?? null);
    const values = valuesOf(k.params(next, f), choice.values);
    if (!blocked) next = k.apply(next, values, `${PREFIX}${choice.id}`, f);
    steps.push({ choice, values, blocked });
  }
  return { plan: next, steps };
}

export const applyLife = (plan: Plan, path: Path): Plan =>
  path.length === 0 ? plan : layLife(plan, path).plan;

/** Where the age to stop working comes from a decision, that is the age to start from. */
export function foldRetirement(plan: Plan, path: Path): { plan: Plan; path: Path } {
  const retire = path.filter((c) => c.kind === 'retire');
  return retire.length === 0
    ? { plan, path }
    : { plan: applyLife(plan, retire), path: path.filter((c) => c.kind !== 'retire') };
}

/** Decisions whose time has come by `today`: from then on they are ordinary entries. */
export function splitDue(plan: Plan, path: Path, today: string): { due: Path; rest: Path } {
  const now = monthsBetween(plan.birthDate, today);
  const isDue = (c: Choice) => (c.values['age'] ?? 0) * 12 <= now;
  return { due: path.filter(isDue), rest: path.filter((c) => !isDue(c)) };
}

/** Whether another one of this kind can be added at some point of this life. */
export function blockedNow(plan: Plan, which: ChoiceKind, path: Path): string | null {
  if (which === 'retire' && path.some((c) => c.kind === 'retire'))
    return 'It is already one of your decisions. Change the age there.';
  const k: Kind = KINDS[which];
  return k.blocked?.(plan, facts(plan)) ?? null;
}

export const describeKind = (which: ChoiceKind): Kind => KINDS[which];
export const paramsFor = (plan: Plan, which: ChoiceKind) =>
  describeKind(which).params(plan, facts(plan));

export function paramText(p: Param, n: number): string {
  switch (p.unit) {
    case 'money':
      return money(n);
    case 'change':
      return `${n > 0 ? '+' : n < 0 ? '−' : ''}${money(Math.abs(n))}`;
    case 'percent':
      return percent(n / 100);
    case 'years':
      return span(n);
    case 'older':
      return n === 0 ? 'the same as yours' : `${span(Math.abs(n))} ${n > 0 ? 'older' : 'younger'}`;
    case 'age':
      return String(n);
  }
}

const MAX_CHOICES = 20;
function readPath(raw: unknown, tests: boolean): Path {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  return raw.slice(0, MAX_CHOICES).flatMap((c): Choice[] => {
    if (!isRecord(c) || typeof c['kind'] !== 'string' || !isRecord(c['values'])) return [];
    if (!Object.hasOwn(KINDS, c['kind'])) return [];
    const which = c['kind'] as ChoiceKind;
    if (isTest({ kind: which }) !== tests) return [];
    const values = compact(
      Object.fromEntries(
        Object.entries(c['values'])
          .slice(0, 12)
          .map(([k, v]) => [k, num(v, -LIMITS.amount, LIMITS.amount)]),
      ),
    ) as Values;
    if (values['age'] === undefined) return [];
    const id = typeof c['id'] === 'string' && /^[\w-]{1,40}$/.test(c['id']) ? c['id'] : newId();
    if (seen.has(id)) return [];
    seen.add(id);
    return [{ id, kind: which, values }];
  });
}

/** The gate for decisions from storage, links and files. Never fails, at worst it is empty. */
export function readLife(raw: unknown): Life {
  if (!isRecord(raw)) return NO_LIFE;
  const paths = Array.isArray(raw['paths'])
    ? raw['paths'].slice(0, 2).map((p) => readPath(p, false))
    : [];
  return {
    paths: paths.length ? paths : [[]],
    at: raw['at'] === 1 && paths.length === 2 ? 1 : 0,
    tests: readPath(raw['tests'], true),
  };
}
