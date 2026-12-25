import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { dice, randomPath, randomPlan } from '../tests/random/lives';
import { allScreens, expectNoSidewaysScroll, isPhone, startPlan } from './helpers';

/** The completed state of ADR-0012, as far as a browser can check it. */

const open = async (page: Page, seed: number) => {
  const plan = randomPlan(seed);
  const life = { paths: [randomPath(seed, plan)], at: 0, tests: [] };
  await page.addInitScript(
    (state) => {
      // Going back can end on an empty page, which has no storage.
      if (location.protocol === 'about:') return;
      if (!localStorage.getItem('flt-state')) localStorage.setItem('flt-state', state);
    },
    JSON.stringify({ state: { plan, life }, version: 2 }),
  );
  await page.goto('./');
};

for (const seed of [1, 2, 3, 4, 5, 6]) {
  test(`eighty random presses never break the app, life ${seed} (Q4)`, async ({
    page,
    browserName,
  }) => {
    test.skip(seed > 2 && browserName !== 'chromium', 'Two lives are enough in the other browsers');
    test.setTimeout(90_000);
    const problems: string[] = [];
    page.on('pageerror', (e) => problems.push(e.message));
    page.on('console', (m) => {
      // Safari does not know this key, which is there for the keyboard on Android (M6).
      if (m.type() === 'error' && !/"interactive-widget" not recognized/.test(m.text()))
        problems.push(m.text());
    });
    page.on('dialog', (d) => void d.dismiss());
    await open(page, seed);
    const d = dice(seed + 900);
    const done: string[] = [];
    for (let i = 0; i < 80; i++) {
      // Counted again until there is something: a view may just be opening or closing.
      const find = async () => {
        const top = (await page.getByRole('dialog').count()) ? '[role=dialog]' : 'body';
        const things = page.locator(
          ['button:enabled', 'a[href^="#"]', 'summary', 'input:not([type=file])', 'select']
            .map((x) => `${top} ${x}:visible`)
            .join(', '),
        );
        return { things, count: await things.count() };
      };
      let { things, count } = await find();
      await expect
        .poll(async () => ({ things, count } = await find()).count, {
          message: `nothing to press after ${done.slice(-8).join(' > ')}`,
        })
        .toBeGreaterThan(0);
      const thing = things.nth(d.pick(0, count - 1));
      const what = await thing
        .evaluate(
          (el) => ({
            tag: el.tagName,
            type: el.getAttribute('type'),
            name: (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40),
          }),
          undefined,
          { timeout: 2000 },
        )
        .catch(() => null);
      // It went away with a view that was just closing.
      if (!what) continue;
      done.push(`${what.tag} ${what.name}`);
      // Sharing leaves the app, which is not what this is about.
      if (/share|copy|WhatsApp|e-?mail|download|file|image|calendar/i.test(what.name)) continue;
      const act = async () => {
        if (what.tag === 'SELECT') return thing.selectOption({ index: 0 }, { timeout: 2000 });
        if (what.type === 'range')
          return thing.press(d.one(['End', 'Home', 'ArrowRight']), { timeout: 2000 });
        if (what.tag === 'INPUT' && what.type !== 'checkbox' && what.type !== 'radio')
          return thing.fill(
            what.type === 'date' ? '1980-01-01' : d.one(['', '0', '55', '1.200,50', 'abc']),
            { timeout: 2000 },
          );
        return thing.click({ timeout: 2000 });
      };
      // Something that was just covered or replaced is not a defect.
      await act().catch(() => undefined);
      // Not `goBack`: in WebKit it waits for a page load that a change of screen never causes.
      if (d.chance(0.08)) {
        await page.evaluate(() => history.back()).catch(() => undefined);
        await page.waitForTimeout(200);
      }
      if (!page.url().includes('/financial-dashboard/')) await page.goto('./');
      // A screen may load for a moment, but never stays empty.
      await expect
        .poll(async () => (await page.locator('body').innerText()).length, {
          message: done.slice(-5).join(' > '),
        })
        .toBeGreaterThan(80);
      const text = await page.locator('body').innerText();
      expect(text, done.slice(-5).join(' > ')).not.toMatch(/NaN|undefined|Infinity|\[object|€-/);
    }
    await expectNoSidewaysScroll(page);
    expect(done.length, 'most presses found something').toBeGreaterThan(60);
    expect(problems, done.slice(-8).join(' > ')).toEqual([]);
  });
}

test('fast on a slow phone and network (Q5)', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium' || !isPhone(page), 'Only Chromium can be slowed down');
  test.setTimeout(60_000);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
  await page.goto('./');
  await expect(page.getByRole('img', { name: /^Line chart/ })).toBeVisible();
  const lcp = await page.evaluate(
    () =>
      new Promise<number>((done) => {
        new PerformanceObserver((l) => done(l.getEntries().at(-1)!.startTime)).observe({
          type: 'largest-contentful-paint',
          buffered: true,
        });
      }),
  );
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
  });
  await startPlan(page, { savings: '15000', pension: '1200' });
  await page.goto('./#/life/new/home');
  const slider = page.getByRole('slider', { name: 'Your age then' });
  await expect(slider).toBeVisible();
  await page.waitForTimeout(1000);
  /** From a step of the slider until the next frame is on the screen. */
  const steps = await slider.evaluate(async (el: HTMLInputElement) => {
    const frame = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    const times: number[] = [];
    for (let i = 0; i < 12; i++) {
      const start = performance.now();
      set.call(el, String(Number(el.value) + 1));
      el.dispatchEvent(new Event('input', { bubbles: true }));
      await frame();
      times.push(performance.now() - start);
      await new Promise((done) => setTimeout(done, 100));
    }
    return times.sort((a, b) => a - b);
  });
  const worst = Math.round(steps.at(-1)!);
  expect(await slider.inputValue()).not.toBe('37');
  console.log(`largest paint ${Math.round(lcp)} ms, slowest slider step ${worst} ms`);
  expect(lcp).toBeLessThan(2500);
  expect(worst).toBeLessThanOrEqual(200);
});

test('every sentence is short and plain (Q6)', async ({ page }) => {
  test.skip(!isPhone(page), 'The words are the same on every screen size');
  test.setTimeout(60_000);
  await startPlan(page, { savings: '15000', pension: '1200' });
  const long: string[] = [];
  const jargon: string[] = [];
  let sentences = 0;
  let words = 0;
  for (const screen of [...allScreens, '#/start/0', '#/start/3', '#/start/5']) {
    await page.goto(`./${screen}`);
    await page.waitForTimeout(150);
    const parts = await page.evaluate(() => {
      document.querySelectorAll('details').forEach((d) => (d.open = true));
      return [...document.querySelectorAll('p, li, label')]
        .filter((el) => !el.querySelector('p, li, label'))
        .map((el) => el.textContent ?? '');
    });
    for (const text of parts)
      for (const sentence of text.split(/(?<=[.?!:])\s+/)) {
        const count = sentence.split(/\s+/).filter((w) => /\w/.test(w)).length;
        if (count < 3) continue;
        sentences++;
        words += count;
        if (count > 25) long.push(`${screen} (${count}) ${sentence}`);
        if (JARGON.test(sentence)) jargon.push(`${screen} ${sentence}`);
      }
  }
  expect([...new Set(long)]).toEqual([]);
  expect([...new Set(jargon)]).toEqual([]);
  expect(sentences).toBeGreaterThan(100);
  expect(words / sentences).toBeLessThan(15);
});

const JARGON =
  /\b(nominal|FIRE|drawdown|liquidity|amorti[sz]|portfolio|asset allocation|volatility|net present|annuity|equity|decumulation|basis points?|yield|CAGR|solvency|scenario|projection)\b/i;

test('a decision can be made with the keyboard alone (Q7)', async ({ page, browserName }) => {
  test.skip(isPhone(page) || browserName === 'webkit', 'Keyboards belong to the desktop');
  await startPlan(page, { savings: '30000', pension: '1200' });
  /** Presses Tab until something with this name has the focus, and checks that it can be seen. */
  const tabTo = async (name: RegExp) => {
    for (let i = 0; i < 80; i++) {
      await page.keyboard.press('Tab');
      const found = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        const label = (el as HTMLInputElement).labels?.[0]?.textContent;
        const style = getComputedStyle(el);
        const ring = style.outlineStyle !== 'none' || style.boxShadow !== 'none';
        return {
          name: (el.getAttribute('aria-label') ?? label ?? el.textContent ?? '').trim(),
          ring,
        };
      });
      if (!name.test(found.name)) continue;
      expect(found.ring, `the focus on ${found.name} cannot be seen`).toBe(true);
      return;
    }
    throw new Error(`Tab never reaches ${name}`);
  };
  await tabTo(/^Have a child$/);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await tabTo(/^Your age then$/);
  const before = await page.getByRole('slider', { name: 'Your age then' }).inputValue();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('slider', { name: 'Your age then' })).not.toHaveValue(before);
  await tabTo(/^Add to my life$/);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByTestId('life-decisions')).toContainText('Have a child');
  // Escape closes a view, and the focus is not lost.
  // Firefox also stops at the scrolling area, whose text holds every name on the page.
  await tabTo(/^Have a child/);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('works while the browser blocks or has no room for storage (Q10)', async ({ page }) => {
  for (const kind of ['full', 'blocked'] as const) {
    await page.addInitScript((how) => {
      const fail = () => {
        throw new DOMException('No', how === 'full' ? 'QuotaExceededError' : 'SecurityError');
      };
      if (how === 'full') Storage.prototype.setItem = fail;
      else Object.defineProperty(window, 'localStorage', { get: fail });
    }, kind);
    await startPlan(page, { savings: '15000', pension: '1200' });
    await expect(page.getByText(/is not saving your changes/).first()).toBeVisible();
    await page.getByRole('button', { name: 'Have a child' }).click();
    await page.getByRole('button', { name: 'Add to my life' }).click();
    await expect(page.getByTestId('life-decisions')).toContainText('Have a child');
    await page.goto('./#/menu');
    await expect(page.getByRole('dialog')).toContainText('Save a copy');
    await page.goto('about:blank');
  }
});

test('a tab left open during an update still opens every screen (Q10)', async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  // The files of the old version are gone, until the page itself is loaded again.
  let old = true;
  await page.route(/assets\/WhatIf-.*\.js$/, (route) =>
    old ? route.fulfill({ status: 404 }) : route.continue(),
  );
  await startPlan(page, { savings: '15000', pension: '1200' });
  let loads = 0;
  page.on('request', (r) => {
    if (r.resourceType() !== 'document') return;
    old = false;
    loads++;
  });
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'What if' })
    .click();
  await expect(page.getByRole('slider').first()).toBeVisible();
  await expect(page).toHaveURL(/#\/what-if$/);
  expect(loads).toBe(1);
  await context.close();
});

test('a screen that never loads says so and offers a way out (Q10)', async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  await page.route(/assets\/WhatIf-.*\.js$/, (route) => route.fulfill({ status: 404 }));
  await startPlan(page, { savings: '15000', pension: '1200' });
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'What if' })
    .click();
  await expect(page.getByRole('heading', { name: 'Something went wrong' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save my data' })).toBeVisible();
  await context.close();
});

test('the page about buying a home can be read by everyone and leads to the app (Q12)', async ({
  page,
}) => {
  await page.goto('./can-i-buy-a-home.html');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Can I buy a home?');
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
  await page.getByRole('link', { name: 'Try it with my numbers' }).click();
  await expect(page.getByRole('button', { name: 'Start my plan' })).toBeVisible();
});
