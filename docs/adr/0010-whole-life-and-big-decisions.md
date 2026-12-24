# ADR-0010: A whole life and its big decisions

- Status: Accepted
- Date: 2026-12-24
- Changes: the purpose and the non-goal "household plans" in [ADR-0001](0001-platform-characteristics-goals.md);
  the screens, life events and "named scenarios" in [ADR-0005](0005-from-answer-to-decision.md); point 11 and the
  name "My decisions" in [ADR-0007](0007-decisions-and-enough.md)

## Context

The first version (March 2025) drew a whole life and let people put milestones on it, but the milestones changed no
number. Later versions had numbers that can be trusted, and one question: until what age does money last? That is a
question about old age. Life events became six switches in a folded part of the second tab. One of each kind could be
tried, two choices could not be compared, and a child added to the plan turned into an ordinary expense.

Research in December 2026 points to the first idea:

- University of Bristol, “Life events and safety nets” (2026): 52% of people of 25 to 55 in the UK had a major life event in
  three years. 7% were fully prepared and 22% not at all. Loss of work and separation hurt most.
- On our 54 test plans one decision moves the answer by five years or more for 13% (care) to 68% (a year without
  work) of people. Exact inputs matter less: 5% more spending does so for 15%.
- The tools found that compare life decisions are paid, need an account, aim at early retirement, or cover one country.

The evidence is mostly from the UK and the US, and the test plans are invented.

## Decision

### Purpose

> Try life's big decisions before you make them, and see what each does to your whole life. For ordinary people in
> Europe. No account.

"Until what age does money last" stays, as one of the answers. The goals and their order in ADR-0001 do not change.

### The model

1. **A decision is an object, not an entry.** It has a kind, an age and a few amounts. It is kept apart from the
   numbers of the plan and laid over them, so it can be moved, changed, removed and compared.
2. **The engine does not change.** A decision turns one plan into another. There is no second calculation.
3. **In the order of life.** Decisions are laid one after the other by age, each on the result of the earlier ones.
   The end of work goes first, because others depend on it. What cannot happen (selling a home nobody owns) is not
   counted, and the reason is shown.
4. **Several of a kind** are possible: two children, two breaks, two moves.
5. **Bad luck is a test.** It is saved beside the decisions, shown with its effect, and never counted in the result.
6. **Two paths** share the numbers and the tests. Only their decisions differ. More than two would need names and
   management, and a person decides between two things at a time.
7. **At a check-in**, a decision whose age has come becomes ordinary entries of the plan and is reviewed with them.

### What can be decided and tested

| Group              | Kinds                                                                                      |
| ------------------ | ------------------------------------------------------------------------------------------ |
| Family             | Live with a partner, have a child, support a relative                                      |
| Home               | Buy (fees and upkeep included), move, sell                                                 |
| Work               | Change job, start a business, take time off, work part-time, stop working earlier or later |
| Money              | Big one-time cost, inheritance or gift                                                     |
| If things go wrong | Lose a job, long illness, separation, death of a partner, care                             |

A partner adds their pay until they stop working, their state pension from 67, the savings they bring and the
spending for two. A separation or a death ends them. This is how the app plans for a couple.

### The answers

1. **How it ends and when it is hardest.** A shortage that passes within two years is not called the end of money:
   the app says how long it lasts, at what age and how much is missing. When a lasting shortage follows, that is the
   answer and the short one is named beside it. When nothing falls short, the tightest moment is named.
2. **What each decision does**: the same life with it and without it. First a shortage, then how long money lasts,
   and otherwise what is left when work ends or at the goal.
3. **Which path**: both in the same words, with every test on both. The app never says which is better.

### Screens

| Tab     | Contents                                                                              |
| ------- | ------------------------------------------------------------------------------------- |
| My life | The answer, the chart with decisions on it, big decisions and tests, then a next step |
| What if | Small changes: spending, saving, pay, debt                                            |
| My plan | The numbers someone entered                                                           |

- A decision can be added from the list or at the age picked in the chart. While its sliders move, the answer and
  both lines stay in view.
- Every example has decisions. Visitors can change them; nothing is saved.
- One next step, without the list of what follows. The small steps someone accepted are "My to-do list".
- The chart loads after the answer, which makes the start smaller.

### Simplifications

| Allowed                                              | Not allowed                                                |
| ---------------------------------------------------- | ---------------------------------------------------------- |
| Constant spending, net amounts without tax rules     | Guessing a state pension, also a partner's: it counts 0    |
| Whole ages, not months                               | Leaving out the fees and upkeep of a home                  |
| 2% inflation and smooth returns, with a harder case  | Letting costs or loans run past their end                  |
| Round starting amounts that are named as such        | Presenting starting amounts as statistics or advice        |
| One home at a time; money of a couple is shared      | Hiding that a decision was left out                        |
| 2.5% less state pension for each year without work   | Calling a passing shortage the end of money                |
| The past is not shown, because it changes no outcome | Showing milestones that change no number, as version 1 did |

### Requirements

| ID  | Requirement                                                                                                                                                      | Verification                                         | Status |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | ------ |
| W18 | Every kind of decision MUST match an example worked out by hand, and MUST give a valid plan and a readable effect for all fifty people, alone and with a partner | `tests/state/life.test.ts`                           | Met    |
| W19 | A decision MUST be addable, movable, comparable, removable and undoable, and MUST NOT change the entered numbers before a check-in                               | `e2e/app.spec.ts`                                    | Met    |
| W20 | A test MUST NOT change the result                                                                                                                                | `e2e/app.spec.ts`                                    | Met    |
| W21 | A cost MUST NOT be shown as a gain, nor a gift as a loss, for all fifty people                                                                                   | `tests/state/life.test.ts`                           | Met    |
| W22 | Decisions MUST survive a file, a link and a reload; damaged ones MUST NOT damage the plan                                                                        | `tests/state/plan-data.test.ts`, `life.test.ts`, E2E | Met    |
| W23 | Five ordinary people add a decision of their own, compare two paths and explain the difference in their own words                                                | Sessions with real users                             | Open   |

## Alternatives

- **Keep the question about old age and add events.** Rejected: most people of 25 to 45 do not ask it, and life
  events stay hidden behind it.
- **Write decisions into the plan at once.** Rejected: that is what made them impossible to move or compare.
- **A second person in the engine**, with own accounts and retirement. Rejected for now: it doubles every form. A
  partner as a decision answers the common questions with six numbers.
- **Any number of named scenarios.** Rejected: more to manage than to learn from.
- **Random futures.** Rejected again: tests with a name ("lose my job at 45") are easier to understand and act on.

## Consequences

- Saved state and plan files gain one optional field, `life`. Older ones open without decisions. A plan link holds
  the decisions too, and the list of what it reveals says so.
- "Money of both" makes a life with a partner look much richer. The note says that the money is shared.
- Still missing: a second home at the same time, moving to another currency, a partner's own investments, and
  choices within a year. Each needs a reason from real use first.
- The two years, the starting amounts and the fees are judgements. Sessions with real people (W5, W23) come before
  more kinds of decisions.
