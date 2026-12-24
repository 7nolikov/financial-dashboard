import { describe, expect, it } from 'vitest';
import { duration, parseNumber, roughMoney, shortMoney } from '../../src/ui/format';

describe('roughMoney', () => {
  it.each([
    [518_489, 2, '€520,000'],
    [1_523_113, 2, '€1,500,000'],
    [-47_472, 2, '-€47,000'],
    [1896.4, 3, '€1,900'],
    [874, 3, '€870'],
    [0, 2, '€0'],
  ])('shows %d with %d digits as %s', (n, digits, text) =>
    expect(roughMoney(n, digits)).toBe(text),
  );
});

describe('parseNumber', () => {
  it.each([
    ['1200', 1200],
    ['1.200', 1200],
    ['1,200', 1200],
    ['1 200,50', 1200.5],
    ['1.200,50', 1200.5],
    ['1,200.50', 1200.5],
    ['1.200.000', 1_200_000],
    ['€ 2,5', 2.5],
    ['0', 0],
  ])('reads money %s as %d', (text, value) => expect(parseNumber(text, true)).toBe(value));

  it('treats a single separator as a decimal mark outside money', () => {
    expect(parseNumber('2,125')).toBe(2.125);
    expect(parseNumber('-1.5')).toBe(-1.5);
  });

  it.each(['', 'abc', '1.2.3', '1,,2', '--5', '1e5', '.'])('refuses "%s"', (text) =>
    expect(parseNumber(text, true)).toBeNull(),
  );
});

it('formats short amounts and durations', () => {
  expect([950, 12_300, 999_999, -1_250_000].map(shortMoney)).toEqual([
    '€950',
    '€12.3K',
    '€1M',
    '−€1.3M',
  ]);
  expect([1, 12, 28].map(duration)).toEqual(['1 month', '1 year', '2 years 4 months']);
});
