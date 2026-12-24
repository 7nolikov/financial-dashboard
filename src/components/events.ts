import { eventMonth, type Case, type Plan } from '../engine';

export type LifeEvent = {
  ageMonths: number;
  text: string;
  /** Named under the chart at all times, not only in the full list. */
  key?: boolean;
  /** Money changes at once, not month by month. */
  jump?: boolean;
};

/** Everything that changes the plan after today, for the list under the chart. */
export function lifeEvents(plan: Plan, { results }: Case): LifeEvent[] {
  const now = results.ageMonths;
  const end = plan.planningAge * 12;
  const events: LifeEvent[] = [];
  const at = (age: number | undefined, text: string, more: Partial<LifeEvent> = {}) => {
    if (age !== undefined) events.push({ ageMonths: age * 12, text, ...more });
  };
  /** One-time events planned for the current age happen now. */
  const once = (age: number | undefined, text: string, key = false) => {
    const month = age === undefined ? null : eventMonth(age, now);
    if (month !== null) events.push({ ageMonths: month, text, key, jump: true });
  };

  if (plan.incomes.some((i) => i.kind === 'employment'))
    at(plan.retirementAge, 'You stop working', { key: true });
  for (const f of [...plan.incomes, ...plan.expenses]) {
    const key = 'kind' in f && f.kind === 'pension';
    if (f.frequency === 'once') once(f.fromAge, f.label);
    else at(f.fromAge, `${f.label} starts`, { key });
    at(f.toAge, `${f.label} stops`);
  }
  for (const i of plan.investments)
    at(i.availableFromAge, `${i.label} can be used`, { key: true, jump: true });
  for (const d of plan.debts) once(d.startAge, `${d.label} is taken out`);
  once(plan.home?.buyAge, 'You buy a home', true);
  once(plan.home?.sellAge, 'You sell your home', true);
  if (results.debtFree.status === 'age') {
    events.push({ ageMonths: results.debtFree.ageMonths, text: 'Your last debt is paid off' });
  }
  for (const s of results.shortfalls.slice(0, 3)) {
    events.push({
      ageMonths: s.startAgeMonths,
      text: s.lasting ? 'Money runs out' : 'Money falls short for a while',
    });
  }
  return events
    .filter((e) => e.ageMonths >= now && e.ageMonths <= end)
    .sort((a, b) => a.ageMonths - b.ageMonths);
}
