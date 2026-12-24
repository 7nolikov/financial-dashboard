import type { Plan } from '../engine';
import { currentMonth } from '../state/clock';
import { useStore, type StartDraft } from '../state/store';
import { DEFAULTS, newId } from '../state/validate';
import { readDraft } from '../ui/draft';
import { Form } from '../ui/form';
import { Button } from '../ui/kit';
import { goBack, navigate } from '../ui/route';
import { PREFILLED, STEPS } from './start-steps';

function buildPlan(draft: StartDraft): Plan | null {
  const { values: v, errors } = readDraft(
    STEPS.flatMap((s) => s.fields),
    draft,
  );
  if (Object.keys(errors).length) return null;
  const pay = v['pay'] as number;
  const spending = v['spending'] as number;
  const pension = (v['pension'] as number | undefined) ?? 0;
  return {
    asOf: currentMonth(),
    birthDate: v['birthDate'] as string,
    retirementAge: v['retirementAge'] as number,
    planningAge: DEFAULTS.planningAge,
    inflation: DEFAULTS.inflation,
    cash: v['savings'] as number,
    cashRate: DEFAULTS.cashRate,
    bufferTarget: DEFAULTS.bufferTarget,
    incomes: [
      ...(pay > 0
        ? [
            {
              id: newId(),
              label: 'Pay',
              amount: pay,
              frequency: 'monthly',
              kind: 'employment',
            } as const,
          ]
        : []),
      ...(pension > 0
        ? [
            {
              id: newId(),
              label: 'State pension',
              amount: pension,
              frequency: 'monthly',
              kind: 'pension',
              fromAge: v['pensionAge'] as number,
            } as const,
          ]
        : []),
    ],
    expenses:
      spending > 0
        ? [{ id: newId(), label: 'Living costs', amount: spending, frequency: 'monthly' }]
        : [],
    investments: [],
    debts: [],
  };
}

export function Start({ step }: { step: number }) {
  const saved = useStore((s) => s.startDraft);
  const setStartDraft = useStore((s) => s.setStartDraft);
  const setPlan = useStore((s) => s.setPlan);
  const current = STEPS[step - 1] ?? STEPS[0]!;
  const draft = { ...PREFILLED, ...saved };

  return (
    <div className="mx-auto max-w-lg space-y-5 p-4 pt-6 lg:pt-16">
      <div>
        <p className="text-sm font-semibold text-muted-foreground">
          Question {step} of {STEPS.length}
        </p>
        <div aria-hidden className="mt-2 flex gap-1.5">
          {STEPS.map((s, i) => (
            <span
              key={s.title}
              className={`h-1.5 flex-1 rounded-full ${i < step ? 'bg-primary' : 'bg-border'}`}
            />
          ))}
        </div>
      </div>
      <h1 className="text-[1.9rem] font-bold leading-tight tracking-tight">{current.title}</h1>
      <p className="text-muted-foreground">{current.help}</p>
      {step === 1 && (
        <p className="text-sm text-muted-foreground">
          No account. Your answers are saved only in this browser. This is not financial advice.
        </p>
      )}
      <Form
        key={step}
        id={`start-${step}`}
        keepUnsaved={false}
        fields={current.fields}
        initial={draft}
        check={current.check}
        submitLabel={step === STEPS.length ? 'Show my result' : 'Next'}
        onChange={(d) => setStartDraft({ ...draft, ...d })}
        onSave={(_, d) => {
          const all = { ...draft, ...d };
          if (step < STEPS.length) {
            setStartDraft(all);
            navigate(`/start/${step + 1}`);
            return;
          }
          const plan = buildPlan(all);
          if (!plan) {
            // An earlier answer is missing, for example after opening a late step directly.
            navigate('/start/1');
            return;
          }
          setPlan(plan, { rough: true });
          void navigator.storage?.persist?.().catch(() => undefined);
          navigate('/', { replace: true });
        }}
      >
        <Button
          variant="secondary"
          className="w-full"
          onClick={() => goBack(step > 1 ? `/start/${step - 1}` : '/')}
        >
          Back
        </Button>
      </Form>
    </div>
  );
}
