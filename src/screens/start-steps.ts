import { currentMonth } from '../state/clock';
import type { StartDraft } from '../state/store';
import { DEFAULTS, LIMITS } from '../state/validate';
import type { Errors, Field, Values } from '../ui/draft';

type Step = { title: string; help: string; fields: Field[]; check?: (v: Values) => Errors };

export const STEPS: Step[] = [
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
    help: 'Everything: housing, food, bills, loan payments, fun. Leave out money you save.',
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

export const PREFILLED: StartDraft = {
  retirementAge: String(DEFAULTS.retirementAge),
  pensionAge: String(DEFAULTS.pensionAge),
};

/** The first step without a saved answer, for people who come back halfway. */
export function nextStep(draft: StartDraft): number {
  const open = STEPS.findIndex((s) => s.fields.some((f) => !draft[f.name] && !PREFILLED[f.name]));
  return open === -1 ? STEPS.length : open + 1;
}
