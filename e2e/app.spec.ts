import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import v1 from '../tests/state/v1-fixture.json' with { type: 'json' };
import { expectNoSidewaysScroll, isPhone, openTab, savedPlan, startPlan } from './helpers';

const seed = (page: Page, content: string) =>
  page.addInitScript((c) => {
    if (!sessionStorage.getItem('seeded')) localStorage.setItem('flt-state', c);
    sessionStorage.setItem('seeded', '1');
  }, content);

const allScreens = [
  '',
  '#/plan',
  '#/what-if',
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
  await page.getByRole('button', { name: 'Self-employed' }).click();
  await expect(page.getByText(/one good season a year/)).toBeVisible();
  await expect(page.getByTestId('money-lasts')).not.toHaveText(before);
  expect((await savedPlan(page)) ?? null).toBeNull();

  for (const screen of ['', '#/plan', '#/what-if', '#/examples']) {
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

test('five answers give a result that fits the first screen (M2, M3)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await startPlan(page);
  await expect(page.getByTestId('money-lasts')).toBeInViewport({ ratio: 1 });
  await expect(page.getByText('This is a rough estimate.')).toBeVisible();
  await expect(page.getByText('No state pension is entered, so it counts as 0.')).toBeVisible();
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
  await expect(page.getByText('From savings each month')).toBeVisible();
  await expect(page.getByText('€500', { exact: true })).toBeVisible();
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
  await page.getByRole('switch', { name: 'Have a child' }).click();
  await expect(page.getByTestId('what-if-lasts')).not.toHaveText('past 95');
  expect(await savedPlan(page)).toEqual(before);

  await page.getByRole('switch', { name: 'Have a child' }).click();
  await page.getByRole('button', { name: 'Put them in my plan' }).click();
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
  await expect(page.getByTestId('money-lasts')).toHaveText('age 40');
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
  for (const screen of [...allScreens, '#/start/5']) {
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
  for (const screen of ['#/plan/incomes/new', '#/plan/debts/new', '#/plan/home', '#/start/5']) {
    await page.goto(`./${screen}`);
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
  for (const screen of [...allScreens, '#/start/5']) {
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
  await page.getByRole('button', { name: '10 years' }).click();
  await page.getByRole('slider', { name: 'Look at age' }).fill('120');
  await expect(page.getByText('Age 50', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Net worth' }).click();
  await expect(page.getByRole('button', { name: 'Net worth' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('both price modes give the same ages; only amounts differ (C1)', async ({ page }) => {
  await startPlan(page, { pension: '1000' });
  const mode = (name: string) => page.getByRole('button', { name });
  const gap = page.getByText(/^€[\d,]+ a month$/);
  await expect(page.getByTestId('money-lasts')).toHaveText(/^age \d+$/);
  const age = await page.getByTestId('money-lasts').innerText();
  await expect(gap).toHaveText('€900 a month');

  await mode('With inflation').click();
  await expect(page.getByTestId('money-lasts')).toHaveText(age);
  await expect(gap).not.toHaveText('€900 a month');
  await page.reload();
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
