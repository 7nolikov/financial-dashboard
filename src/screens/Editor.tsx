import { useMemo } from 'react';
import { monthsBetween, type Plan } from '../engine';
import { withUndo } from '../components/actions';
import {
  ENTITY,
  IN_SPENDING,
  NEW_PENSION,
  SETTINGS,
  checkBasics,
  checkHome,
  checkItem,
  homeFields,
  newItemDraft,
  toDraft,
  toHome,
  toItem,
  type SettingsName,
} from '../components/entities';
import { amountKey, dueEvents, estimateOwed, type DueEvent } from '../state/balances';
import { describeDecision, withdraw } from '../state/decisions';
import { currentMonth } from '../state/clock';
import { saveBalances, useStore, type ListName, type Lists } from '../state/store';
import { absorbDue, changeSpending, facts } from '../state/trial';
import type { Draft, Field } from '../ui/draft';
import { Form } from '../ui/form';
import { money, monthName } from '../ui/format';
import { Button } from '../ui/kit';
import { goBack } from '../ui/route';
import { hasPension } from '../state/next-steps';

const close = () => goBack('/plan');
const ageNow = (plan: Plan) => Math.floor(monthsBetween(plan.birthDate, plan.asOf) / 12);

export function ItemEditor({ plan, list, id }: { plan: Plan; list: ListName; id: string }) {
  const save = useStore((s) => s.save);
  const update = useStore((s) => s.update);
  const rough = useStore((s) => s.rough);
  const remove = useStore((s) => s.remove);
  const newDebt = list === 'debts' && id === 'new';
  const fields = newDebt ? [...ENTITY.debts.fields, IN_SPENDING] : ENTITY[list].fields;
  const { everyday } = facts(plan);
  const item = plan[list].find((i) => i.id === id);

  if (!item && id !== 'new' && id !== 'new-pension') {
    return <p>This entry no longer exists.</p>;
  }
  return (
    <Form
      id={`${list}/${id}`}
      fields={fields}
      initial={
        item
          ? toDraft(fields, item)
          : id === 'new-pension'
            ? NEW_PENSION
            : { ...newItemDraft(list), ...(newDebt ? { inSpending: rough } : {}) }
      }
      check={(v) => checkItem(list, v, ageNow(plan), everyday, plan.retirementAge)}
      onSave={({ inSpending, ...v }) => {
        if (inSpending === true) {
          const { expenses } = changeSpending(plan, -(v['payment'] as number));
          update({ expenses: expenses.filter((e) => e.amount > 0) });
        }
        save(list, toItem(v, item?.id) as Lists[typeof list]);
        close();
      }}
    >
      {item && (
        <Button
          variant="danger"
          className="w-full"
          onClick={() => {
            withUndo(`“${item.label}” deleted.`, () => remove(list, item.id));
            close();
          }}
        >
          Delete
        </Button>
      )}
    </Form>
  );
}

export function HomeEditor({ plan }: { plan: Plan }) {
  const setHome = useStore((s) => s.setHome);
  const fields = homeFields(plan.debts);
  return (
    <Form
      id="home"
      fields={fields}
      initial={plan.home ? toDraft(fields, plan.home) : {}}
      check={(v) => checkHome(v, ageNow(plan))}
      onSave={(v) => {
        setHome(toHome(v));
        close();
      }}
    >
      <p className="text-sm text-muted-foreground">
        A home counts towards your net worth, but not as money you can spend. Enter buying and
        selling costs as one-time spending.
      </p>
      {plan.home && (
        <Button
          variant="danger"
          className="w-full"
          onClick={() => {
            withUndo('Home deleted.', () => setHome(undefined));
            close();
          }}
        >
          Delete
        </Button>
      )}
    </Form>
  );
}

export function SettingsEditor({ plan, name }: { plan: Plan; name: SettingsName }) {
  const update = useStore((s) => s.update);
  const fields = SETTINGS[name];
  return (
    <Form
      id={name}
      fields={fields}
      initial={toDraft(fields, plan)}
      check={name === 'basics' ? (v) => checkBasics(v, plan) : undefined}
      onSave={(v) => {
        update(v as Partial<Plan>);
        close();
      }}
    />
  );
}

/**
 * All numbers at once, so the plan's starting month is true for every one. In a later
 * month that includes pay, pensions and spending: old amounts would quietly be read as
 * amounts at new prices.
 */
export function BalancesEditor({
  plan: saved,
  onDone = close,
}: {
  plan: Plan;
  onDone?: () => void;
}) {
  const today = currentMonth();
  const life = useStore((s) => s.life);
  // Big decisions whose age has come are real life now, so the form asks about them too.
  const { plan, life: ahead } = useMemo(() => absorbDue(saved, life, today), [saved, life, today]);
  const due = dueEvents(plan, today);
  const keyOf = (kind: DueEvent['kind']) => due.find((e) => e.kind === kind)?.key;
  const [bought, sold] = [keyOf('buy'), keyOf('sell')];
  const home = plan.home && (plan.home.buyAge === undefined || bought) ? plan.home : undefined;

  const ages = {
    then: monthsBetween(plan.birthDate, plan.asOf),
    now: monthsBetween(plan.birthDate, today),
  };
  const decisions = useStore((s) => s.decisions);
  const later = plan.asOf !== today;
  const open = later
    ? decisions.flatMap((d, i) => (d.done ? [] : [{ d, key: `decision-${i}` }]))
    : [];
  // Asked are the amounts of real life, so an intended cut is not in them yet.
  const cuts = open.filter(({ d }) => d.kind === 'spend');
  const actual = cuts.reduce((p, { d }) => withdraw(p, d), plan);
  const jobOf = (id: string) =>
    open.find(({ d }) => (d.kind === 'job' || d.kind === 'earn') && d.ref === id);

  const amounts =
    plan.asOf === today
      ? []
      : (['income', 'expense'] as const).flatMap((kind) =>
          (kind === 'income' ? plan.incomes : actual.expenses)
            .filter((f) => f.frequency !== 'once' && (f.toAge ?? Infinity) * 12 > ages.now)
            .map((f) => ({ key: amountKey(kind, f.id), kind, flow: f })),
        );
  const firstOf = (kind: string) => amounts.find((a) => a.kind === kind)?.key;

  const fields: Field[] = [
    ...open.map(({ d, key }, i): Field => ({
      name: key,
      label: describeDecision(d),
      type: 'select',
      options: [
        { value: 'planned', label: 'Not yet' },
        { value: 'done', label: 'Yes, done' },
        { value: 'dropped', label: 'I changed my mind' },
      ],
      heading: i === 0 ? 'Did it work out?' : undefined,
    })),
    ...due.map((e): Field => ({
      name: e.key,
      label: `Already happened: ${e.label} (${money(e.amount)})`,
      type: 'check',
      hint: 'Leave it off if it is still to come.',
    })),
    {
      name: 'cash',
      label: 'Cash and current accounts',
      type: 'money',
      heading: later ? 'What you have now' : undefined,
    },
    ...plan.investments.map((i): Field => ({ name: i.id, label: i.label, type: 'money' })),
    ...plan.debts.flatMap((d): Field[] => {
      const key = due.find((e) => e.kind === 'debt' && e.id === d.id)?.key;
      if (d.startAge !== undefined && !key) return [];
      const field: Field = { name: d.id, label: `Still owed: ${d.label}`, type: 'money' };
      return [key ? { ...field, when: (draft) => draft[key] === true } : field];
    }),
    ...(home
      ? [
          {
            name: 'home',
            label: 'Value of your home',
            type: 'money',
            when: (draft) => (!bought || draft[bought] === true) && !(sold && draft[sold] === true),
          } as Field,
        ]
      : []),
    ...amounts.map(({ key, kind, flow }): Field => ({
      name: key,
      label: `${flow.label}, ${flow.frequency === 'yearly' ? 'a year' : 'a month'}`,
      type: 'money',
      ...(kind === 'income' && jobOf(flow.id)
        ? { when: (draft: Draft) => draft[jobOf(flow.id)!.key] === 'done' }
        : {}),
      heading:
        key !== firstOf(kind)
          ? undefined
          : kind === 'income'
            ? 'What comes in now'
            : 'What you spend now',
      hint:
        kind === 'income' && jobOf(flow.id)
          ? `You planned ${money(flow.amount)}.`
          : kind === 'expense' && cuts.length > 0
            ? `Was ${money(flow.amount)} in ${monthName(plan.asOf)}, before you decided to spend less.`
            : `Was ${money(flow.amount)} in ${monthName(plan.asOf)}.`,
    })),
  ];
  const initial: Draft = {
    ...Object.fromEntries(open.map(({ key }) => [key, 'planned'])),
    ...Object.fromEntries(due.map((e) => [e.key, e.overdue])),
    cash: String(Math.round(plan.cash)),
    ...Object.fromEntries(plan.investments.map((i) => [i.id, String(Math.round(i.balance))])),
    ...Object.fromEntries(
      plan.debts.map((d) => [
        d.id,
        String(d.startAge === undefined ? Math.round(d.balance) : estimateOwed(plan, d.id, today)),
      ]),
    ),
    ...(home ? { home: String(Math.round(home.value)) } : {}),
    ...Object.fromEntries(amounts.map(({ key, flow }) => [key, String(flow.amount)])),
  };

  return (
    <Form
      id={`balances-${plan.asOf}`}
      fields={fields}
      initial={initial}
      onSave={(v) => {
        const { cash, home: homeValue, ...rest } = v;
        const fate = (key: string) => v[key];
        const dropped = open.filter(({ key }) => fate(key) === 'dropped').map(({ d }) => d);
        // Untouched spending keeps following the decision; anything typed is what is true now.
        const typed = amounts.some(
          ({ key, kind, flow }) => kind === 'expense' && v[key] !== flow.amount,
        );
        const stillToCut = typed
          ? cuts
              .filter(({ key }) => fate(key) === 'planned')
              .reduce((total, { d }) => total + d.amount, 0)
          : 0;
        saveBalances(
          {
            cash: cash as number,
            byId: Object.fromEntries(
              Object.entries(rest).filter((e): e is [string, number] => typeof e[1] === 'number'),
            ),
            amounts: Object.fromEntries(
              amounts.flatMap(({ key, kind, flow }) =>
                typeof v[key] === 'number' && (kind === 'expense' ? typed : v[key] !== flow.amount)
                  ? [[key, v[key]]]
                  : [],
              ),
            ),
            ...(typeof homeValue === 'number' ? { home: homeValue } : {}),
            done: new Set(due.filter((e) => v[e.key] === true).map((e) => e.key)),
          },
          decisions
            .map((d, i) => ({
              ...d,
              done:
                d.done ||
                fate(`decision-${i}`) === 'done' ||
                (d.kind === 'buffer' && (cash as number) >= d.amount) ||
                (d.kind === 'pension' && hasPension(plan)),
            }))
            .filter((_, i) => fate(`decision-${i}`) !== 'dropped'),
          {
            before: () => dropped.reduceRight(withdraw, plan),
            life: ahead,
            after: (p) => (stillToCut > 0 ? changeSpending(p, -stillToCut) : p),
          },
        );
        onDone();
      }}
    />
  );
}
