# ADR-0006: Advice for people beyond the typical case

- Status: Accepted
- Date: 2026-12-24
- Changes: points 5, 6 and the next-step order of [ADR-0005](0005-from-answer-to-decision.md)

## Context

The first version of the what-if fitted an employee with some savings. A review with other lives found that it
promised an early end of work without lowering the state pension, had nothing to offer someone without a job,
told a poor pensioner to fill a buffer, and claimed that several changes together "can be enough" without
calculating it.

## Decision

1. **Stopping early costs pension.** A state pension that has not started falls by 2.5% for each year work stops
   earlier: one year of a 40-year career. Working longer does not raise it. This is a rough rule, named beside
   every promise it affects.
2. **Between jobs** means of working age, without pay now or planned. The first step is benefits and the pay that
   would cover spending. What a job would do for the whole plan is only named when no benefit is counted, because
   benefits usually end with a job.
3. **Living on savings** is a plan, not a deficit. A pensioner is only warned when savings last under five years,
   and then hears about support to claim before anything else.
4. **Debt at 8% or more** is repaid from cash above the buffer first, then from what is left each month. Neither is
   suggested when it would make money run out sooner; then the step is a lower rate or debt advice. Possible fees are mentioned.
5. **Order of suggestions**: a mix of small changes, a cut of up to 15%, more income, investing, working longer,
   a deeper cut, and several larger changes together. "Together" is calculated, and when even that is not
   enough, the app says until what age it lasts.
6. **Investing** is not suggested when work ends within ten years. The levers stay available.
7. **Idle cash** is stated as a fact beside a suggestion. Investing a lump sum is still never the suggestion.
8. What is left each month comes from the engine's first year on every screen.
9. Without regular spending there is no verdict, even when a debt has been entered.
10. When pay ends within a year, a deficit is judged by today's income and not by the average of that year.
11. A plan file includes past check-ins. Files without them still open.

### Requirements

| ID  | Requirement                                                                                                                 | Verification                       | Status |
| --- | --------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ------ |
| W6  | Fifty varied people, and every threshold from both sides, MUST hear first what was expected for them before the app was run | `tests/people`, and in the browser | Met    |
| W7  | Every promise made to them MUST hold when it is recalculated                                                                | `tests/people`                     | Met    |

These people are invented. They do not replace W5, sessions with real people, which stays open.

## Alternatives

- **Country pension rules.** Rejected for now: 27 systems, each changing yearly. The rough rule errs on the
  careful side for stopping early, and gives nothing for working longer.
- **Leave early retirement out.** Rejected: people ask it, and a careful answer is better than none.

## Consequences

- Any change to advice has to pass all fifty people. A new kind of life is added there first.
- An expectation may only be changed with a check by hand, written beside it.
