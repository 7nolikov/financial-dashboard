import { Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Plan } from '../engine';
import { ENTITY, describe } from '../components/entities';
import { withUndo } from '../components/actions';
import { useShown } from '../state/shown';
import { useStore, type ListName } from '../state/store';
import { money, monthName, percent } from '../ui/format';
import { Button, Card, Notice, RowLink } from '../ui/kit';
import { navigate } from '../ui/route';

const LISTS: ListName[] = ['incomes', 'expenses', 'investments', 'debts'];

export function PlanScreen() {
  const { preview, active, hasPlan } = useShown();
  const setPlan = useStore((s) => s.setPlan);

  if (!active) return null;
  if (!preview) return <PlanSections plan={active} />;
  return (
    <>
      <Notice>
        <p>
          You are looking at “{preview.title}”.{' '}
          {hasPlan ? 'Your own plan is safe and unchanged.' : ''}
        </p>
        <Button
          variant="secondary"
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
      <PlanSections plan={active} readOnly />
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-1 px-1 text-base font-semibold">{title}</h2>
      <Card className="divide-y divide-border overflow-hidden !p-0">{children}</Card>
    </section>
  );
}

function PlanSections({ plan, readOnly = false }: { plan: Plan; readOnly?: boolean }) {
  const link = (to: string) => (readOnly ? undefined : to);
  return (
    <div className="space-y-5">
      <Section title="You">
        <RowLink
          to={link('/plan/basics')}
          title="Age and retirement"
          detail={`Stop working at ${plan.retirementAge}, plan until ${plan.planningAge}`}
        />
      </Section>
      <Section title="Cash">
        <RowLink
          to={link('/plan/cash')}
          title={money(plan.cash)}
          detail="Cash and current accounts"
        />
        {!readOnly && (
          <RowLink
            to="/plan/balances"
            title="Update all balances"
            detail={`Last updated ${monthName(plan.asOf)}`}
          />
        )}
      </Section>
      {LISTS.map((list) => (
        <Section key={list} title={ENTITY[list].title}>
          {plan[list].length === 0 && (
            <p className="px-4 py-3 text-sm text-muted-foreground">{ENTITY[list].empty}</p>
          )}
          {plan[list].map((item) => (
            <RowLink
              key={item.id}
              to={link(`/plan/${list}/${encodeURIComponent(item.id)}`)}
              title={item.label}
              detail={describe(list, item)}
            />
          ))}
          {!readOnly && (
            <button
              type="button"
              onClick={() => navigate(`/plan/${list}/new`)}
              className="flex min-h-[48px] w-full items-center gap-2 px-4 font-semibold text-indigo-700 hover:bg-muted"
            >
              <Plus aria-hidden className="h-5 w-5" />
              {ENTITY[list].add}
            </button>
          )}
        </Section>
      ))}
      <Section title="Home">
        <RowLink
          to={link('/plan/home')}
          title={plan.home ? money(plan.home.value) : readOnly ? 'No home' : 'Add a home'}
          detail={
            plan.home
              ? plan.home.buyAge === undefined
                ? 'Home you own'
                : `Buy at ${plan.home.buyAge}`
              : readOnly
                ? undefined
                : 'One you own or plan to buy'
          }
        />
      </Section>
      <Section title="Assumptions">
        <RowLink
          to={link('/plan/assumptions')}
          title={`Prices rise ${percent(plan.inflation)} a year`}
          detail={`Cash earns ${percent(plan.cashRate)} a year`}
        />
      </Section>
    </div>
  );
}
