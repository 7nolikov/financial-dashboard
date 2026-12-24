# ADR-0007: Decisions, enough, and a range

- Status: Accepted
- Date: 2026-12-24
- Changes: the name of one badge in [ADR-0005](0005-from-answer-to-decision.md) ("Tight" is now "On track") and
  the size of suggestions in [ADR-0006](0006-advice-beyond-the-typical-case.md)

## Context

Fifty invented people went through the whole app in a browser. All could enter their lives, but 14 stopped at a
button that changed nothing ("Put more in your buffer"), and 3 heard the same debt advice again after following
it. Advice added up without a limit, to a third of someone's spending. A job someone only hoped for was counted
as if they had it. A single age looked more certain than it is, and nothing brought people back.

## Decision

1. **My decisions.** Accepted advice becomes a decision with a date. Decisions that change numbers count in the
   plan at once, and the app says so. Each can be ticked off or removed; removing takes it out of the plan.
   Money already moved (cash invested, a debt repaid) stays moved.
2. **Not twice.** Advice that was accepted is not given again.
3. **Limits add up.** All suggestions together ask for at most 20% less everyday spending, €500 more a month and
   work until 70. Stopping a monthly loss comes before these limits, and so does a job for someone without one.
4. **Enough.** When the plan holds as expected, the app says the main thing is done and more safety is optional.
   When the limits are used up, it says that income is needed and not more saving.
5. **A range.** Beside the age stands the range for a 5% mistake in spending, pay or state pension. The widest of
   the three is shown, with the name of the number to check.
6. **Check in every six months.** It first asks which decisions worked out. A calendar file can remind people. It
   holds the address of the app and nothing about the plan.
7. **Short first.** On a phone, figures and assumptions are folded. What changes the meaning of the answer, such as
   a state pension counted as 0, stays beside the answer.

8. **Intended is not real.** While the result counts on decisions that are not done, it says so and shows how long
   money lasts without them. A good result that rests on them is called "If it works out", not "On track". At a
   check-in each open decision is "not yet", "done" or "I changed my mind"; the last one leaves the plan. The form
   asks for today's real amounts, and an intended cut is taken off afterwards.
9. **A missing pension is not a verdict.** When money falls short only after work ends and no state pension is
   entered, the app says "Pension missing" and shows the result with an example of €1,000 a month.
10. **Every tried change shows an effect**: the age, when a debt ends and its interest, or what is left each month.
11. **Bad luck is not a decision.** A lost job or a need for care can be tested, but is not put in the plan.
12. **Short forms.** Fields that few people need are folded under "More options".

### Requirements

| ID  | Requirement                                                                                                                         | Verification                              | Status |
| --- | ----------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | ------ |
| W8  | Following every step MUST end, without repeated advice or a button that does nothing, for all fifty people from first visit to file | `e2e/people.spec.ts`, `decisions.test.ts` | Met    |
| W9  | Suggestions MUST stay within the limits of point 3 in total                                                                         | `decisions.test.ts`                       | Met    |
| W10 | A calendar file MUST hold nothing about the plan                                                                                    | `e2e/app.spec.ts`, `decisions.test.ts`    | Met    |
| U7  | On a 360 px phone a first result, without decisions or the one-time safety notice, MUST fit in three screens                        | `e2e/app.spec.ts`                         | Met    |
| W11 | A result that rests on undone decisions MUST show the result without them                                                           | `e2e/app.spec.ts`                         | Met    |
| W12 | A suggested change MUST show an effect when tried, for all fifty people                                                             | `e2e/people.spec.ts`                      | Met    |

## Alternatives

- **Push notifications.** Rejected: they need a server.
- **Count a decision only when it is done.** Rejected: the result would not show what the decision is for.
- **A range from many random futures.** Rejected: harder to explain, and it does not say what to check.

## Consequences

- Plans and plan files hold decisions. Older ones still open, with none.
- The 5% and the limits are judgements, not measurements. Sessions with real people (W5) may change them.
