import { Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Plan } from '../engine';
import { ENTITY, describe } from '../components/entities';
import { withUndo } from '../components/actions';
import { useStore, type ListName } from '../state/store';
import { money, monthName, percent } from '../ui/format';
import { Button, Card, Notice, RowLink } from '../ui/kit';
import { navigate } from '../ui/route';

const LISTS: ListName[] = ['incomes', 'expenses', 'investments', 'debts'];

export function PlanScreen() {
  const plan = useStore((s) => s.plan);
  const preview = useStore((s) => s.preview);
  const setPlan = useStore((s) => s.setPlan);

  if (preview) {
    return (
      <Notice>
        <p>
          You are looking at “{preview.title}”. {plan ? 'Your own plan is safe and unchanged.' : ''}
        </p>
        <Button
          onClick={() => {
            withUndo('This is now your plan. Change any number you like.', () =>
              setPlan(preview.plan),
            );
            navigate('/plan', { replace: true });
          }}
        >
          Use it as my plan and edit
        </Button>
      </Notice>
    );
  }
  if (!plan) return null;
  return <PlanSections plan={plan} />;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-1 px-1 text-base font-semibold">{title}</h2>
      <Card className="divide-y divide-border overflow-hidden !p-0">{children}</Card>
    </section>
  );
}

function PlanSections({ plan }: { plan: Plan }) {
  return (
    <div className="space-y-5">
      <Section title="You">
        <RowLink
          to="/plan/basics"
          title="Age and retirement"
          detail={`Stop working at ${plan.retirementAge}, plan until ${plan.planningAge}`}
        />
      </Section>
      <Section title="Cash">
        <RowLink to="/plan/cash" title={money(plan.cash)} detail="Cash and current accounts" />
        <RowLink
          to="/plan/balances"
          title="Update all balances"
          detail={`Last updated ${monthName(plan.asOf)}`}
        />
      </Section>
      {LISTS.map((list) => (
        <Section key={list} title={ENTITY[list].title}>
          {plan[list].length === 0 && (
            <p className="px-4 py-3 text-sm text-muted-foreground">{ENTITY[list].empty}</p>
          )}
          {plan[list].map((item) => (
            <RowLink
              key={item.id}
              to={`/plan/${list}/${encodeURIComponent(item.id)}`}
              title={item.label}
              detail={describe(list, item)}
            />
          ))}
          <button
            type="button"
            onClick={() => navigate(`/plan/${list}/new`)}
            className="flex min-h-[48px] w-full items-center gap-2 px-4 font-semibold text-indigo-700 hover:bg-muted"
          >
            <Plus aria-hidden className="h-5 w-5" />
            {ENTITY[list].add}
          </button>
        </Section>
      ))}
      <Section title="Home">
        <RowLink
          to="/plan/home"
          title={plan.home ? money(plan.home.value) : 'Add a home'}
          detail={
            plan.home
              ? plan.home.buyAge === undefined
                ? 'Home you own'
                : `Buy at ${plan.home.buyAge}`
              : 'One you own or plan to buy'
          }
        />
      </Section>
      <Section title="Assumptions">
        <RowLink
          to="/plan/assumptions"
          title={`Prices rise ${percent(plan.inflation)} a year`}
          detail={`Cash earns ${percent(plan.cashRate)} a year`}
        />
      </Section>
    </div>
  );
}
