import { eventMonth, type Case, type Plan } from '../engine';

export type LifeEvent = { ageMonths: number; text: string };

/** Everything that changes the plan after today, for the list under the chart. */
export function lifeEvents(plan: Plan, { results }: Case): LifeEvent[] {
  const now = results.ageMonths;
  const end = plan.planningAge * 12;
  const events: LifeEvent[] = [];
  const at = (age: number | undefined, text: string) => {
    if (age !== undefined) events.push({ ageMonths: age * 12, text });
  };
  /** One-time events planned for the current age happen now. */
  const once = (age: number | undefined, text: string) => {
    const month = age === undefined ? null : eventMonth(age, now);
    if (month !== null) events.push({ ageMonths: month, text });
  };

  if (plan.incomes.some((i) => i.kind === 'employment')) at(plan.retirementAge, 'You stop working');
  for (const f of [...plan.incomes, ...plan.expenses]) {
    if (f.frequency === 'once') once(f.fromAge, f.label);
    else at(f.fromAge, `${f.label} starts`);
    at(f.toAge, `${f.label} stops`);
  }
  for (const i of plan.investments) at(i.availableFromAge, `${i.label} can be used`);
  for (const d of plan.debts) once(d.startAge, `${d.label} is taken out`);
  once(plan.home?.buyAge, 'You buy a home');
  once(plan.home?.sellAge, 'You sell your home');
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
