import { isCalendarDate } from '../engine';
import { parseNumber } from './format';

export type Draft = Record<string, string | boolean>;
export type Errors = Record<string, string>;
export type Values = Record<string, string | number | boolean | undefined>;

export type Field = {
  name: string;
  label: string;
  type: 'text' | 'money' | 'percent' | 'age' | 'number' | 'date' | 'select' | 'check';
  hint?: string;
  /** Starts a new group of fields. */
  heading?: string;
  optional?: boolean;
  /** Rarely needed, so folded away until it holds something. */
  more?: boolean | ((draft: Draft) => boolean);
  min?: number;
  max?: number;
  options?: { value: string; label: string }[];
  /** Hidden fields are neither shown nor saved. */
  when?: (draft: Draft) => boolean;
};

export const isVisible = (f: Field, draft: Draft) => !f.when || f.when(draft);

/** Turns what was typed into values, or explains per field why it cannot. */
export function readDraft(fields: Field[], draft: Draft): { values: Values; errors: Errors } {
  const values: Values = {};
  const errors: Errors = {};
  for (const f of fields) {
    if (!isVisible(f, draft)) continue;
    const raw = draft[f.name];
    if (f.type === 'check') {
      values[f.name] = raw === true;
      continue;
    }
    const input = typeof raw === 'string' ? raw.trim() : '';
    if (!input) {
      if (!f.optional) errors[f.name] = `Enter ${lower(f.label)}.`;
      continue;
    }
    if (f.type === 'text' || f.type === 'select') {
      values[f.name] = input;
    } else if (f.type === 'date') {
      if (isCalendarDate(input)) values[f.name] = input;
      else errors[f.name] = 'Enter a real date.';
    } else {
      const n = parseNumber(input, f.type === 'money');
      const min = f.min ?? 0;
      const max = f.max ?? (f.type === 'money' ? 1e9 : 120);
      if (n === null) errors[f.name] = 'Enter a number, for example 1200 or 2,5.';
      else if (f.type === 'age' && !Number.isInteger(n)) errors[f.name] = 'Enter whole years.';
      else if (n < min) errors[f.name] = `Enter ${min} or more.`;
      else if (n > max) errors[f.name] = `Enter ${max.toLocaleString('en-IE')} or less.`;
      else values[f.name] = f.type === 'percent' ? n / 100 : n;
    }
  }
  return { values, errors };
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
