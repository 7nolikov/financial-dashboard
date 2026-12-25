# Data design

What a plan contains and where the example figures come from. The calculation rules are in
[ADR-0003](adr/0003-financial-calculation-model.md); the exact types are in `src/engine/types.ts`.

## Plan

| Part        | Contents                                                                        |
| ----------- | ------------------------------------------------------------------------------- |
| Dates       | as-of month, date of birth, retirement age, planning age                        |
| Cash        | balance, interest rate, buffer target                                           |
| Income      | amount, how often, from/to age, type (work, state pension, other), fixed or not |
| Spending    | the same, without a type                                                        |
| Investments | balance, monthly contribution, yearly return, optional age when unlocked        |
| Debts       | balance, rate, monthly payment, optional age when borrowed                      |
| Home        | value, optional growth, buying age, selling age and linked debt                 |

Beside the plan stands `life` (see [ADR-0010](adr/0010-whole-life-and-big-decisions.md)): one or two paths of big
decisions, the path that is shown, and tests of bad luck. A decision has a kind, an age and a few amounts. An amount
that follows the plan, such as the rent that stops, is only stored when someone changes it.

Amounts are after tax, in euros of the as-of month. Rates are yearly fractions. Ages are whole years;
"from" is included and "to" is not.

## Storage

| Key in `localStorage` | Contents                                               |
| --------------------- | ------------------------------------------------------ |
| `flt-state`           | the plan and interface state, format version 2         |
| `flt-state-v1-backup` | the original version 1 data, kept when it was upgraded |
| `flt-state-damaged`   | data that could not be read, kept so nothing is lost   |

Everything from storage, links and files passes through `src/state/validate.ts`, and decisions through `readLife` in
`src/state/life.ts`, on every load. Numbers are
clamped, broken entries are dropped, and a plan without usable dates is refused.

To change the format, raise `STATE_VERSION`, add a migration, and add a fixture of the old format to the
tests.

## Example people

| Figure                  | Used                  | Source                                                                                                                                                                                                                                                 |
| ----------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Average net pay         | €2,500 a month (2025) | [Eurostat, Wages and labour costs](https://ec.europa.eu/eurostat/statistics-explained/index.php/Wages_and_labour_costs): €29,954 a year for an average single worker without children in the EU                                                        |
| Average old-age pension | €1,440 a month (2023) | [Eurostat, Pension expenditure and beneficiaries](https://ec.europa.eu/eurostat/statistics-explained/index.php/Social_protection_statistics_-_pension_expenditure_and_pension_beneficiaries): €17,327 a year per beneficiary in the EU, **before tax** |
| Price rises             | 2% a year             | [European Central Bank target](https://www.ecb.europa.eu/mopo/strategy/pricestab/html/index.en.html)                                                                                                                                                   |

The pay figure was checked on 2026-12-24 against Eurostat's dataset `earn_nt_net` (EU27, single without children, 100%
of the average wage, 2025: €29,953.62). Some news articles quote a different figure for the same year.

All other amounts in `src/state/examples.ts` are round illustrations, not statistics, and the app says so.
Do not adjust an example to make its result more dramatic.

The starting amounts of big decisions are round illustrations too. Fees of 8%, upkeep of 1% a year and a loan at 3.5%
are places to start, because these differ widely between countries. A home starts at €200,000 with €40,000 from savings,
at the first age at which that can be paid for.

There are seven: renter, homeowner, parent, between jobs, costly debts, near retirement and pensioner. They are
chosen so that most people find a life like theirs, not to show a result. Each has a decision ahead. What a description says must follow
from the numbers; `tests/state/examples.test.ts` checks it.
