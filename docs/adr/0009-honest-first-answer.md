# ADR-0009: A first answer that is close to the full one

- Status: Accepted
- Date: 2026-12-24
- Changes: the first questions in [ADR-0004](0004-mobile-first-web-app.md), and point 7 of
  [ADR-0008](0008-clearer-result-and-chart.md) (how the line is drawn)

## Context

A second calculation, written from the text of ADR-0003 only, matched the engine in all 98,070 values for the seven
examples and the fifty invented people. The first questions did not match as well. They ask to include loan payments
in spending, and the plan then paid them for life. They did not ask about benefits, investments or costs that end.
For 54 plans, the answer after five questions was off by five years or more in 16, always too gloomy, and in 10 it
said "falls short" about a life that is covered. Nothing on the screen warned about this.

Smoothing the chart also cut the peak at retirement by more than 3% for eight people. Pay entered for after
retirement was saved and never counted.

## Decision

1. **A sixth question: "Does any of this apply to you?"** Four boxes: a debt, other income, investments or a
   workplace pension, costs that end. Details are asked only for what is ticked. Nothing ticked is a valid answer.
2. **Nothing counts twice.** The loan payment and the ending costs are taken out of the spending entered before.
   More than that spending is refused.
3. **Extra pay once a year** (a bonus, a 13th and 14th salary) is asked beside the monthly pay and is optional.
4. **"First estimate"** stands in the result card, with a link to the plan, until an entry is added.
5. **Say what is left out**, beside the answer: a missing state pension, no new job for someone without one, and a
   home that is not counted as money to spend.
6. **Refuse what would not count.** Pay that starts or runs after retirement is refused, with the type to choose.
   Someone who enters pay cannot also say that they stopped working in the past.
7. **The line is the figures.** Only plans with yearly amounts are smoothed.

### Requirements

| ID  | Requirement                                                                                                                   | Verification                | Status |
| --- | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------- | ------ |
| W16 | For the 54 test plans, the first answer MUST give the wrong verdict at most once and be off by five years at most three times | `tests/state/start.test.ts` | Met    |
| W17 | The chart MUST draw the calculated figures; with yearly amounts it MUST NOT differ by more than one such amount               | `tests/ui/chart.test.ts`    | Met    |

## Alternatives

- **Ask for loans before spending.** Rejected: people know what leaves the account each month, not the split.
- **Ask everything at the start.** Rejected: most people need one or two of these.
- **Only warn that the answer is rough.** Rejected: a warning does not make a wrong answer useful.

## Consequences

- The start is one step longer. Someone to whom nothing applies presses one more button.
- One debt and one investment can be entered at the start. Others are added in the plan.
- A job that is waiting, for example after parental leave, is still not asked at the start.
