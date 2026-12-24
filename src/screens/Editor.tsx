import { monthsBetween, type Plan } from '../engine';
import { withUndo } from '../components/actions';
import {
  ENTITY,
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
import { saveBalances, useStore, type ListName, type Lists } from '../state/store';
import type { Field } from '../ui/draft';
import { Form } from '../ui/form';
import { Button } from '../ui/kit';
import { goBack } from '../ui/route';

const close = () => goBack('/plan');
const ageNow = (plan: Plan) => Math.floor(monthsBetween(plan.birthDate, plan.asOf) / 12);

export function ItemEditor({ plan, list, id }: { plan: Plan; list: ListName; id: string }) {
  const save = useStore((s) => s.save);
  const remove = useStore((s) => s.remove);
  const { fields } = ENTITY[list];
  const item = plan[list].find((i) => i.id === id);

  if (!item && id !== 'new') {
    return <p>This entry no longer exists.</p>;
  }
  return (
    <Form
      id={`${list}/${id}`}
      fields={fields}
      initial={item ? toDraft(fields, item) : newItemDraft(list)}
      check={(v) => checkItem(list, v, ageNow(plan))}
      onSave={(v) => {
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

/** All balances at once, so the plan's starting month is true for every one. */
export function BalancesEditor({ plan, onDone = close }: { plan: Plan; onDone?: () => void }) {
  const owned = plan.home && plan.home.buyAge === undefined ? plan.home : undefined;
  const debts = plan.debts.filter((d) => d.startAge === undefined);
  const fields: Field[] = [
    { name: 'cash', label: 'Cash and current accounts', type: 'money' },
    ...plan.investments.map((i): Field => ({ name: i.id, label: i.label, type: 'money' })),
    ...debts.map((d): Field => ({ name: d.id, label: `Still owed: ${d.label}`, type: 'money' })),
    ...(owned ? [{ name: 'home', label: 'Value of your home', type: 'money' } as Field] : []),
  ];
  const initial = Object.fromEntries([
    ['cash', String(Math.round(plan.cash))],
    ...plan.investments.map((i) => [i.id, String(Math.round(i.balance))]),
    ...debts.map((d) => [d.id, String(Math.round(d.balance))]),
    ...(owned ? [['home', String(Math.round(owned.value))]] : []),
  ]) as Record<string, string>;

  return (
    <Form
      id="balances"
      fields={fields}
      initial={initial}
      onSave={(v) => {
        const value = (id: string, old: number) => (v[id] as number | undefined) ?? old;
        saveBalances({
          cash: value('cash', plan.cash),
          investments: plan.investments.map((i) => ({ ...i, balance: value(i.id, i.balance) })),
          debts: plan.debts
            .map((d) => ({ ...d, balance: value(d.id, d.balance) }))
            .filter((d) => d.balance > 0),
          ...(owned ? { home: { ...owned, value: value('home', owned.value) } } : {}),
        });
        onDone();
      }}
    />
  );
}
