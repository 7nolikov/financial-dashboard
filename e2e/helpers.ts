import { expect, type Page } from '@playwright/test';

export const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 1024;

type Answers = {
  birth?: string;
  pay?: string;
  spending?: string;
  savings?: string;
  pension?: string;
};

export async function startPlan(page: Page, answers: Answers = {}, hasResult = true) {
  const a: Required<Omit<Answers, 'pension'>> & Answers = {
    birth: '1986-05-20',
    pay: '2400',
    spending: '1900',
    savings: '5000',
    ...answers,
  };
  await page.goto('./');
  await page.getByRole('button', { name: 'Start my plan' }).click();
  await page.getByLabel('Date of birth').fill(a.birth);
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByLabel('Monthly take-home pay').fill(a.pay);
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByLabel('Monthly spending').fill(a.spending);
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByLabel('Savings').fill(a.savings);
  await page.getByRole('button', { name: 'Next' }).click();
  if (a.pension === undefined) await page.getByLabel("I don't know").check();
  else await page.getByLabel('Monthly state pension').fill(a.pension);
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Show my result' }).click();
  if (hasResult) await expect(page.getByTestId('money-lasts')).toBeVisible();
}

export const openTab = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }).click();

export const savedPlan = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('flt-state') ?? '{}').state?.plan);

export async function expectNoSidewaysScroll(page: Page) {
  const extra = await page.evaluate(() => {
    const wide = [
      document.documentElement,
      ...document.querySelectorAll('main, [role=dialog] > div'),
    ];
    return Math.max(...wide.map((el) => el.scrollWidth - el.clientWidth));
  });
  expect(extra).toBeLessThanOrEqual(0);
}

/** Opens a folded part of the page; on a wide screen some are open already. */
export async function openDetails(page: Page, title: string) {
  const part = page.locator('details', { has: page.getByText(title, { exact: true }) });
  if ((await part.getAttribute('open')) === null) await part.locator('summary').first().click();
}

export const allScreens = [
  '',
  '#/plan',
  '#/what-if',
  '#/life/add',
  '#/life/new/home',
  '#/life/new/separate',
  '#/life/compare',
  '#/examples',
  '#/menu',
  '#/share',
  '#/help',
  '#/plan/incomes/new',
  '#/plan/investments/new',
  '#/plan/debts/new',
  '#/plan/home',
  '#/plan/basics',
  '#/plan/balances',
];
