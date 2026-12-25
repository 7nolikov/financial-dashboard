# ADR-0011: Decisions that can be paid for

- Status: Accepted
- Date: 2026-12-25
- Changes: "The answers" in [ADR-0010](0010-whole-life-and-big-decisions.md); the order of the first phone screen and
  the place of the icons in [ADR-0004](0004-mobile-first-web-app.md) and
  [ADR-0010](0010-whole-life-and-big-decisions.md)

## Context

A strict review of the version with big decisions found that its sums were right and some of its sentences were not:

- When one payment was larger than the money there was, the app divided the sum over the years until it was made up:
  "€10 a month for 15 years" where €6,300 was missing on the day. That happened in 39 of 67 such cases.
- A home with the starting amounts could not be paid for on the day by 26 of 48 test people. The app said so only
  through a red zone, and still praised what came later.
- The death of a partner was shown as good news in 17 of 78 cases, because spending ends too.
- For someone already short of money, a home, a child or care "changed little": at least 39 of 627 cases checked.
- On a phone, the chart began below the first screen, and the decisions on it lower still.

People decide on such sentences. A wrong one is worse than none.

## Decision

1. **First: can it be paid for?** For a home, a business, a move, a break and a big cost, the app checks from that age
   until work ends, and for at least two years. If money falls short, that is said before anything else, and
   a shortage on the day is the answer for the whole life.
2. **A sum on a day is a sum.** "About €13,000 at once" is never spread over months. A shortage that comes back every
   month is an amount a month.
3. **What would work instead**: the earliest age, and the largest amount if it is at least half of what was wanted.
   A lower price keeps the share paid from savings. Only what was calculated and works is offered.
4. **A home starts at the first age at which it can be paid for**, if there is one. The loan, its share of the price and
   of the income are shown. The app does not say whether a bank agrees.
5. **A new shortage is never good news**, whatever follows it. A test of bad luck is never good news either.
   When money is short with and without a decision, the app says how much more a month is missing, and not
   "changes little". A payment is refused also when money was short before it.
6. **An unpaid decision is the next step**, before any other advice, because everything after it rests on it.
7. **On a phone the first screen shows the answer, the decisions and the line.** The icons stand above the
   line. The figures of the picked age stand below it, and the period is in the folded part.
8. **English only.** This is a choice, not a gap: one language keeps every sentence checkable. It leaves out many
   people in Europe, and that is accepted.
9. **Sessions with people (W5, W23) are postponed** by the owner. They stay open and are not replaced by invented
   people, who can show that a sentence is true but not that it is understood.

### Requirements

| ID  | Requirement                                                                                                                      | Verification               | Status |
| --- | -------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | ------ |
| W24 | What the app says about a decision that cannot be paid for MUST be true for all fifty people: the sum, the day and every way out | `tests/state/life.test.ts` | Met    |
| W25 | A home that cannot be paid for MUST be named with what is missing in the form and as the next step, and the way out MUST work    | `e2e/app.spec.ts`          | Met    |
| W26 | Losing a partner MUST NOT be shown as a gain                                                                                     | `tests/state/life.test.ts` | Met    |
| W27 | At 360 × 740 px the first screen of an example MUST show the answer, all decision icons and at least half of the chart           | `e2e/app.spec.ts`          | Met    |

## Alternatives

- **Refuse a decision that cannot be paid for.** Rejected: seeing by how much and when it would work is the point.
- **Let the app borrow what is missing.** Rejected: it hides the problem, and the terms would be invented.
- **Lower the price until it fits, without saying so.** Rejected: people know the prices where they live.
- **State a limit for loans.** Rejected: limits differ by country and bank. The share of income is shown instead.

## Consequences

- Opening the form for a home calculates several lives to find the first age.
- "From 47" holds for the expected case only. The cautious line shows how thin it is.
- Two years and "half of what was wanted" are judgements.
- On small phones (640 px high) the icons fit the first screen and most of the line does not.
