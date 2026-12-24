# ADR-0001: Platform goals and strict characteristics

- Status: Accepted
- Date: 2026-12-24

## Context

The app was built as a frontend learning project and then documented as a "viral launch". Those aims pull
in opposite directions: reach was favoured over correct numbers. An audit of commit `85674b3` found that:

- the FIRE age changes with the display toggle (Worker preset: 64 in "Today's €", 56 in "Future €");
- a shortfall sells investments even when cash is available;
- a loan still owing about €94K disappears when its end date passes;
- social share links carry the full plan, including date of birth, next to the text "Zero data leaves your
  browser";
- all 75 tests, lint and type checks pass regardless.

There was no written definition of "correct" for those checks to enforce. This record supplies one.

## Decision

### Purpose

A private, local-first planner for **ordinary people in Europe**: a salary, rent or a mortgage, some debt,
modest savings and a state pension. It answers one question: will my money cover my life, and if not, when
does it fall short? The answer must be one the person can **trust, understand and reproduce by hand**.

### Goals, in priority order

When two goals conflict, the lower number wins.

1. **Correct**: results follow documented rules and match independently calculated examples.
2. **Private**: financial data leaves the device only by an explicit, informed action.
3. **Honest**: every claim, assumption and limitation shown is true and traceable.
4. **Usable with real data**: a person can enter and correct their actual situation.
5. **Durable**: user data survives updates, bad input and offline use.
6. **Maintainable**: one developer can change it safely.

Reach and sharing are welcome side effects. They are not goals and never justify breaking 1–6.

### Non-goals

- Accounts, a backend, cloud sync, analytics or tracking
- Bank connections or live market data
- Native mobile apps and app-store releases (see [ADR-0004](0004-mobile-first-web-app.md))
- Tax calculation (amounts are entered net) and financial advice
- Currencies other than EUR
- FIRE targets, early-retirement optimisation and financial scores or grades
- Household or multi-person plans, and Monte Carlo simulation

Adding any of these requires a new ADR.

### Requirements

Status describes version 2.0.0. When this record was written, on commit `85674b3`, only U6, D5 and D6 were met.

#### Correctness

| ID  | Requirement                                                                                                                                                                              | Verification                                     | Status |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ------ |
| C1  | Ages, dates, rates and warnings MUST be identical in both display modes. The mode only converts displayed euro amounts.                                                                  | Unit test: every preset in both modes            | Met    |
| C2  | Each headline result (defined in ADR-0003) MUST have one implementation, used by the chart, snapshot and share text.                                                                     | Code review; unit tests on that module           | Met    |
| C3  | Money MUST be conserved each month: change in cash = interest on cash + income − expenses − debt payments − contributions + withdrawals + loan proceeds + asset sales − asset purchases. | Invariant test over all presets, tolerance €0.01 | Met    |
| C4  | Debt MUST fall only through payments. An unpaid balance never disappears.                                                                                                                | Unit test: loan followed to payoff (R3)          | Met    |
| C5  | Investments MUST NOT be sold to cover a shortfall while spendable cash remains.                                                                                                          | Unit test with cash and a portfolio              | Met    |
| C6  | Every calculation rule MUST have at least one test whose expected value was derived outside the engine, with the working shown.                                                          | Code review                                      | Met    |
| C7  | Results MUST NOT depend on the device time zone. Dates of birth are calendar dates.                                                                                                      | Test suite run in UTC, New York and Auckland     | Met    |
| C8  | User-entered employment income MUST stop at retirement, as the form states.                                                                                                              | Unit test and E2E test                           | Met    |

#### Privacy and honesty

| ID  | Requirement                                                                                                                                  | Verification                            | Status |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ------ |
| P1  | The app MUST make no third-party request unless the user starts one.                                                                         | E2E test that records all requests; CSP | Met    |
| P2  | Social share actions MUST NOT include plan data. They link to the app only.                                                                  | E2E test on each generated URL          | Met    |
| P3  | A link containing the full plan MUST be a separate action that first lists what it exposes. It MUST NOT include the exact date of birth.     | E2E test                                | Met    |
| P4  | Privacy copy MUST describe actual behaviour. "Zero data leaves your browser" is forbidden beside a control that shares data.                 | Copy review                             | Met    |
| H1  | Every published statistic MUST link to a primary source and state its year. Otherwise it is removed, including from metadata and share text. | Copy review                             | Met    |
| H2  | Assumptions (returns, inflation, withdrawal order, net-of-tax amounts) and "not financial advice" MUST be reachable in the app.              | E2E test                                | Met    |

#### Usability with real data

| ID  | Requirement                                                                                          | Verification                                     | Status                                      |
| --- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------- |
| U1  | Users MUST be able to enter current cash, investment and debt balances.                              | E2E test                                         | Met                                         |
| U2  | Every entry MUST be editable in place.                                                               | E2E test                                         | Met                                         |
| U3  | Rejected input MUST show a reason beside the field. Silent rejection is forbidden.                   | E2E test                                         | Met                                         |
| U4  | Erasing or replacing a user's own plan MUST be confirmed or undoable.                                | E2E test                                         | Met                                         |
| U5  | The app MUST meet WCAG 2.2 AA, including labelled inputs and a text alternative to the chart.        | Automated scan + keyboard and screen-reader pass | Automated scan met; screen-reader pass open |
| U6  | At 1280×800 the dashboard MUST fit without page scroll. At 360 px width it MUST NOT scroll sideways. | E2E test                                         | Met                                         |

#### Durability, security and performance

| ID  | Requirement                                                                                                                                    | Verification                            | Status                                      |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ------------------------------------------- |
| D1  | All stored and shared data MUST be validated on every load, not only on a version change. Invalid data MUST never leave the app unusable.      | E2E test with corrupted storage         | Met                                         |
| D2  | Every change to the stored format MUST ship a migration tested against a fixture of the previous version.                                      | Unit test                               | Met                                         |
| D3  | Users MUST be able to export and import their plan as a file.                                                                                  | E2E round-trip test                     | Met                                         |
| D4  | After one completed online visit the app MUST open offline with the HTTP cache disabled.                                                       | E2E test                                | Met                                         |
| D5  | Initial JavaScript MUST stay at or below 130 KB gzip.                                                                                          | CI size check                           | Met (113 KB)                                |
| D6  | A full 1,200-month projection MUST take no more than 10 ms on the development machine.                                                         | Benchmark, run manually before release  | Met                                         |
| D7  | Code shipped to the browser MUST have no known high or critical vulnerability. Findings in build tools are assessed individually and recorded. | `pnpm audit` plus manual classification | Met                                         |
| D8  | The latest two major versions of Chrome, Edge, Firefox and Safari MUST be supported, including iOS Safari.                                     | E2E in Chromium, Firefox and WebKit     | Chromium and WebKit met; Firefox runs in CI |

### Release rule

No feature work ships while any C or P requirement is "Not met". Fixes to those requirements may ship one at
a time.

### Calculation rules

This record fixes what must hold. The formulas are in [ADR-0003](0003-financial-calculation-model.md).

## Alternatives

- **Keep growth as the main goal.** Rejected: it rewards alarming numbers over right ones, and a wrong
  retirement date does more harm the further it spreads.
- **Keep it a sandbox with a disclaimer.** Rejected: the live site invites people to enter real finances, and
  a disclaimer does not excuse known errors.
- **Take the site down until it is correct.** Not chosen, but it is the fallback if P2–P4 and H1 are not
  fixed first.

## Consequences

- Preset outcomes in `DATA_DESIGN.md` and the tests that pin them will change. They record current engine
  output, so they are not evidence that it is correct.
- The claim in `DATA_DESIGN.md` §3 that "the FIRE math is mode-consistent either way" is false.
- The growth direction in `EXECUTION_PLAN.md`, including the "scary stat" loop, is withdrawn.
- The GitHub repository is archived. It must be unarchived before any fix can be pushed and deployed.
