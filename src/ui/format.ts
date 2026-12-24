const euros = new Intl.NumberFormat('en-IE', {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 0,
});

export const money = (n: number) => euros.format(Math.round(n) || 0);

/** Far-off amounts are estimates; exact euros would promise a precision nobody has. */
export function roughMoney(n: number, digits = 2): string {
  const size = Math.abs(n) < 1 ? 0 : Math.floor(Math.log10(Math.abs(n)));
  const step = Math.max(10, 10 ** (size + 1 - digits));
  return money(Math.round(n / step) * step);
}

export function shortMoney(n: number): string {
  const sign = n < 0 ? '−' : '';
  const abs = Math.abs(n);
  const trim = (x: number) => String(Number(x.toFixed(1)));
  if (abs >= 999_950) return `${sign}€${trim(abs / 1e6)}M`;
  if (abs >= 1000) return `${sign}€${trim(abs / 1000)}K`;
  return `${sign}€${Math.round(abs)}`;
}

export const percent = (rate: number) => `${Number((rate * 100).toFixed(2))}%`;

export const years = (ageMonths: number) => Math.floor(ageMonths / 12);

export function duration(months: number): string {
  const y = Math.floor(months / 12);
  const m = months % 12;
  const part = (n: number, unit: string) => (n ? `${n} ${unit}${n === 1 ? '' : 's'}` : '');
  return [part(y, 'year'), part(m, 'month')].filter(Boolean).join(' ') || 'less than a month';
}

export function monthName(yearMonth: string): string {
  const [y, m] = yearMonth.split('-').map(Number);
  return new Intl.DateTimeFormat('en-IE', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(Date.UTC(y!, m! - 1, 1));
}

/**
 * Reads a number typed with a comma or a point. In money, one separator
 * followed by exactly three digits groups thousands ("1.200" is 1200), because
 * nobody types tenths of a cent.
 */
export function parseNumber(input: string, isMoney = false): number | null {
  let s = input.replace(/[\s\u00a0€%']/g, '').replace('−', '-');
  if (!/^-?[\d.,]*\d[\d.,]*$/.test(s)) return null;
  const separators = s.match(/[.,]/g) ?? [];
  const last = separators.at(-1);
  if (last) {
    const decimals = s.length - s.lastIndexOf(last) - 1;
    const mixed = new Set(separators).size > 1;
    const repeated = separators.filter((c) => c === last).length > 1;
    const grouping = repeated || (!mixed && isMoney && decimals === 3);
    if (grouping) {
      if (!/^-?\d{1,3}([.,]\d{3})+$/.test(s)) return null;
      s = s.replace(/[.,]/g, '');
    } else {
      const cut = s.lastIndexOf(last);
      s = `${s.slice(0, cut).replace(/[.,]/g, '')}.${s.slice(cut + 1)}`;
    }
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
