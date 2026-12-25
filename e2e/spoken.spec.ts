import { expect, test, type Page } from '@playwright/test';
import { isPhone, startPlan } from './helpers';

/**
 * What a screen reader is given (ADR-0012, Q11). A change here is a change for people who
 * listen to the app: read the difference before accepting it with `--update-snapshots`.
 */
test.skip(({ browserName }) => browserName !== 'chromium', 'The same page in every browser');

const decide = async (page: Page, name: string) => {
  await page.getByRole('button', { name }).click();
  await page.getByRole('button', { name: 'Add to my life' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
};

test.beforeEach(async ({ page }) => {
  test.skip(!isPhone(page), 'The phone layout holds everything');
  await page.clock.setFixedTime(new Date('2026-06-15T12:00:00'));
});

test('the first screen', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('img', { name: /^Line chart/ })).toBeVisible();
  await expect(page.locator('body')).toMatchAriaSnapshot({ name: 'first-screen.aria.yml' });
});

test('a plan with a decision, its form, two paths and a check-in', async ({ page }) => {
  await startPlan(page, { savings: '30000', pension: '1200' });
  await decide(page, 'Have a child');
  await expect(page.locator('main')).toMatchAriaSnapshot({ name: 'plan.aria.yml' });
  await page.goto('./#/life/new/home');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('slider').first()).toBeVisible();
  await expect(dialog).toMatchAriaSnapshot({ name: 'home-form.aria.yml' });
  await page.goto('./#/life/compare');
  await page.getByRole('button', { name: 'Without “Have a child”' }).click();
  await expect(page.getByTestId('compare')).toMatchAriaSnapshot({ name: 'compare.aria.yml' });
  await page.goto('./#/what-if');
  await expect(page.getByRole('slider').first()).toBeVisible();
  await expect(page.locator('main')).toMatchAriaSnapshot({ name: 'what-if.aria.yml' });
});
