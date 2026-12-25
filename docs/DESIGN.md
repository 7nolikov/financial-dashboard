# Interface design

The binding decisions are in [ADR-0004](adr/0004-mobile-first-web-app.md). This file records the details.

## Principles

1. The answer first, then the whole life on a chart with its big decisions, then one next step.
2. Design at 360 px, then extend. From 1024 px the results sit beside the chart, and the plan opens in a side
   panel.
3. Plain words. No "nominal", "FIRE", "drawdown" or grades.
4. Colour never carries meaning alone.

## Look

- One deep green (`--primary`) on quiet green-grey surfaces. Colours are tokens in `src/index.css`; do not use
  Tailwind's palette directly.
- Figtree, served with the app (no request to a font service), with system fonts for other alphabets.
- White cards with a soft shadow. A badge with an icon and a word gives the verdict
  (see [ADR-0005](adr/0005-from-answer-to-decision.md)).
- The life bar under the main answer (from 1024 px) shows working, not working and money short from today to the
  planning age. On a phone the chart right below shows the same. It is decoration for screen readers, because the text says the same.
- Far-off amounts are rounded to 2 or 3 digits. Amounts someone entered are shown exactly.

## Structure

| Folder            | Contents                                          |
| ----------------- | ------------------------------------------------- |
| `src/engine/`     | calculations only                                 |
| `src/state/`      | storage, validation, migration, sharing, examples |
| `src/ui/`         | buttons, sheet, form, number formats, routing     |
| `src/components/` | chart, entry definitions, shared actions          |
| `src/screens/`    | one file per screen                               |

Entry forms are described as data in `src/components/entities.ts`. To add a field, add it there, in the
engine type and in `src/state/validate.ts`.

## Chart

| Series          | Colour    | Line                         |
| --------------- | --------- | ---------------------------- |
| Spendable money | `#0e8a6d` | solid, soft fill             |
| Cautious case   | `#0e8a6d` | thin dots over a darker area |
| Net worth       | `#4a3aa7` | solid                        |
| Debts           | `#c98500` | solid                        |
| Without changes | `#6b7a74` | solid, also the other path   |

The three hues pass a check for colour-blind separation (lowest difference 16.4) and 3:1 contrast on white.
Re-check them before changing any. Red is reserved for a shortfall.
Money never goes below zero: a shortage is a red zone with what is missing, a month or at once. The line is
the figures themselves; only a plan with yearly amounts is smoothed, so that it does not look like a saw. Important dates are named under the chart
(see [ADR-0008](adr/0008-clearer-result-and-chart.md)). Values are available by touch, by slider
and as a table.

On a phone the figures of the picked age stand below the line, and the period is in the folded part, so that the answer,
the decisions and the line share the first screen.

## Big decisions

- Each kind is described as data in `KINDS` in `src/state/life.ts`: title, note, limits, sliders and what it does to a
  plan. The list, the form, the chart and the tests follow from it. A new kind also needs an icon in
  `src/components/life-icons.ts` and an example worked out by hand in `tests/state/life.test.ts`.
- The effect is said in words with an arrow. Green and amber only repeat it.
- Whether a decision can be paid for, and from what age or up to what amount, is worked out in `src/state/fit.ts`.
- Icons stand above the chart at their age. They are decoration: the list below it can be used and read.
- Rules and limits are in [ADR-0010](adr/0010-whole-life-and-big-decisions.md) and
  [ADR-0011](adr/0011-decisions-that-can-be-paid-for.md).

## Rules for new interface work

- Touch targets are at least 44 px high, and inputs use 16 px text so iPhones do not zoom.
- Every view that can be closed has its own address, so Back works.
- Deleting or replacing something offers Undo.
- An error message says what to enter and appears beside its field.
