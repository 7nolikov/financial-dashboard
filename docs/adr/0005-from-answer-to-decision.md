# ADR-0005: From an answer to a decision

- Status: Accepted
- Date: 2026-12-24
- Extends: [ADR-0003](0003-financial-calculation-model.md) (verdicts) and
  [ADR-0004](0004-mobile-first-web-app.md) (screens)

## Context

A product audit compared versions 1 and 2. Version 1 was engaging: a whole life on one chart, people to switch
between, a goal and progress towards it. Its numbers were wrong. Version 2 has numbers that can be trusted, but
it only diagnosed. It told a typical 40-year-old that money runs out at 78 and then offered to add a debt or a
home. It called an empty plan "Covered", and showed a pensioner who lacked €4,700 at 95 the same red verdict as
someone who lacked €690,000.

## Decision

Keep the model of version 2 as the only source of numbers. Bring back what made version 1 worth playing with,
and answer the question neither version did: **what can I change?**

### Screens

| Tab     | Question it answers                                                                 |
| ------- | ----------------------------------------------------------------------------------- |
| Result  | Will my money last, and what should I do next? Then the chart and the other numbers |
| What if | What does a change do? Levers, ways to reach the goal, life events                  |
| My plan | What have I entered?                                                                |

Example people are chips above the result until someone has a plan, and stay in the menu afterwards.

### Verdicts

| Verdict            | When                                                                |
| ------------------ | ------------------------------------------------------------------- |
| Not enough to tell | No regular spending and no debt has been entered                    |
| Covered            | Holds in both cases                                                 |
| Tight              | Holds as expected, not in the cautious case                         |
| Nearly there       | Falls short, by at most 12 months of the spending of the final year |
| Falls short        | Everything else                                                     |

The goal is the planning age. The distance to it is shown in years, never as a grade.

### What-if

1. A trial turns one plan into another plan. The engine is not changed and has no second code path.
2. A trial is never saved until the person puts it in their plan, and that can be undone.
3. Lower or higher spending is shared in proportion over monthly entries without an end that rise with prices.
4. Extra investing is capped at what is left each month, earns 4% and stops with work.
5. The state pension stays the same when the age to stop working moves, and the screen says so.
6. Suggested changes are the smallest that reach the goal, in steps of €10 or one year. The first goal is the
   expected case, then the cautious case, and after that the room that is left. Suggestions stop at 30% less
   spending, €500 more income and work until 75; the best result within those limits is shown even when it is
   not enough.
7. Wording compares options. It never says what someone must do with investments, and always names the 4% as an
   assumption.

8. The next step is the gentlest change that is enough. Investing a lump sum is never the next step, and is not
   listed as a way for people who no longer work.

### Next step

One step is shown, by this fixed order: outdated numbers, missing spending, a monthly deficit while working, one
month of buffer, debt at 8% or more, the full buffer, a missing state pension, the gap, and otherwise the room.

### Check-in

An update in a later month reviews pay, pensions and spending as well as balances. Before, an old amount was
silently read as an amount at new prices. The outcome before each check-in is stored (month, age, net worth, at
most 60) to show progress. This adds one optional field to the stored state; older data stays valid.

### Requirements

| ID  | Requirement                                                                                           | Verification             | Status |
| --- | ----------------------------------------------------------------------------------------------------- | ------------------------ | ------ |
| W1  | A change said to be enough MUST be enough, and one step less MUST NOT be                              | Unit test, all examples  | Met    |
| W2  | A trial MUST NOT change the saved plan until it is kept, and keeping MUST undo                        | E2E test                 | Met    |
| W3  | An empty plan MUST NOT get a verdict                                                                  | Unit and E2E test        | Met    |
| W4  | A check-in MUST review every regular amount                                                           | E2E test                 | Met    |
| W5  | Five ordinary people get a result within 2 minutes, explain it in their own words and name one action | Sessions with real users | Open   |

## Alternatives

- **Restore the FIRE target and grade.** Rejected: jargon, and a grade says nothing about what to do.
- **Named, saved scenarios.** Not now: one live comparison answers the question with less to manage.
- **Advice per product or fund.** Rejected: that is financial advice (ADR-0001).

## Consequences

- The 130 KB budget has little room left. A larger feature must load on demand.
- Plans for two people, more languages and other currencies stay out of scope and each need a record of their
  own.
