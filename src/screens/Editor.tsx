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
import { currentMonth } from '../state/clock';
import { saveBalances, useStore, type ListName, type Lists } from '../state/store';
import { changeSpending, facts } from '../state/trial';
import type { Draft, Field } from '../ui/draft';
import { Form } from '../ui/form';
import { money, monthName } from '../ui/format';
import { Button } from '../ui/kit';
import { goBack } from '../ui/route';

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
      check={(v) => checkItem(list, v, ageNow(plan), everyday)}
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
export function BalancesEditor({ plan, onDone = close }: { plan: Plan; onDone?: () => void }) {
  const today = currentMonth();
  const due = dueEvents(plan, today);
  const keyOf = (kind: DueEvent['kind']) => due.find((e) => e.kind === kind)?.key;
  const [bought, sold] = [keyOf('buy'), keyOf('sell')];
  const home = plan.home && (plan.home.buyAge === undefined || bought) ? plan.home : undefined;

  const ages = {
    then: monthsBetween(plan.birthDate, plan.asOf),
    now: monthsBetween(plan.birthDate, today),
  };
  const amounts =
    plan.asOf === today
      ? []
      : (['income', 'expense'] as const).flatMap((kind) =>
          (kind === 'income' ? plan.incomes : plan.expenses)
            .filter((f) => f.frequency !== 'once' && (f.toAge ?? Infinity) * 12 > ages.now)
            .map((f) => ({ key: amountKey(kind, f.id), kind, flow: f })),
        );
  const firstOf = (kind: string) => amounts.find((a) => a.kind === kind)?.key;

  const fields: Field[] = [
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
      heading: amounts.length ? 'What you have now' : undefined,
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
      heading:
        key !== firstOf(kind)
          ? undefined
          : kind === 'income'
            ? 'What comes in now'
            : 'What you spend now',
      hint: `Was ${money(flow.amount)} in ${monthName(plan.asOf)}.`,
    })),
  ];
  const initial: Draft = {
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
        saveBalances({
          cash: cash as number,
          byId: Object.fromEntries(
            Object.entries(rest).filter((e): e is [string, number] => typeof e[1] === 'number'),
          ),
          amounts: Object.fromEntries(
            amounts.flatMap(({ key }) => (typeof v[key] === 'number' ? [[key, v[key]]] : [])),
          ),
          ...(typeof homeValue === 'number' ? { home: homeValue } : {}),
          done: new Set(due.filter((e) => v[e.key] === true).map((e) => e.key)),
        });
        onDone();
      }}
    />
  );
}
