# ADR-0004: Mobile-first web app

- Status: Accepted
- Date: 2026-12-24
- Depends on: [ADR-0001](0001-platform-characteristics-goals.md), [ADR-0002](0002-technology-stack.md),
  [ADR-0003](0003-financial-calculation-model.md)

## Context

The current interface is a desktop dashboard that adapts to phones. On a phone the chart comes before the
answers, event labels cover its lines, a one-finger touch on it blocks page scrolling, and the toolbar and
form tabs lose their text labels.

ADR-0003 replaces the headline results, the form and the chart, so the interface has to be rebuilt anyway.
Its audience needs a few plain answers, which suit a small screen better than a 70-year chart does.

## Decision

The product is **one web app, designed for the phone first**. It can be installed from the browser as a PWA.
There will be no native apps, app-store releases or native wrappers.

The base design is 360 px wide, portrait, used with one thumb. Larger screens extend it. Every feature MUST
work on a phone; desktop may show more at once, but not do more.

### Screens

| Screen        | Purpose                                                                                |
| ------------- | -------------------------------------------------------------------------------------- |
| **Result**    | "Money lasts until…" first, then the other four results from ADR-0003, then the chart  |
| **My plan**   | Balances, income, expenses, debts, saving, home, pension; each entry opens for editing |
| **Scenarios** | Example people, and the assumptions behind the expected and cautious cases             |

- Phones use a bottom bar with these three items, each with an icon and a text label. Export, import,
  sharing and help are in a menu at the top.
- From 1024 px, results sit beside a large chart, the plan opens in a side panel, and the page fits the
  screen without scrolling.
- Each screen and open editor has its own history entry, so the browser and Android Back actions close the
  current view instead of leaving the app. This uses the URL hash and needs no routing library.

### First use

1. A new visitor first sees the full result of an example person, with nothing to fill in. It is labelled as
   an example, its entries can be read but not edited, and it is never saved as their plan. "Start my plan"
   stays at the bottom of the screen, and questions come only after it is pressed. _(Changed 2026-12-24;
   before, a page with two choices came first.)_
2. The first result needs only five answers: date of birth, monthly take-home income, monthly expenses,
   savings, and expected state pension. Retirement and pension age are prefilled and shown.
3. The result is marked "rough estimate" and offers the next most useful detail, such as debts or a home.
4. Answers are saved after every step, so an interrupted visit loses nothing.

"I don't know" is allowed for the state pension. It counts as zero, and the result says so.

### Chart on touch

- It shows spendable money, the retirement age and the first shortfall. Other lines are optional.
- A vertical swipe always scrolls the page. A tap or horizontal drag shows the values for an age.
- "10 years", "To retirement" and "All" buttons replace pinch, pan and wheel zoom.
- Event labels never cover the lines. Events are listed below the chart.

### Keeping data safe in a browser

Safari may delete a site's stored data after about a week of browser use without a visit to that site. Apps
added to the Home Screen are exempt. The app therefore MUST:

- offer file export and import from the first release of the new interface;
- after the first completed plan, explain once why installing or exporting protects it;
- request persistent storage where the browser supports it, without treating it as a guarantee.

### Requirements

These add to ADR-0001. Status describes version 2.0.0.

| ID  | Requirement                                                                                                                   | Verification                       | Status                                       |
| --- | ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | -------------------------------------------- |
| M1  | All features MUST work from 360 px wide with no sideways page scroll.                                                         | E2E test at 360 px on every screen | Met                                          |
| M2  | At 360×640 "Money lasts until" MUST be visible without scrolling.                                                             | E2E test                           | Met                                          |
| M3  | A first result MUST need no more than five answers.                                                                           | E2E test                           | Met                                          |
| M4  | Primary touch targets MUST be at least 44×44 px. Navigation MUST have visible text labels.                                    | E2E size check; review             | Met                                          |
| M5  | Number fields MUST open the numeric keypad and accept both comma and point as the decimal mark. Focus MUST NOT zoom the page. | E2E test; check on a real iPhone   | E2E met; iPhone check open                   |
| M6  | The on-screen keyboard MUST NOT hide the focused field or its error.                                                          | Check on real devices              | E2E met; real devices open                   |
| M7  | A vertical swipe that starts on the chart MUST scroll the page.                                                               | Check on real devices              | Met in emulation; real devices open          |
| M8  | Back MUST close the current view first, without losing entered data.                                                          | E2E test                           | Met                                          |
| M9  | The app MUST be installable on Android and iOS with proper PNG icons.                                                         | Install on real devices            | Icons and manifest ready; install check open |
| M10 | Largest Contentful Paint MUST be 2.5 s or less in a Lighthouse mobile run with default throttling.                            | Lighthouse before release          | Met locally (0.8 s)                          |
| M11 | Text enlarged to 200% MUST remain readable and usable.                                                                        | Manual check                       | Met in Chromium emulation                    |

**Device check before release:** one iPhone with Safari, both in the browser and installed, and one Android
phone with Chrome. Cover first use, editing, export and import, offline start, and the chart. Emulation does
not replace this check.

## Alternatives

- **Keep the desktop layout and patch it for phones.** Rejected: the order of content is wrong for a phone,
  not only its size.
- **Native apps or a wrapper such as Capacitor.** Rejected: store accounts, reviews and separate releases add
  work for one developer, and no requirement needs native features.
- **Separate mobile and desktop interfaces.** Rejected: two interfaces would drift apart.
- **A router library.** Rejected: three screens and an editor do not justify a dependency.

## Consequences

- On phones the chart is no longer the main element. The chart-first layout in `DESIGN.md` applies only from
  1024 px, and `DESIGN.md` must be rewritten to match.
- The `RealityCheck` splash is removed, and new visitors no longer start with the Worker preset.
- Without native apps there is no store presence, and iOS installation takes a manual step the app must
  explain.
- Data lives in one browser on one device. Moving to another device means exporting and importing a file.
- The engine is unaffected, so work on it can start now.
- Steps 3 and 4 of ADR-0003 are built to this record, phone layout first.
