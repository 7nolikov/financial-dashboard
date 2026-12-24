import type { Plan } from '../engine';
import { currentMonth } from '../state/clock';
import { useStore, type StartDraft } from '../state/store';
import { DEFAULTS, LIMITS, newId } from '../state/validate';
import { readDraft, type Errors, type Field, type Values } from '../ui/draft';
import { Form } from '../ui/form';
import { Button } from '../ui/kit';
import { goBack, navigate } from '../ui/route';

type Step = { title: string; help: string; fields: Field[]; check?: (v: Values) => Errors };

const STEPS: Step[] = [
  {
    title: 'When were you born?',
    help: 'Your age decides how far ahead we look.',
    fields: [{ name: 'birthDate', label: 'Date of birth', type: 'date' }],
    check: (v): Errors => {
      const age = Number(currentMonth().slice(0, 4)) - Number(String(v['birthDate']).slice(0, 4));
      return age < 16 || age > 94 ? { birthDate: 'Enter an age between 16 and 94.' } : {};
    },
  },
  {
    title: 'What do you take home each month?',
    help: 'Pay after tax. Enter 0 if you do not work now. Rough numbers are fine.',
    fields: [{ name: 'pay', label: 'Monthly take-home pay', type: 'money' }],
  },
  {
    title: 'What do you spend each month?',
    help: 'Everything: housing, food, bills, loan payments, fun.',
    fields: [{ name: 'spending', label: 'Monthly spending', type: 'money' }],
  },
  {
    title: 'How much do you have saved?',
    help: 'Money you could use today. You can add investments and pensions later.',
    fields: [{ name: 'savings', label: 'Savings', type: 'money' }],
  },
  {
    title: 'What state pension do you expect?',
    help: 'Your national pension statement usually shows it. Use the monthly amount after tax.',
    fields: [
      {
        name: 'pension',
        label: 'Monthly state pension',
        type: 'money',
        when: (d) => d['pensionUnknown'] !== true,
      },
      {
        name: 'pensionUnknown',
        label: "I don't know",
        type: 'check',
        hint: 'We will count it as 0 and say so in the result.',
      },
      {
        name: 'retirementAge',
        label: 'Age you stop working',
        type: 'age',
        min: LIMITS.retirement.min,
        max: LIMITS.retirement.max,
      },
      { name: 'pensionAge', label: 'Age the pension starts', type: 'age', min: 50, max: 80 },
    ],
  },
];

const PREFILLED: StartDraft = {
  retirementAge: String(DEFAULTS.retirementAge),
  pensionAge: String(DEFAULTS.pensionAge),
};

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
    <div className="mx-auto max-w-lg space-y-5 p-4 pt-6">
      <p className="text-sm font-medium text-muted-foreground">
        Question {step} of {STEPS.length}
      </p>
      <progress
        aria-label="Progress"
        max={STEPS.length}
        value={step}
        className="h-1.5 w-full accent-indigo-600"
      />
      <h1 className="text-2xl font-bold leading-tight">{current.title}</h1>
      <p className="text-muted-foreground">{current.help}</p>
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
