# ADR-0008: A result and a chart that say what they mean

- Status: Accepted
- Date: 2026-12-24
- Changes: the limits of "Covered" and "Nearly there" in [ADR-0005](0005-from-answer-to-decision.md), and the
  separate cautious line and range in [ADR-0007](0007-decisions-and-enough.md) (now one sentence)

## Context

The result card, the chart and the examples were checked for the fifty invented people; 47 have spending and so a
result. Seven read "until about age 45" at the age of 45. A 70-year-old whose money ended in two years was "Nearly
there", and "Covered" could turn into 85 with a 5% mistake in spending. In 21 charts debt below zero took at least
half of the height, although nobody would lend that money. In 23 the cautious line lay on top of the main one.
Income paid once a year drew a saw. Of the fifty, 22 found no example like themselves, and two descriptions did not
match their numbers.

## Decision

1. **Time left when it is short.** Money that ends within 24 months is given as a duration, later as an age.
2. **What is missing is a monthly amount.** People can compare it with their pay. It is the average over the first
   year of the shortage, without one-time costs. A shortage
   that ends within 24 months is given as the sum to bridge. Totals over longer times are not shown.
3. **One sentence of uncertainty.** It joins the 5% range and the cautious case, and names the number to check. If
   the two ends are less than six months apart, it says that little changes.
4. **Labels hold up.** "Covered" also needs to survive a 5% mistake. "Nearly there" is not used when money ends
   within five years.
5. **The chart stops at zero.** A shortage is a red zone with the missing amount. Net worth leaves that amount out,
   because it is not a debt.
6. **The cautious case is an area** below the main line, not a second line of equal weight.
7. **One value a year, sharp jumps.** The line joins yearly values, and adds the months around one-time events,
   unlocked pensions and shortages. Figures in words and in the table stay exact.
8. **Important dates stay visible** under the chart: end of work, state pension, money that unlocks, a home.
9. **Seven examples** chosen by situation: with a pensioner, someone between jobs and someone with costly debts. At
   most half have investments. A description says only what the numbers show.

### Requirements

| ID  | Requirement                                                                                       | Verification                   | Status |
| --- | ------------------------------------------------------------------------------------------------- | ------------------------------ | ------ |
| W13 | For all fifty people the chart MUST NOT draw spendable money below zero                           | `tests/ui/chart.test.ts`       | Met    |
| W14 | "Covered" MUST hold with a 5% mistake; "Nearly there" MUST NOT be used within five years of a gap | `tests/people/people.test.ts`  | Met    |
| W15 | Facts in the description of an example MUST follow from its numbers                               | `tests/state/examples.test.ts` | Met    |

## Alternatives

- **Keep the line below zero.** Rejected: it looks like a debt and squeezes the part people can influence.
- **Remove the cautious case from the chart.** Rejected: it shows from when the outcome is uncertain.
- **Choose examples with good results.** Rejected: that would make the app look kinder than it is.

## Consequences

- Labels need the range, so each result costs a few more projections.
- The limits of 24 months, five years and six months are judgements. Sessions with real people (W5) may change them.
- The editor is loaded right after the first screen, which keeps the start within its size budget.
