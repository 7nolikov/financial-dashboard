import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import v1 from '../tests/state/v1-fixture.json' with { type: 'json' };
import {
  expectNoSidewaysScroll,
  isPhone,
  openDetails,
  openTab,
  savedPlan,
  startPlan,
} from './helpers';

const seed = (page: Page, content: string) =>
  page.addInitScript((c) => {
    if (!sessionStorage.getItem('seeded')) localStorage.setItem('flt-state', c);
    sessionStorage.setItem('seeded', '1');
  }, content);

const allScreens = [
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

test('a new visitor explores an example before any question', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByText('This is an example.')).toBeVisible();
  await expect(page.getByTestId('money-lasts')).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Start my plan' })).toBeInViewport({ ratio: 1 });
  await expect(page.locator('main input:not([type=range])')).toHaveCount(0);

  await openTab(page, 'My plan');
  await expect(page.getByText('Groceries')).toBeVisible();
  await expect(page.getByRole('link', { name: /Groceries/ })).toHaveCount(0);
  await page.goto('./');
  const before = await page.getByTestId('money-lasts').innerText();
  await page.getByRole('button', { name: 'Costly debts' }).click();
  await expect(page.getByText(/a credit card and a car loan/)).toBeVisible();
  await expect(page.getByTestId('money-lasts')).not.toHaveText(before);
  expect((await savedPlan(page)) ?? null).toBeNull();

  for (const screen of [
    '',
    '#/plan',
    '#/what-if',
    '#/life/add',
    '#/life/edit/home',
    '#/life/compare',
    '#/examples',
  ]) {
    await page.goto(`./${screen}`);
    await expectNoSidewaysScroll(page);
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(violations.map((v) => `${screen} ${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
  }
});

test('a half-finished start continues where it stopped', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Start my plan' }).click();
  await page.getByLabel('Date of birth').fill('1986-05-20');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.goto('./#/');
  await page.getByRole('button', { name: 'Continue my plan' }).click();
  await expect(page.getByLabel('Monthly take-home pay')).toBeVisible();
});

test('the first answers give a result that fits the first screen (M2, M3)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await startPlan(page);
  await expect(page.getByTestId('money-lasts')).toBeInViewport({ ratio: 1 });
  // The missing number is named as the reason, instead of a verdict about the person.
  await expect(page.getByText('Pension missing')).toBeVisible();
  await expect(page.getByText('Falls short')).toHaveCount(0);
  await expect(page.getByText(/With €1,000 a month from 67, for example/)).toBeVisible();
  // Safari reports and skips this viewport setting, which is meant for Android keyboards.
  expect(errors.filter((e) => !e.includes('"interactive-widget" not recognized'))).toEqual([]);
});

test('hand-checked result: €120,000 covers a €500 gap for 20 years (R8)', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-05-10T12:00:00'));
  await startPlan(page, {
    birth: '1959-05-20',
    pay: '0',
    spending: '1900',
    savings: '120000',
    pension: '1400',
  });
  await page.goto('./#/plan/assumptions');
  await page.getByLabel('Yearly rise in prices').fill('0');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.goto('./#/');
  await expect(page.getByTestId('money-lasts')).toHaveText('age 87');
  await openDetails(page, 'Money each month, buffer and debt');
  await expect(page.getByText('From savings each month')).toBeVisible();
  await expect(page.getByText('€500', { exact: true })).toBeVisible();
});

test('a mortgage named at the start ends, and is not counted twice', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Start my plan' }).click();
  const next = () => page.getByRole('button', { name: 'Next' }).click();
  await page.getByLabel('Date of birth').fill('1986-05-20');
  await next();
  await page.getByLabel('Monthly take-home pay').fill('2800');
  await page.getByLabel('Extra pay in a year').fill('2800');
  await next();
  await page.getByLabel('Monthly spending').fill('2400');
  await next();
  await page.getByLabel('Savings').fill('9000');
  await next();
  await page.getByLabel('Monthly state pension').fill('1400');
  await page.getByLabel('Age you stop working').fill('30');
  await next();
  await expect(page.getByText(/enter 40 or more|age at which you will stop/i)).toBeVisible();
  await page.getByLabel('Age you stop working').fill('67');
  await next();
  await page.getByLabel('A mortgage, a loan or card debt').check();
  await page.getByLabel('Amount still owed').fill('150000');
  await page.getByLabel('Yearly interest rate').fill('3,5');
  await page.getByLabel('Monthly payment').fill('3000');
  await page.getByRole('button', { name: 'Show my result' }).click();
  await expect(page.getByText(/cannot be part of it/)).toBeVisible();
  await page.getByLabel('Monthly payment').fill('900');
  await page.getByRole('button', { name: 'Show my result' }).click();

  await expect(page.getByTestId('money-lasts')).toHaveText('past age 95');
  await expect(page.getByText('First estimate')).toBeVisible();
  const plan = await savedPlan(page);
  expect(plan.expenses).toMatchObject([{ amount: 1500 }]);
  expect(plan.debts).toMatchObject([{ balance: 150000, rate: 0.035, payment: 900 }]);
});

test('work after retirement is refused as pay, instead of silently not counting', async ({
  page,
}) => {
  await startPlan(page);
  await page.goto('./#/plan/incomes/new');
  await page.getByLabel('Name').fill('Part-time');
  await page.getByRole('textbox', { name: /^Amount/ }).fill('500');
  await page.getByText('More options').click();
  await page.getByLabel('Starts at age').fill('67');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/stops when you retire at 67/)).toBeVisible();
  await page.getByLabel('Type').selectOption('other');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect
    .poll(async () => (await savedPlan(page)).incomes.at(-1))
    .toMatchObject({ kind: 'other', fromAge: 67 });
});

test('answers survive leaving in the middle', async ({ page }) => {
  await page.goto('./#/start/2');
  await page.getByLabel('Monthly take-home pay').fill('2100');
  await page.reload();
  await expect(page.getByLabel('Monthly take-home pay')).toHaveValue('2100');
});

test('entries can be added, edited in place, deleted and restored (U2, U4)', async ({ page }) => {
  await startPlan(page);
  await openTab(page, 'My plan');
  await page.getByRole('button', { name: 'Add savings or investment' }).click();
  await page.getByLabel('Name').fill('Index fund');
  await page.getByLabel('Value today').fill('12.500,50');
  await page.getByLabel('Expected yearly return').fill('4,5');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('link', { name: /Index fund/ }).click();
  await page.getByLabel('Value today').fill('13000');
  await page.getByRole('button', { name: 'Save' }).click();
  expect((await savedPlan(page)).investments).toMatchObject([{ balance: 13000, rate: 0.045 }]);

  await page.getByRole('link', { name: /Index fund/ }).click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect.poll(async () => (await savedPlan(page)).investments).toHaveLength(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(async () => (await savedPlan(page)).investments).toHaveLength(1);
});

test('a what-if shows its effect, changes nothing, and can be kept or undone', async ({ page }) => {
  await startPlan(page, { pension: '1100' });
  const before = await savedPlan(page);
  await expect(page.getByTestId('money-lasts')).toHaveText('age 78');
  await openTab(page, 'What if');
  await expect(page.getByTestId('what-if-lasts')).toHaveText('age 78');
  await page.getByRole('slider', { name: 'Everyday spending' }).fill('-100');
  await expect(page.getByTestId('what-if-lasts')).toHaveText('age 82');
  await expect(page.getByTestId('what-if-lasts')).toBeInViewport({ ratio: 1 });

  await page.getByRole('button', { name: /A little of each/ }).click();
  await expect(page.getByTestId('what-if-lasts')).toHaveText('past 95');
  expect(await savedPlan(page)).toEqual(before);
  await page.getByRole('button', { name: 'Keep in my plan' }).click();
  await expect(page.getByTestId('money-lasts')).toHaveText('past age 95');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByTestId('money-lasts')).toHaveText('age 78');
  expect(await savedPlan(page)).toEqual(before);
});

test('the next step leads to a change that works', async ({ page }) => {
  await startPlan(page, { pension: '1100', savings: '9000' });
  await expect(page.getByTestId('next-step')).toContainText('Close the gap');
  await page.getByRole('button', { name: 'Try this' }).click();
  await expect(page.getByTestId('what-if-lasts')).toHaveText('past 95');
});

test('an empty plan is not called covered', async ({ page }) => {
  await startPlan(page, { pay: '0', spending: '0', savings: '0' }, false);
  await expect(page.getByText('Not enough to tell')).toBeVisible();
  await openTab(page, 'What if');
  await expect(page.getByTestId('what-if-lasts')).toHaveCount(0);
  await page.getByRole('button', { name: 'Add spending' }).click();
  await expect(page.getByRole('dialog', { name: 'Add spending' })).toBeVisible();
});

test('a debt whose payment was already in spending is not counted twice', async ({ page }) => {
  await startPlan(page);
  await page.goto('./#/plan/debts/new');
  await expect(page.getByLabel('This payment is already in my spending')).toBeChecked();
  await page.getByLabel('Name').fill('Car loan');
  await page.getByLabel('Amount still owed').fill('5000');
  await page.getByLabel('Yearly interest rate').fill('6');
  await page.getByLabel('Monthly payment').fill('200');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect.poll(async () => (await savedPlan(page)).debts).toHaveLength(1);
  expect((await savedPlan(page)).expenses).toMatchObject([{ amount: 1700 }]);
});

test('a check-in a year later reviews every amount and shows progress', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-10T12:00:00'));
  await startPlan(page, { pension: '1100' });
  await page.clock.setFixedTime(new Date('2027-10-10T12:00:00'));
  await page.reload();
  await page.getByRole('button', { name: 'Check in' }).click();
  await expect(page.getByText('Was €2,400 in October 2026.')).toBeVisible();
  await page.getByLabel('Cash and current accounts').fill('14000');
  await page.getByLabel('Pay, a month').fill('2600');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.goto('./#/');
  await expect(page.getByTestId('progress')).toContainText('Since October 2026');
  await expect(page.getByTestId('progress')).toContainText('longer');
  await expect(page.getByTestId('progress')).toContainText('up €9,000');
  expect((await savedPlan(page)).incomes[0].amount).toBe(2600);
});

test('two open tabs never overwrite each other', async ({ page, context }) => {
  await startPlan(page);
  const other = await context.newPage();
  await other.goto('./');
  await expect(other.getByTestId('money-lasts')).toBeVisible();
  const add = async (tab: Page, name: string) => {
    await tab.bringToFront();
    await tab.goto('./#/plan/expenses/new');
    await tab.getByLabel('Name').fill(name);
    await tab.getByRole('textbox', { name: /^Amount/ }).fill('10');
    await tab.getByRole('button', { name: 'Save' }).click();
    await expect(tab.getByRole('link', { name: new RegExp(name) })).toBeVisible();
  };
  await add(page, 'First tab');
  await expect(other.getByText('First tab')).toHaveCount(0); // still on the result screen
  await add(other, 'Second tab');
  await page.bringToFront(); // its plan is still open from before
  await expect(page.getByRole('link', { name: /Second tab/ })).toBeVisible();
  const labels = (await savedPlan(page)).expenses.map((e: { label: string }) => e.label);
  expect(labels).toEqual(['Living costs', 'First tab', 'Second tab']);
});

test('a home bought at the current age is paid for', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-10T12:00:00'));
  await startPlan(page); // 40 years and 5 months old
  await page.goto('./#/plan/home');
  await page.getByLabel('Value').first().fill('300000');
  await page.getByLabel('Buy at age').fill('40');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.goto('./#/');
  await expect(page.getByTestId('money-lasts')).toHaveText('less than a month');
});

test('updating balances later asks what has happened and does not count it twice', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-10-10T12:00:00'));
  await startPlan(page);
  await page.goto('./#/plan/expenses/new');
  await page.getByLabel('Name').fill('Car');
  await page.getByRole('textbox', { name: /^Amount/ }).fill('4000');
  await page.getByLabel('How often').selectOption('once');
  await page.getByLabel('Happens at age').fill('40');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.clock.setFixedTime(new Date('2027-01-10T12:00:00'));
  await page.reload();
  await page.goto('./#/plan/balances');
  await expect(page.getByLabel(/Already happened: Car/)).toBeChecked();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect.poll(async () => (await savedPlan(page)).expenses).toHaveLength(1);
  expect((await savedPlan(page)).asOf).toBe('2027-01');
});

test('refused input says why beside the field (U3)', async ({ page }) => {
  await startPlan(page);
  await page.goto('./#/plan/debts/new');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Enter name.')).toBeVisible();
  await expect(page.getByLabel('Name')).toBeFocused();
  await page.getByLabel('Name').fill('Card');
  await page.getByLabel('Amount still owed').fill('10000');
  await page.getByLabel('Yearly interest rate').fill('24');
  await page.getByLabel('Monthly payment').fill('150');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/Interest alone is €200 a month/)).toBeVisible();
});

test('Back closes the editor and keeps what was typed (M8)', async ({ page }) => {
  await startPlan(page);
  await openTab(page, 'My plan');
  await page.getByRole('button', { name: 'Add income' }).click();
  await page.getByLabel('Name').fill('Side job');
  await page.goBack();
  await expect(page.getByLabel('Name')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Add income' })).toBeVisible();
  await page.getByRole('button', { name: 'Add income' }).click();
  await expect(page.getByLabel('Name')).toHaveValue('Side job');
});

test('looking at an example never changes your plan (U4)', async ({ page }) => {
  await startPlan(page);
  const before = await savedPlan(page);
  await page.goto('./#/examples');
  await page.getByRole('button', { name: /Homeowner with a mortgage/ }).click();
  await expect(page.getByText('Viewing:')).toBeVisible();
  expect(await savedPlan(page)).toEqual(before);
  await page.getByRole('button', { name: 'Back to my plan' }).click();
  await expect(page.getByText('Viewing:')).toBeHidden();
});

test('sharing the app reveals nothing; sharing the plan asks first (P2, P3)', async ({ page }) => {
  await startPlan(page);
  await page.goto('./#/share');
  await expect(page.getByTestId('app-link')).toHaveText(/\/financial-dashboard\/$/);
  await expect(page.getByTestId('plan-link')).toBeHidden();
  await page.getByLabel('I understand what this link reveals').check();
  const link = (await page.getByTestId('plan-link').textContent())!;
  const data = Buffer.from(link.split('#plan=')[1]!, 'base64url').toString();
  expect(data).toContain('"birthDate":"1986-05-01"');
  expect(data).not.toContain('1986-05-20');

  await page.evaluate(() => localStorage.clear());
  await page.goto('about:blank');
  await page.goto(link);
  await expect(page.getByText('Viewing:')).toBeVisible();
  expect(page.url()).not.toContain('plan=');
});

test('export and import bring a plan back (D3)', async ({ page }) => {
  await startPlan(page);
  const before = await savedPlan(page);
  await page.goto('./#/menu');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Save a copy of my plan/ }).click();
  const file = await (await download).path();
  await page.getByRole('button', { name: 'Delete my plan' }).click();
  await expect.poll(() => savedPlan(page)).toBeNull();
  await page.goto('./#/menu');
  const input = page.getByLabel('Open a plan file');
  await input.setInputFiles({
    name: 'x.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{}'),
  });
  await expect(page.getByText(/not a plan saved from this app/)).toBeVisible();
  await input.setInputFiles(file);
  await expect.poll(() => savedPlan(page)).toEqual(before);
});

test('damaged storage leaves a usable app and keeps the data (D1)', async ({ page }) => {
  await seed(page, '{"state":{"plan":{"incomes":null}},"version":2}');
  await page.goto('./');
  await expect(page.getByText(/could not be read/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start my plan' })).toBeVisible();
  await page.goto('./#/menu');
  await expect(page.getByRole('button', { name: 'Download unreadable data' })).toBeVisible();
});

test('a version 1 plan is upgraded and asks for balances (D2)', async ({ page }) => {
  await seed(page, JSON.stringify(v1));
  await page.goto('./');
  await expect(page.getByTestId('money-lasts')).toBeHidden();
  await page.getByLabel('Cash and current accounts').fill('8000');
  await page.getByLabel('ETF').fill('15000');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId('money-lasts')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('money-lasts')).toBeVisible();
  expect((await savedPlan(page)).investments[0].balance).toBe(15000);
});

test('only contacts its own address (P1)', async ({ page, baseURL }) => {
  const outside: string[] = [];
  page.on('request', (r) => {
    if (/^https?:/.test(r.url()) && !r.url().startsWith(new URL(baseURL!).origin))
      outside.push(r.url());
  });
  await startPlan(page);
  for (const screen of allScreens) await page.goto(`./${screen}`);
  expect(outside).toEqual([]);
});

test('assumptions and limits are reachable from the result (H2)', async ({ page }) => {
  await startPlan(page);
  await openDetails(page, 'What we assume');
  await page.getByRole('link', { name: 'How this is worked out' }).click();
  await expect(page.getByText('This is a planning tool, not financial advice.')).toBeVisible();
});

test('no sideways scroll on any screen (M1, U6)', async ({ page }) => {
  await startPlan(page);
  await page.goto('./#/plan/debts/new');
  for (const screen of allScreens) {
    await page.goto(`./${screen}`);
    await expectNoSidewaysScroll(page);
  }
});

test('text at 200% stays inside the screen (M11)', async ({ page }) => {
  test.skip(!isPhone(page), 'the narrowest layout is the hard case');
  await startPlan(page);
  for (const screen of [...allScreens, '#/start/5', '#/start/6']) {
    await page.goto(`./${screen}`);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '32px';
      // System fonts differ in width; check with a wide one on every machine.
      document.body.style.fontFamily = 'Verdana, "DejaVu Sans", sans-serif';
    });
    await expectNoSidewaysScroll(page);
  }
});

test('the keyboard does not hide the focused field (M6)', async ({ page }) => {
  test.skip(!isPhone(page), 'on-screen keyboards belong to phones');
  await startPlan(page);
  const { width, height } = page.viewportSize()!;
  for (const screen of [
    '#/plan/incomes/new',
    '#/plan/debts/new',
    '#/plan/home',
    '#/start/5',
    '#/start/6',
  ]) {
    await page.goto(`./${screen}`);
    await expect(page.locator('form')).toBeVisible();
    const more = page.locator('form details > summary');
    if (await more.count()) await more.click();
    const fields = page.locator('main, [role=dialog]').last().locator('input, select');
    for (let i = 0; i < (await fields.count()); i++) {
      await page.setViewportSize({ width, height });
      await fields.nth(i).focus();
      // Android browsers shrink the page like this when the keyboard opens.
      await page.setViewportSize({ width, height: 330 });
      await expect(fields.nth(i), `${screen} field ${i}`).toBeInViewport({ ratio: 1 });
    }
  }
});

test('targets are at least 44 px high (M4)', async ({ page }) => {
  test.skip(!isPhone(page), 'touch sizes apply to phones');
  await startPlan(page);
  for (const screen of allScreens) {
    await page.goto(`./${screen}`);
    const small = await page.evaluate(() =>
      [
        ...document.querySelectorAll<HTMLElement>(
          'button, nav a, main a, select, input:not([type=checkbox])',
        ),
      ]
        .filter((el) => !el.closest('[data-sonner-toaster]') && !el.closest('p, li'))
        .map((el) => ({
          text: el.innerText || el.getAttribute('name'),
          h: el.getBoundingClientRect().height,
        }))
        .filter((x) => x.h > 0 && x.h < 43.5),
    );
    expect(small, screen).toEqual([]);
  }
});

test('meets automated WCAG 2.2 AA checks (U5)', async ({ page }) => {
  test.setTimeout(60_000);
  await startPlan(page);
  for (const screen of [...allScreens, '#/start/5', '#/start/6']) {
    await page.goto(`./${screen}`);
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .exclude('[data-sonner-toaster]')
      .analyze();
    expect(violations.map((v) => `${screen} ${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
  }
});

test('the desktop result fits without page scroll (U6)', async ({ page }) => {
  test.skip(isPhone(page), 'desktop layout');
  await startPlan(page);
  const extra = await page.evaluate(() => {
    const main = document.querySelector('main')!;
    return main.scrollHeight - main.clientHeight;
  });
  expect(extra).toBeLessThanOrEqual(0);
});

test('chart: buttons, slider and series', async ({ page }) => {
  await startPlan(page);
  if (isPhone(page)) await openDetails(page, 'More lines, dates and a table');
  await page.getByRole('button', { name: '10 years' }).click();
  await page.getByRole('slider', { name: 'Look at age' }).fill('120');
  await expect(page.getByText('Age 50', { exact: true }).first()).toBeVisible();
  await openDetails(page, 'More lines, dates and a table');
  await page.getByRole('button', { name: 'Net worth' }).click();
  await expect(page.getByRole('button', { name: 'Net worth' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('chart: a shortage is an amount a month, never a debt', async ({ page }) => {
  await startPlan(page, { pension: '1000' });
  await expect(page.getByTestId('key-dates')).toContainText('State pension starts');
  const slider = page.getByRole('slider', { name: 'Look at age' });
  await slider.fill((await slider.getAttribute('max'))!);
  await expect(slider).toHaveAttribute(
    'aria-valuetext',
    'Age 95, spendable money €0, about €900 a month missing',
  );
});

test('chart: stays still while the pointer or the slider moves along it', async ({ page }) => {
  await startPlan(page, { pension: '1000' });
  const chart = page.getByRole('img', { name: /Line chart/ });
  await chart.scrollIntoViewIfNeeded();
  const start = (await chart.boundingBox())!;
  let notes = 0;
  for (let i = 1; i <= 40; i++) {
    await page.mouse.move(start.x + (start.width * i) / 41, start.y + start.height / 2);
    notes += await page.getByTestId('event-note').count();
    expect(await chart.boundingBox(), `at step ${i}`).toEqual(start);
  }
  expect(notes).toBeGreaterThan(0);
  const slider = page.getByRole('slider', { name: 'Look at age' });
  const last = Number(await slider.getAttribute('max'));
  for (const month of [0, 60, last - 60, last]) {
    await slider.fill(String(month));
    const now = (await chart.boundingBox())!;
    expect(now.height).toBe(start.height);
  }
});

test('both price modes give the same ages; only amounts differ (C1)', async ({ page }) => {
  await startPlan(page, { pension: '1000' });
  const mode = (name: string) => page.getByRole('button', { name });
  const gap = page.getByRole('paragraph').filter({ hasText: /^€[\d,]+ a month$/ });
  await expect(page.getByTestId('money-lasts')).toHaveText(/^age \d+$/);
  const age = await page.getByTestId('money-lasts').innerText();
  await openDetails(page, 'Money each month, buffer and debt');
  await openDetails(page, 'More lines, dates and a table');
  await expect(gap).toHaveText('€900 a month');

  await mode('With inflation').click();
  await expect(page.getByTestId('money-lasts')).toHaveText(age);
  await expect(gap).not.toHaveText('€900 a month');
  await page.reload();
  await openDetails(page, 'More lines, dates and a table');
  await expect(mode('With inflation')).toHaveAttribute('aria-pressed', 'true');
});

test('a vertical swipe on the chart scrolls the page (M7)', async ({
  page,
  context,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium' || !isPhone(page),
    'touch gestures need the Chrome protocol',
  );
  await startPlan(page);
  const chart = page.getByRole('img', { name: /Line chart/ });
  await chart.scrollIntoViewIfNeeded();
  const top = () => page.evaluate(() => document.querySelector('main')!.scrollTop);
  const before = await top();
  const box = (await chart.boundingBox())!;
  const cdp = await context.newCDPSession(page);
  // Real touch events: Chrome's synthetic scroll gesture scrolls nothing on Linux.
  const x = 180;
  const y = box.y + box.height / 2;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let moved = 10; moved <= 120; moved += 10) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y: y - moved }],
    });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(top).toBeGreaterThan(before + 60);
});

test('starts offline with the HTTP cache off (D4)', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'cache control needs the Chrome protocol');
  await startPlan(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.clearBrowserCache');
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('money-lasts')).toBeVisible();
});

test('a decision is kept, ticked off, taken back and asked about later', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-10T12:00:00'));
  await startPlan(page, { savings: '500', pension: '1000' });
  const step = page.getByTestId('next-step');
  await expect(step).toContainText('more in your buffer');
  await step.getByRole('button', { name: 'I will save for this' }).click();
  await expect(step).not.toContainText('more in your buffer');
  const buffer = page.getByRole('checkbox', { name: /Build a buffer of €1,900/ });
  await expect(buffer).not.toBeChecked();
  await expect(page.getByText('€500 so far, about 3 months to go')).toBeVisible();
  await buffer.check();
  await expect(page.getByText('All done. Well done!')).toBeVisible();
  await buffer.uncheck();

  await page.getByRole('button', { name: /^Remove: Build a buffer/ }).click();
  await expect(step).toContainText('more in your buffer');
  const removed = page.getByRole('listitem').filter({ hasText: 'Removed.' });
  await removed.getByRole('button', { name: 'Undo' }).click();
  await expect(buffer).toBeVisible();

  await expectNoSidewaysScroll(page);
  const { violations } = await new AxeBuilder({ page })
    // A message that is still fading in has no steady contrast to measure.
    .exclude('[data-sonner-toaster]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);

  await page.clock.setFixedTime(new Date('2027-06-10T12:00:00'));
  await page.reload();
  await expect(step).toContainText('Time for a check-in');
  await step.getByRole('button').click();
  await expect(page.getByText('Did it work out?')).toBeVisible();
  await expect(page.getByRole('combobox', { name: /^Build a buffer/ })).toHaveValue('planned');
  await page.getByLabel('Cash and current accounts').fill('2000');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(buffer).toBeChecked();
});

test('a change taken into the plan can be taken out again', async ({ page }) => {
  await startPlan(page, { pension: '1000' });
  const before = await savedPlan(page);
  await openTab(page, 'What if');
  await page.getByRole('slider').first().fill('-100');
  await page.getByRole('button', { name: 'Keep in my plan' }).click();
  const remove = page.getByRole('button', { name: 'Remove: Spend €100 less a month' });
  await expect(remove).toBeVisible();
  expect(await savedPlan(page)).not.toEqual(before);
  await remove.click();
  await expect(remove).toHaveCount(0);
  expect(await savedPlan(page)).toEqual(before);
});

test('the reminder is a calendar file that says nothing about money owned', async ({ page }) => {
  await startPlan(page, { savings: '54321' });
  await page.getByRole('button', { name: 'Menu' }).click();
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Remind me to check in/ }).click(),
  ]);
  expect(file.suggestedFilename()).toBe('money-check-in.ics');
  const text = readFileSync(await file.path(), 'utf8');
  expect(text).toContain('RRULE:FREQ=MONTHLY;INTERVAL=6');
  expect(text).not.toMatch(/54321|2400|1900|#/);
});

test('on a phone the result stays within three screens (U7)', async ({ page }) => {
  test.skip(!isPhone(page), 'phone layout');
  await startPlan(page);
  await page.getByRole('button', { name: 'Got it' }).click();
  const screens = await page.evaluate(() => {
    const main = document.querySelector('main')!;
    return main.scrollHeight / main.clientHeight;
  });
  expect(screens).toBeLessThanOrEqual(3);
});

test('a plan that rests on a job nobody has yet says so', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-10T12:00:00'));
  await startPlan(page, { pay: '0', spending: '1500', savings: '9000', pension: '1200' });
  await expect(page.getByTestId('money-lasts')).toHaveText('5 months');
  await expect(page.getByTestId('next-step')).toContainText('Look for benefits and a job');
  await page.getByRole('button', { name: 'See what a job changes' }).click();
  await page.getByRole('slider', { name: 'Pay from a new job' }).fill('2500');
  await expect(page.getByTestId('what-if-lasts')).toHaveText('past 95');
  await page.getByRole('button', { name: 'Keep in my plan' }).click();

  await expect(page.getByText('If it works out')).toBeVisible();
  await expect(page.getByTestId('as-things-are')).toContainText('money lasts 5 months');
  await expect(page.getByText('On track')).toHaveCount(0);
  await expect(page.getByTestId('next-step')).toContainText('Do what you decided');

  await page.getByRole('checkbox', { name: /Find a job/ }).check();
  await expect(page.getByTestId('as-things-are')).toHaveCount(0);
});

for (const [answer, typed, spending, listed] of [
  ['Not yet', undefined, 1800, true],
  ['Yes, done', undefined, 1800, true],
  ['I changed my mind', undefined, 1900, false],
  ['Not yet', '2000', 1900, true],
  ['Yes, done', '1850', 1850, true],
] as const) {
  test(`check-in, spending €100 less: "${answer}"${typed ? `, now ${typed}` : ''}`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'phone-chromium', 'the same rules in every browser');
    await page.clock.setFixedTime(new Date('2026-12-10T12:00:00'));
    await startPlan(page, { pension: '1000' });
    await openTab(page, 'What if');
    await page.getByRole('slider', { name: 'Everyday spending' }).fill('-100');
    await page.getByRole('button', { name: 'Keep in my plan' }).click();
    await expect(page.getByTestId('money-lasts')).toBeVisible();
    await page.clock.setFixedTime(new Date('2027-08-10T12:00:00'));
    await page.reload();
    await page.goto('./#/plan/balances');
    const now = page.getByLabel('Living costs, a month');
    await expect(now).toHaveValue('1900');
    await page.getByLabel('Spend €100 less a month').selectOption({ label: answer });
    if (typed) await now.fill(typed);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect((await savedPlan(page)).expenses[0].amount).toBe(spending);
    await page.goto('./#/');
    await expect(page.getByText('Spend €100 less a month')).toHaveCount(listed ? 1 : 0);
  });
}

const savedLife = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('flt-state') ?? '{}').state?.life);

test('a big decision is tried, added, moved, compared and taken back (W19)', async ({ page }) => {
  await startPlan(page, { pension: '1100', savings: '30000' });
  const plan = await savedPlan(page);
  const before = await page.getByTestId('money-lasts').innerText();
  await page.getByRole('button', { name: 'Have a child' }).click();
  await expect(page.getByTestId('life-impact')).toContainText(/less/);
  expect((await savedLife(page)).paths).toEqual([[]]);
  await page.getByRole('button', { name: 'Add to my life' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByTestId('money-lasts')).not.toHaveText(before);
  await expect(page.getByTestId('life-decisions')).toContainText('Age 41');

  await page
    .getByTestId('life-decisions')
    .getByRole('button', { name: /Have a child/ })
    .click();
  await page.getByRole('slider', { name: 'Your age then' }).fill('45');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByTestId('life-decisions')).toContainText('Age 45');
  await page.reload();
  await expect(page.getByTestId('life-decisions')).toContainText('Age 45');

  await page.getByRole('button', { name: 'Compare with another path' }).click();
  await page.getByRole('button', { name: 'Without “Have a child”' }).click();
  await expect(page.getByTestId('compare')).toContainText('Have a child, 45');
  await page.getByRole('button', { name: 'Keep only B' }).click();
  await expect(page.getByTestId('money-lasts')).toHaveText(before);
  await expect.poll(async () => (await savedLife(page)).paths).toEqual([[]]);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: 'Compare the two paths' })).toBeVisible();
  // Decisions are laid over the numbers and never written into them.
  expect(await savedPlan(page)).toEqual(plan);
});

test('a test of bad luck shows its effect and never changes the result', async ({ page }) => {
  await startPlan(page, { pension: '1000' });
  const before = await page.getByTestId('money-lasts').innerText();
  await page.goto('./#/life/new/job/45');
  await expect(page.getByRole('slider', { name: 'Your age then' })).toHaveValue('45');
  await page.getByRole('button', { name: 'Add this test' }).click();
  await expect(page.getByTestId('life-tests')).toContainText('Lose my job');
  await expect(page.getByTestId('life-tests')).toContainText(/less|Short for/);
  await expect(page.getByTestId('money-lasts')).toHaveText(before);
});

test('a decision can be added at the age picked in the chart', async ({ page }) => {
  await startPlan(page, { pension: '1000' });
  await page.getByRole('slider', { name: 'Look at age' }).fill('120');
  await page.getByRole('button', { name: 'Add a big decision at 50' }).click();
  await page.getByRole('button', { name: 'Pay a big one-time cost' }).click();
  await page.getByRole('button', { name: 'Add to my life' }).click();
  await expect(page.getByTestId('life-decisions')).toContainText('Age 50');
  await expect(page.getByTestId('life-strip')).toBeVisible();
});

test('decisions of an example can be changed, and nothing is saved', async ({ page }) => {
  await page.goto('./');
  const list = page.getByTestId('life-decisions');
  await list.getByRole('button', { name: /Buy a home/ }).click();
  await page.getByRole('button', { name: 'Remove' }).click();
  await expect(list).not.toContainText('Buy a home');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(list).toContainText('Buy a home');
  expect((await savedPlan(page)) ?? null).toBeNull();
  await startPlan(page, { pension: '1000' });
  expect((await savedLife(page)).paths).toEqual([[]]);
});

test('at a check-in, a decision whose age has come becomes part of the plan', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-05-25T12:00:00'));
  await startPlan(page, { pension: '1000' });
  await page.goto('./#/life/new/child/41');
  await page.getByRole('button', { name: 'Add to my life' }).click();
  await page.clock.setFixedTime(new Date('2027-06-10T12:00:00'));
  await page.reload();
  await page.goto('./#/plan/balances');
  await expect(page.getByLabel('Child, a month')).toHaveValue('500');
  await page.getByLabel('Child, a month').fill('450');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(async () => (await savedLife(page)).paths).toEqual([[]]);
  expect((await savedPlan(page)).expenses.at(-1)).toMatchObject({ label: 'Child', amount: 450 });
});

test('a form asks for little, and keeps the rest at hand', async ({ page }) => {
  await startPlan(page, { pension: '1000' });
  await page.goto('./#/plan/expenses/new');
  await expect(page.getByLabel('Name')).toBeVisible();
  await expect(page.getByLabel('Stops at age')).toBeHidden();
  await page.getByLabel('Name').fill('Course');
  await page.getByRole('textbox', { name: /^Amount/ }).fill('50');
  await openDetails(page, 'More options');
  await page.getByLabel('Stops at age').fill('45');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('link', { name: /Course/ }).click();
  await expect(page.getByLabel('Stops at age')).toBeVisible();
  await page.goto('./#/plan/incomes/new-pension');
  await expect(page.getByRole('dialog', { name: 'Add state pension' })).toBeVisible();
});

test('a home that cannot be paid for says so, and offers what works (W25)', async ({ page }) => {
  await startPlan(page, {
    birth: '1992-04-10',
    pay: '2300',
    spending: '1950',
    savings: '15000',
    pension: '1200',
  });
  await page.getByRole('button', { name: 'Buy a home' }).click();
  const fit = page.getByTestId('fit');
  // The form starts at an age that works.
  await expect(page.getByTestId('loan')).toContainText('80% of the price');
  await expect(fit).toHaveCount(0);
  await page.getByRole('slider', { name: 'Your age then' }).fill('37');
  await expect(fit).toContainText(/At 37 about €[\d,]+ is missing at once\. From \d+/);
  await expect(page.getByTestId('life-impact')).toContainText('Not enough money at 37');
  await page.getByRole('button', { name: 'Add to my life' }).click();
  await expect(page.getByTestId('money-lasts')).toContainText('at age 37');
  await expect(page.getByTestId('next-step')).toContainText('“Buy a home” does not fit yet');
  await page.getByRole('button', { name: 'Change this decision' }).click();
  await page.getByRole('button', { name: /^Try at \d+/ }).click();
  await expect(fit).toHaveCount(0);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByTestId('next-step')).not.toContainText('does not fit yet');
});

test('the first phone screen shows the answer, the decisions and the line (W27)', async ({
  page,
}) => {
  test.skip(!isPhone(page), 'The desktop shows everything at once');
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('./');
  await expect(page.getByTestId('money-lasts')).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('life-strip')).toBeVisible();
  const bar = (await page.getByRole('button', { name: 'Start my plan' }).boundingBox())!;
  const strip = (await page.getByTestId('life-strip').boundingBox())!;
  const chart = (await page.getByRole('img', { name: /^Line chart/ }).boundingBox())!;
  expect(strip.y + strip.height).toBeLessThan(bar.y);
  expect(bar.y - chart.y).toBeGreaterThan(chart.height / 2);
});
