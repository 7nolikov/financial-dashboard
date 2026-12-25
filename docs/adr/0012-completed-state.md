# ADR-0012: The completed state

- Status: Accepted
- Date: 2026-12-25
- Changes: adds to the requirements of [ADR-0001](0001-platform-characteristics-goals.md); two details of
  [ADR-0003](0003-financial-calculation-model.md) that were not written down

## Context

"10 out of 10" was a feeling. Each review found new defects, because each looked at the same fifty invented people, whom
the author of the code also wrote. Without a definition the work never ends, and nobody can say what is missing.

Two things cannot be reached without people: whether they understand the app, and whether it helps them. Real phones and
a real screen reader are also out of reach for an automated check.

## Decision

1. **The completed state is the table below.** It is reached when every row is met by a check that runs by itself. It is
   a statement about the product, not about its use: it is called "complete as far as a machine can tell".
2. **Lives nobody thought of.** Random plans with random decisions are checked beside the fifty people. The same number
   always gives the same life, so a failure can be repeated.
3. **A second calculation.** The rules of ADR-0003 are written a second time in the tests, from the text of the record.
   Where the two differ, the record is made clear or the engine is corrected.
4. **A defect found later** first becomes a failing check, then a fix. A row whose check was too weak goes back to open.
5. **No new kinds of decisions** until every row is met.

| ID  | Completed when                                                                                                                    | Check                                      | Status |
| --- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | ------ |
| Q1  | The engine and the second calculation MUST agree to the cent in every month of 400 random lives                                   | `tests/random/engine.test.ts`              | Met    |
| Q2  | What the app says about 250 random lives MUST be true: the age, the amount, better or worse, every way out, every way to the goal | `tests/random/sentences.test.ts`           | Met    |
| Q3  | Damaged files and links MUST be refused or give a plan with finite numbers                                                        | `tests/random/damaged.test.ts`             | Met    |
| Q4  | Eighty random presses in each of six lives MUST NOT cause an error, an empty screen or a broken number                            | `e2e/quality.spec.ts`                      | Met    |
| Q5  | On a phone four times slower and a slow 4G network, the largest paint MUST take at most 2.5 s and a step of a slider 0.2 s        | `e2e/quality.spec.ts`                      | Met    |
| Q6  | No sentence MUST be longer than 25 words, the average MUST be under 15, and no financial jargon is used                           | `e2e/quality.spec.ts`                      | Met    |
| Q7  | A decision MUST be possible with the keyboard alone, with a visible focus                                                         | `e2e/quality.spec.ts`                      | Met    |
| Q8  | Tests MUST run every line of the engine and at least 95% of the lines in `src/state/`                                             | `pnpm test:coverage`                       | Met    |
| Q9  | A wrong sign, limit or number put into the engine on purpose MUST make a test fail                                                | `pnpm break-engine`, before a release      | Met    |
| Q10 | The app MUST stay usable when storage is full or blocked, or when a part of it cannot be loaded                                   | `e2e/quality.spec.ts`                      | Met    |
| Q11 | What a screen reader is given on the main screens MUST be fixed in a snapshot and reviewed                                        | `e2e/spoken.spec.ts`                       | Met    |
| Q12 | Someone who searches for a decision, such as buying a home, MUST find text that a search engine can read without JavaScript       | `tests/state/pages.test.ts`, E2E           | Met    |
| Q13 | No source file MUST be longer than 500 lines, and no dependency MUST be without security updates                                  | Lint rule (met); review of versions (open) | Open   |

W5, W23 and the checks on real devices stay open beside this table. They are the difference between complete and proven.

### Details added to ADR-0003

- A loan or a home whose starting age is already over counts as taken or bought before today.
- A buffer is compared with the average spending of the next twelve months, also when a cost starts soon.

## Alternatives

- **A score from 1 to 10 for each part.** Rejected: two reviews of the same version gave different scores.
- **More invented people.** Rejected: they repeat what their author expects.
- **Wait for real people.** Rejected by the owner for now (ADR-0011). It remains the only proof of use.

## Consequences

- The first run found a sentence that no invented person had shown: "your buffer is -€5,300 short".
- Random lives also found: an end of work that was refused to someone whose job was still ahead, and a check-in that
  changed the result (a long break after a later end of work, and upkeep that went on after a home was sold).
- Of 229 defects put into the engine, 46 went unnoticed at first. 14 change nothing; the others now fail a test.
- The second calculation has to be changed together with the rules, which is its purpose.
- The browser tests take longer. Four of the six random lives run in Chromium only.
- The backlog is in [`EXECUTION_PLAN.md`](../EXECUTION_PLAN.md).
