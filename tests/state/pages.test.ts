import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { evaluate } from '../../src/engine';
import { answerOf } from '../../src/state/answer';
import { earliestAge, fitOf, shortageText } from '../../src/state/fit';
import { layLife, type Choice } from '../../src/state/life';
import { expense, income, plan } from '../engine/helpers';

/** What a page for search engines says must be what the app works out (Q12). */
describe('can-i-buy-a-home.html', () => {
  const html = readFileSync('public/can-i-buy-a-home.html', 'utf8');
  const text = html
    .replace(/<style>[\s\S]*?<\/style>/, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/ ([.,])/g, '$1');

  const base = plan({
    birthDate: '1996-01-15',
    inflation: 0.02,
    cash: 20_000,
    incomes: [income(2400), income(1300, { kind: 'pension', fromAge: 67 })],
    expenses: [expense(1100), expense(700, { label: 'Rent' })],
  });
  const home = (age: number): Choice => ({
    id: 'home',
    kind: 'home',
    values: { age, price: 200_000, deposit: 40_000, fees: 8 },
  });

  it('has the numbers of its example right', () => {
    expect(shortageText(fitOf(base, [home(32)], home(32))!)).toContain('€22,000');
    expect(text).toContain('At 32, about €22,000 is missing');
    expect(earliestAge(base, [home(32)], home(32))).toBe(36);
    expect(text).toContain('From 36, the money is there');

    const bought = layLife(base, [home(36)]).plan;
    expect(bought.debts[0]).toMatchObject({ balance: 160_000, payment: 801 });
    expect(bought.expenses.find((e) => /Upkeep/.test(e.label))!.amount).toBeCloseTo(166.67, 2);
    // 801 + 167 − 700
    expect(text).toContain('€268 more than before');

    const lasts = (p: typeof base) => answerOf(evaluate(p).expected, 95).text;
    expect(lasts(base)).toBe('age 92');
    expect(lasts(bought)).toBe('past 95');
    expect(text).toContain('lasts until 92 if they keep renting');
    expect(text).toContain('it lasts past 95');
  });

  it('needs no script, can be found, and leads to the app', () => {
    expect(html).not.toContain('<script');
    expect(text.split(' ').length).toBeGreaterThan(250);
    const address = 'https://7nolikov.dev/financial-dashboard/can-i-buy-a-home.html';
    expect(html).toContain(`rel="canonical" href="${address}"`);
    expect(readFileSync('public/sitemap.xml', 'utf8')).toContain(address);
    expect(html).toContain('href="./"');
  });
});
