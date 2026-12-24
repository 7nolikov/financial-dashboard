import { expect, test, type Locator, type Page } from '@playwright/test';
import { evaluate, type Plan } from '../src/engine';
import { PEOPLE } from '../tests/people/people';
import { expectNoSidewaysScroll, savedPlan } from './helpers';
import { enterPlan } from './journey';

/**
 * The fifty people of tests/people go through the whole app on a small phone (W6, W8):
 * type in their lives, follow every step, come back after eight months, and move to a new
 * phone with a file. In groups, to run in parallel.
 */
const GROUP = 5;
const DONE = [
  'Do what you decided',
  'You are on track',
  'You have room',
  'You did what is reasonable',
];
const FORMS = ['Add what you spend'];

/** The answer as shown, and the month it stands for: a duration and an age compare by month. */
const answer = async (at: Locator) => ({
  text: (await at.innerText()).replace('past age', 'past'),
  until: Number(await at.getAttribute('data-until')),
});
/** The same advice with another amount is still the same advice. */
const wording = (title: string) => title.replace(/[\d,.]+/g, '#');

async function followSteps(page: Page): Promise<string[]> {
  const step = page.getByTestId('next-step');
  const titles: string[] = [];
  for (let i = 0; i < 12; i++) {
    const title = await step.getByRole('heading').innerText();
    titles.push(title);
    const said = titles.map(wording);
    expect(new Set(said).size, `repeats itself: ${titles.join(' > ')}`).toBe(said.length);
    if (DONE.includes(title)) return titles;

    const before = (await page.getByTestId('money-lasts').count())
      ? await answer(page.getByTestId('money-lasts'))
      : { text: '', until: 0 };
    const later = step.getByRole('button', { name: 'I will find out later' });
    await ((await later.count()) ? later : step.getByRole('button')).click();
    if (FORMS.includes(title)) {
      await expect(page.getByRole('dialog')).toBeVisible();
      return titles;
    }
    const after = page.getByTestId('what-if-lasts');
    const next = step.getByRole('heading').filter({ hasNotText: title });
    await expect(after.or(next).first(), `dead button: ${title}`).toBeVisible();
    await expectNoSidewaysScroll(page);
    if (await after.count()) {
      const now = await answer(after);
      expect(now.until, title).toBeGreaterThanOrEqual(before.until);
      // The age can stay the same, but then the screen says what the change does.
      if (now.text === before.text && title !== 'Close the gap') {
        await expect(page.getByTestId('what-if-effect'), `no effect: ${title}`).toBeVisible();
      }
      const keep = page.getByRole('button', { name: 'Keep in my plan' });
      // Nothing is filled in when the change is too large to suggest: this person decides.
      if (!(await keep.isVisible())) return titles;
      await keep.click();
      await expect(step).toBeVisible();
    }
  }
  throw new Error(`never ends: ${titles.join(' > ')}`);
}

for (let from = 0; from < PEOPLE.length; from += GROUP) {
  test(`people ${from + 1} to ${from + GROUP} use the app from start to end (W6, W8)`, async ({
    browser,
  }, info) => {
    test.skip(info.project.name !== 'phone-chromium', 'one browser is enough for the journey');
    test.setTimeout(90_000);
    for (const { who, plan } of PEOPLE.slice(from, from + GROUP)) {
      await test.step(who, async () => {
        const open = async () => {
          const context = await browser.newContext({
            viewport: { width: 360, height: 640 },
            serviceWorkers: 'block',
          });
          const page = await context.newPage();
          page.on('pageerror', (e) => errors.push(e.message));
          await page.clock.setFixedTime(new Date('2026-12-10T12:00:00'));
          await page.goto(info.project.use.baseURL!);
          return page;
        };
        const errors: string[] = [];
        const page = await open();

        const entered = await enterPlan(page, plan);
        const months = (p: Plan) => evaluate(p).expected.results.shortfalls[0]?.startAgeMonths;
        expect(months(entered), who).toBe(months({ ...plan, asOf: entered.asOf }));
        const titles = await followSteps(page);
        await info.attach(who, { body: titles.join(' > ') });

        await page.clock.setFixedTime(new Date('2027-08-10T12:00:00'));
        await page.goto('./#/');
        await page.reload();
        const step = page.getByTestId('next-step');
        await expect(step, who).toContainText('Time for a check-in');
        await step.getByRole('button').click();
        const planned = await savedPlan(page);
        await page.getByRole('button', { name: 'Save', exact: true }).click();
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await expect(step, who).not.toContainText('Time for a check-in');

        // Nothing was changed in the form, so nothing changes in the plan.
        const kept = await savedPlan(page);
        expect([kept.incomes, kept.expenses], who).toEqual([planned.incomes, planned.expenses]);

        await page.goto('./#/menu');
        const [file] = await Promise.all([
          page.waitForEvent('download'),
          page.getByRole('button', { name: /Save a copy/ }).click(),
        ]);
        const phone = await open();
        await phone.clock.setFixedTime(new Date('2027-08-10T12:00:00'));
        await phone.goto('./#/menu');
        await phone.locator('input[type=file]').setInputFiles(await file.path());
        await expect.poll(() => savedPlan(phone), who).toEqual(await savedPlan(page));

        expect(errors, who).toEqual([]);
        await page.context().close();
        await phone.context().close();
      });
    }
  });
}
