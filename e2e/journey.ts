import { expect, type Page } from '@playwright/test';
import type { Plan } from '../src/engine';
import { savedPlan } from './helpers';

/** Uses the app the way a person does: only by reading, typing and pressing. */
const save = (page: Page) => page.getByRole('button', { name: 'Save', exact: true }).click();
const optional = async (page: Page, label: string, value: number | undefined) => {
  if (value === undefined) return;
  await showMore(page);
  await page.getByLabel(label).fill(String(value));
};
const showMore = async (page: Page) => {
  const more = page.locator('form details');
  if ((await more.count()) && (await more.getAttribute('open')) === null)
    await more.locator('summary').click();
};
const percent = (rate: number) => String(Number((rate * 100).toFixed(2)));

/** From the first visit to a complete plan. */
export async function enterPlan(page: Page, plan: Plan) {
  await page.getByRole('button', { name: 'Start my plan' }).click();
  const next = () => page.getByRole('button', { name: 'Next' }).click();
  const pay = plan.incomes.find((i) => i.id === 'pay');
  const pension = plan.incomes.find((i) => i.id === 'pension');
  const living = plan.expenses.find((e) => e.id === 'living');
  await page.getByLabel('Date of birth').fill(plan.birthDate);
  await next();
  await page.getByLabel('Monthly take-home pay').fill(String(pay?.amount ?? 0));
  await next();
  await page.getByLabel('Monthly spending').fill(String(living?.amount ?? 0));
  await next();
  await page.getByLabel('Savings').fill(String(plan.cash));
  await next();
  if (pension) {
    await page.getByLabel('Monthly state pension').fill(String(pension.amount));
    await page.getByLabel('Age the pension starts').fill(String(pension.fromAge));
  } else await page.getByLabel("I don't know").check();
  await page.getByLabel('Age you stop working').fill(String(plan.retirementAge));
  await next();
  await page.getByRole('button', { name: 'Show my result' }).click();
  await expect(page.getByTestId('next-step')).toBeVisible();

  for (const list of ['incomes', 'expenses'] as const) {
    for (const f of plan[list]) {
      if (['pay', 'pension', 'living'].includes(f.id)) continue;
      await page.goto(`./#/plan/${list}/new`);
      await page.getByLabel('Name').fill(f.label);
      if ('kind' in f) await page.getByLabel('Type').selectOption(f.kind as string);
      await page.getByRole('textbox', { name: /^Amount/ }).fill(String(f.amount));
      await page.getByLabel('How often').selectOption(f.frequency);
      await optional(page, 'Starts at age', f.fromAge);
      await optional(page, 'Stops at age', f.toAge);
      if (f.fixed) {
        await showMore(page);
        await page.getByLabel('The amount never rises with prices').check();
      }
      await save(page);
    }
  }
  for (const d of plan.debts) {
    await page.goto('./#/plan/debts/new');
    await page.getByLabel('Name').fill(d.label);
    await page.getByLabel('Amount still owed').fill(String(d.balance));
    await page.getByLabel('Yearly interest rate').fill(percent(d.rate));
    await page.getByLabel('Monthly payment').fill(String(d.payment));
    const counted = page.getByLabel('This payment is already in my spending');
    if (await counted.isVisible()) await counted.uncheck();
    await optional(page, 'Borrowed at age', d.startAge);
    await save(page);
  }
  for (const i of plan.investments) {
    await page.goto('./#/plan/investments/new');
    await page.getByLabel('Name').fill(i.label);
    await page.getByLabel('Value today').fill(String(i.balance));
    await page.getByLabel('You add each month').fill(String(i.contribution));
    await page.getByLabel('Expected yearly return').fill(percent(i.rate));
    await optional(page, 'Locked until age', i.availableFromAge);
    await save(page);
  }
  if (plan.home) {
    await page.goto('./#/plan/home');
    await page.getByLabel('Value').first().fill(String(plan.home.value));
    const debt = plan.debts.find((d) => d.id === plan.home!.debtId);
    if (debt) await page.getByLabel('Mortgage on this home').selectOption({ label: debt.label });
    await optional(page, 'Buy at age', plan.home.buyAge);
    await optional(page, 'Sell at age', plan.home.sellAge);
    await save(page);
  }
  if (plan.inflation !== 0.02 || plan.cashRate !== 0) {
    await page.goto('./#/plan/assumptions');
    await page.getByLabel('Yearly rise in prices').fill(percent(plan.inflation));
    await page.getByLabel(/cash/i).first().fill(percent(plan.cashRate));
    await save(page);
  }
  if (plan.planningAge !== 95) {
    await page.goto('./#/plan/basics');
    await page.getByLabel(/plan until/i).fill(String(plan.planningAge));
    await save(page);
  }
  await expect(page.getByRole('dialog', { name: /^(Add|Edit|Home|Assumptions)/ })).toHaveCount(0);
  await page.goto('./#/');
  return (await savedPlan(page)) as Plan;
}
