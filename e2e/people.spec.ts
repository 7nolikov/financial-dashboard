import { expect, test } from '@playwright/test';
import { PEOPLE } from '../tests/people/people';
import { expectNoSidewaysScroll } from './helpers';

/**
 * The fifty people of tests/people use the real app on a small phone: each reads the
 * result, follows the first step and must not end up worse. In groups, to run in parallel.
 */
const GROUP = 10;
const agesIn = (text: string) => Number(/\d+/.exec(text)![0]) + (text.includes('past') ? 1 : 0);

for (let from = 0; from < PEOPLE.length; from += GROUP) {
  test(`people ${from + 1} to ${from + GROUP} can follow their first step (W6)`, async ({
    browser,
  }, info) => {
    test.skip(info.project.name !== 'phone-chromium', 'one browser is enough for the wording');
    test.setTimeout(60_000);
    for (const { who, plan } of PEOPLE.slice(from, from + GROUP)) {
      await test.step(who, async () => {
        const context = await browser.newContext({
          viewport: { width: 360, height: 640 },
          serviceWorkers: 'block',
        });
        const page = await context.newPage();
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await page.clock.setFixedTime(new Date('2026-12-10T12:00:00'));
        await page.addInitScript((p) => {
          if (!localStorage.getItem('flt-state'))
            localStorage.setItem('flt-state', JSON.stringify({ version: 2, state: { plan: p } }));
        }, plan);
        await page.goto(info.project.use.baseURL!);
        const step = page.getByTestId('next-step');
        await expect(step, who).toBeVisible();
        await expectNoSidewaysScroll(page);

        const known = (await page.getByTestId('money-lasts').count()) > 0;
        const before = known ? agesIn(await page.getByTestId('money-lasts').innerText()) : 0;
        await step.getByRole('button').click();
        const after = page.getByTestId('what-if-lasts');
        await expect(after.or(page.getByRole('dialog')).first(), who).toBeVisible();
        await expectNoSidewaysScroll(page);
        if (await after.count()) {
          expect(agesIn(await after.innerText()), who).toBeGreaterThanOrEqual(before);
        }
        expect(errors, who).toEqual([]);
        await context.close();
      });
    }
  });
}
