import type { Plan } from '../engine';
import { migrateV1 } from './migrate-v1';
import {
  isRecord,
  readCheckIns,
  readDecisions,
  readPlan,
  type CheckIn,
  type Decision,
} from './validate';

const APP = 'financial-life-tracker';

/** Address of the app itself. Carries no plan data, ever (P2). */
export const appURL = () => window.location.origin + import.meta.env.BASE_URL;

/** Birth month is enough for every calculation; the exact day stays private (P3). */
const withoutBirthDay = (plan: Plan): Plan => ({
  ...plan,
  birthDate: `${plan.birthDate.slice(0, 7)}-01`,
});

export function planLink(plan: Plan): string {
  const bytes = new TextEncoder().encode(JSON.stringify(withoutBirthDay(plan)));
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  const code = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${appURL()}#plan=${code}`;
}

/** Undefined when the hash is not a plan link, null when it is a broken one. */
export function planFromHash(hash: string, asOf: string): Plan | null | undefined {
  const m = /^#(plan|state)=(.*)$/s.exec(hash);
  if (!m) return undefined;
  try {
    const code = decodeURIComponent(m[2]!).replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(code), (c) => c.charCodeAt(0));
    const data: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return m[1] === 'plan' ? readPlan(data) : migrateV1(data, asOf);
  } catch {
    return null;
  }
}

export function planToFile(
  plan: Plan,
  history: { checkIns?: CheckIn[]; decisions?: Decision[] } = {},
): string {
  return JSON.stringify({ app: APP, version: 2, plan, ...history }, null, 2);
}

export function planFromFile(
  content: string,
): { plan: Plan; checkIns: CheckIn[]; decisions: Decision[] } | null {
  try {
    const data: unknown = JSON.parse(content);
    if (!isRecord(data) || data['app'] !== APP) return null;
    const plan = readPlan(data['plan']);
    return (
      plan && {
        plan,
        checkIns: readCheckIns(data['checkIns']),
        decisions: readDecisions(data['decisions']),
      }
    );
  } catch {
    return null;
  }
}

export function download(name: string, content: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
