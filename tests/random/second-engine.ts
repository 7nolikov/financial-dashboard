import type { Plan } from '../../src/engine';

/**
 * The rules of ADR-0003 worked out a second time, from the text of the record and not from the
 * engine. It is slow and plain on purpose: one ledger, one posting at a time, no shared code.
 * Where the two differ, one of them does not follow the record.
 */
export type Month = { cash: number; free: number; locked: number; debt: number; home: number };

export function secondEngine(p: Plan): Month[] {
  const [by, bm] = p.birthDate.split('-').map(Number) as [number, number];
  const [ay, am] = p.asOf.split('-').map(Number) as [number, number];
  const born = by * 12 + bm;
  const now = ay * 12 + am;
  /** Something planned at an age someone already has happens at once. */
  const happens = (atAge: number, month: number) => {
    const birthday = born + atAge * 12;
    if (birthday >= now) return month === birthday;
    return month === now && Math.floor((now - born) / 12) === atAge;
  };
  const reached = (atAge: number, month: number) => month >= born + atAge * 12;
  const yearly = (rate: number) => (1 + rate) ** (1 / 12);

  let cash = p.cash;
  const funds = p.investments.map((i) => ({ rule: i, worth: i.balance }));
  let price = 1;
  let worth = p.home?.value ?? 0;
  /** An age that is over: a loan was taken and a home bought before today (ADR-0012). */
  const past = (a: number | undefined) =>
    a !== undefined && born + a * 12 < now && Math.floor((now - born) / 12) !== a;
  const loans = p.debts.map((d) => {
    const open = d.startAge === undefined || past(d.startAge);
    return { rule: d, open, owed: open ? d.balance : 0, pay: d.payment };
  });
  let mine =
    p.home !== undefined &&
    (p.home.buyAge === undefined || past(p.home.buyAge)) &&
    !past(p.home.sellAge);
  let gone = past(p.home?.sellAge);

  const out: Month[] = [];
  for (let month = now; month < Math.max(now + 1, born + p.planningAge * 12); month++) {
    price *= yearly(p.inflation);
    // 1. Growth. What is missing rises with prices.
    for (const f of funds) f.worth *= yearly(f.rule.rate);
    cash *= cash > 0 ? yearly(p.cashRate) : yearly(p.inflation);
    worth *= yearly(p.home?.growth ?? p.inflation);

    // 2 and 3. Income, spending and payments.
    for (const [sign, flows] of [
      [1, p.incomes],
      [-1, p.expenses],
    ] as const) {
      for (const f of flows) {
        if ('kind' in f && f.kind === 'employment' && reached(p.retirementAge, month)) continue;
        let due: boolean;
        if (f.frequency === 'once') due = happens(f.fromAge!, month);
        else {
          const started = f.fromAge === undefined || reached(f.fromAge, month);
          const ended = f.toAge !== undefined && reached(f.toAge, month);
          const first = Math.max(now, f.fromAge === undefined ? now : born + f.fromAge * 12);
          due = started && !ended && (f.frequency === 'monthly' || (month - first + 1) % 12 === 0);
        }
        if (due) cash += sign * f.amount * (f.fixed ? 1 : price);
      }
    }
    for (const l of loans) {
      if (!l.open) continue;
      l.owed += (l.owed * l.rule.rate) / 12;
      const paid = Math.min(l.pay, l.owed);
      l.owed -= paid;
      cash -= paid;
    }

    // 4. Loans that start, a home bought or sold.
    for (const l of loans) {
      if (l.open || l.rule.startAge === undefined || !happens(l.rule.startAge, month)) continue;
      l.open = true;
      l.owed = l.rule.balance * price;
      l.pay = l.rule.payment * price;
      cash += l.owed;
    }
    if (p.home?.buyAge !== undefined && !mine && !gone && happens(p.home.buyAge, month)) {
      mine = true;
      cash -= worth;
    }
    if (p.home?.sellAge !== undefined && mine && happens(p.home.sellAge, month)) {
      const loan = loans.find((l) => l.rule.id === p.home!.debtId);
      const repaid = Math.min(loan?.owed ?? 0, worth);
      if (loan) loan.owed -= repaid;
      cash += worth - repaid;
      mine = false;
      gone = true;
    }

    // 5. Saving, only from cash that is there.
    const wishes = funds.map(({ rule }) =>
      reached(rule.contributeFromAge ?? 0, month) &&
      !reached(rule.contributeToAge ?? p.retirementAge, month)
        ? rule.contribution * price
        : 0,
    );
    const wished = wishes.reduce((a, b) => a + b, 0);
    const saved = Math.max(0, Math.min(cash, wished));
    if (wished > 0) funds.forEach((f, i) => (f.worth += (wishes[i]! / wished) * saved));
    cash -= saved;

    // 6. A deficit is covered from open investments, in proportion.
    const open = funds.filter(
      ({ rule }) => rule.availableFromAge === undefined || reached(rule.availableFromAge, month),
    );
    const total = open.reduce((s, f) => s + f.worth, 0);
    const sold = Math.max(0, Math.min(-cash, total));
    if (sold > 0) for (const f of open) f.worth -= (f.worth / total) * sold;
    cash += sold;

    const usable = (f: (typeof funds)[number]) =>
      f.rule.availableFromAge === undefined || reached(f.rule.availableFromAge, month + 1);
    out.push({
      cash,
      free: funds.filter(usable).reduce((s, f) => s + f.worth, 0),
      locked: funds.filter((f) => !usable(f)).reduce((s, f) => s + f.worth, 0),
      debt: loans.reduce((s, l) => s + l.owed, 0),
      home: mine ? worth : 0,
    });
  }
  return out;
}
