# Design Document — Financial Life Tracker UI/UX Rework

_July 2026. Covers the audit, the design decisions, and the exact specs the
implementation follows. The execution plan (`EXECUTION_PLAN.md`, Phase 16)
tracks the task breakdown._

## 1. Design principles

1. **The chart is the hero.** The timeline answers the product's one question —
   "when am I financially free, and what breaks on the way?" Everything else is
   support. The dashboard fits the viewport on desktop (no page scroll); config
   lives in a drawer, never inline.
2. **Pragmatic over decorative.** Every pixel either shows data, lets the user
   change data, or gets out of the way. Chrome (grid, axes, borders) is
   recessive; data marks are the only saturated elements.
3. **Computed, not eyeballed.** Chart colors pass a colorblind-safety validator
   (OKLab ΔE under protan/deutan simulation, lightness band, chroma floor,
   contrast vs. surface). No hand-picked hex without a validator run.
4. **One mental model everywhere.** A series has one color across the app —
   legend, chart, tooltip, KPI dots. Color follows the entity, never its rank
   or the current filter state.
5. **Text wears ink, marks wear color.** Values and labels stay in
   foreground/muted ink; a colored dot or swatch beside them carries identity.
   Red/green on numbers is reserved for status (negative cash flow, danger),
   never used as decoration.

## 2. Audit — what was wrong

### Data visualization (AreaChart)

| #   | Finding                                                                                                                                                                                                    | Severity | Evidence                                                                                         |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------ |
| V1  | **Income (green `#059669`) vs Expenses (red `#e11d48`) fail CVD separation** — ΔE 5.8 deutan (floor 6, target 8). The two series a user most needs to tell apart are the classic red/green confusion pair. | High     | `validate_palette.js`: `[FAIL] CVD separation — worst adjacent #e11d48↔#059669 ΔE 5.8 (deutan)` |
| V2  | **Safety orange `#f97316` is 2.8:1 on white** — below the 3:1 mark floor for a thin dashed line.                                                                                                           | High     | same run: `[WARN] Contrast vs surface [["#f97316", 2.8]]`                                        |
| V3  | **Loans amber vs Safety orange are same-family hues** (`#d97706` / `#f97316`) — two dashed lines, near-identical color.                                                                                    | Medium   | visual + validator adjacency                                                                     |
| V4  | **Mobile legend is color-only dots** — identity is encoded by color alone in 10px targets; with six series, unusable and inaccessible.                                                                     | High     | `AreaChart.tsx` mobile legend block                                                              |
| V5  | **Y-axis ticks are arbitrary values** (`min + i·step` → "€237K, €474K…") instead of nice round steps. Numbers are harder to anchor.                                                                        | Medium   | `AxisLeft`                                                                                       |
| V6  | **Tooltip always lists all 7 rows**, including hidden series — contradicts the "y-axis scales to shown series" model and doubles tooltip height on mobile.                                                 | Medium   | `HoverTooltip`                                                                                   |
| V7  | **Every milestone paints a full-height dashed line** — with 8+ events the plot reads as a fence; dashed verticals also compete with the FIRE/retirement markers, which _should_ own that channel.          | Medium   | `Milestones`                                                                                     |
| V8  | **No direct series labels.** With areas overlapping, the only identity channel is the legend + color. Warn-band CVD pairs (see §3) require a secondary encoding.                                           | Medium   | skill: warn-band ΔE legal only with secondary encoding                                           |

### Layout, inputs, navigation

| #   | Finding                                                                                                                                                                                          | Severity | Evidence                         |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- | -------------------------------- |
| L1  | **Drawer forms use `lg:grid-cols-4`/`lg:grid-cols-5`** — breakpoints are viewport-based, but the drawer is capped at `sm:max-w-xl` (576px). On any desktop, 4–5 inputs cram into ~100px columns. | High     | `DataEntry/Panel.tsx` grids      |
| L2  | **Duplicate headers in the drawer** — "Edit your plan" (drawer) + "Financial Data Entry" (panel) + per-tab FormCard titles: three stacked headers before the first input.                        | Medium   | drawer + panel                   |
| L3  | **Numeric inputs are fiddly on mobile** — no `inputMode`, so some keyboards show full QWERTY; focused values don't select, so editing "1000" means five keystrokes.                              | Medium   | all number inputs                |
| L4  | **Panel styling ignores the token system** — raw `slate-*`/`indigo-*`/`violet-*`/`green-*` classes and four pastel card colors inside the drawer, vs. the calm token frame outside it.           | Low      | `Panel.tsx`, `SettingsPanel.tsx` |
| L5  | **KPI values are painted in series colors** (`text-emerald-600` etc.) — six competing text colors in the snapshot rail; violates "text wears ink".                                               | Low      | `OverviewCard.tsx`               |

### Onboarding & navigation

| #   | Finding                                                                                                                                                                                                                     | Severity | Evidence           |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------ |
| O1  | **RealityCheck splash re-blocks returning users** every new session (sessionStorage), even when they already built a plan. The emotional hook is for first contact; after that it's a wall between the user and their data. | High     | `RealityCheck.tsx` |
| O2  | **"Loaner" is wrong English** (a loaner is something lent out) and presets carry no explanation — six labels with no hint of what each loads.                                                                               | Medium   | `ScenarioBar.tsx`  |
| O3  | **"Nominal / Real" toggle is finance jargon** in the one always-visible control. Lay users don't know which to pick.                                                                                                        | Medium   | `AppToolbar.tsx`   |

## 3. Chart series palette (validated)

Semantic hue mapping preserved (green = money in, red = money out, yellow =
debt), but every hex comes from the dataviz reference palette and the set was
validated as a whole. **Legend order is the adjacency order** and is part of
the spec — do not reorder casually.

| Order | Series        | Hex              | Mark                                                                               |
| ----- | ------------- | ---------------- | ---------------------------------------------------------------------------------- |
| 1     | Net Worth     | `#4a3aa7` violet | solid line, 2.5px — the hero series                                                |
| 2     | Investments   | `#2a78d6` blue   | area + 1.5px stroke                                                                |
| 3     | Loans         | `#c98500` yellow | dashed line 1.5px                                                                  |
| 4     | Income        | `#008300` green  | area + 1.5px stroke                                                                |
| 5     | Expenses      | `#e34948` red    | area + 1.5px stroke                                                                |
| —     | Safety target | `#64748b` slate  | dashed **reference line** — a threshold, not a series; carries no categorical slot |

Validator run (light mode, white card surface):

```
[PASS] Lightness band       all 5 inside L 0.43–0.77
[PASS] Chroma floor         all 5 >= 0.1
[WARN] CVD separation       worst adjacent #008300↔#c98500 ΔE 6.9 (protan)
[PASS] Normal-vision floor  worst adjacent ΔE 16.3
[PASS] Contrast vs surface  all 5 >= 3:1
→ ALL CHECKS PASS
```

Two pairs sit in the 6–8 warn band (loans↔income 6.9 protan; income↔expense
7.2 protan) — legal **only with secondary encoding**, which the chart ships
twofold:

- **Mark shape**: loans is a dashed line vs. income's filled area; net worth is
  the only thick solid line.
- **Direct end-labels**: every visible series gets a small text label at its
  right edge, so identity never rests on color alone. This also removes the
  eye-travel to the legend.

Net Worth deliberately moves from indigo `#4f46e5` to violet `#4a3aa7`: indigo
is the app's UI accent (buttons, active states), and reusing it for a data
series makes the hero line look like chrome. It also failed the normal-vision
floor against the Investments blue (ΔE 11.8 < 15).

Danger/warning zone washes stay (`rgba` red/amber at 10%): they are status, not
series, and the tooltip + wealth panel carry their meaning in text.

## 4. Layout spec

Unchanged shell (preserve — this was a prior explicit mandate):

```
┌──────────────────────────────────────────────────────┐
│ AppToolbar (h-14): brand · health | mode | actions   │
├───────────────┬──────────────────────────────────────┤
│ Snapshot rail │ ScenarioBar (one line)               │
│ (340px)       ├──────────────────────────────────────┤
│ OverviewCard  │ Chart hero card                      │
│ WealthPanel*  │   header: title · assumptions · legend│
│               │   plot (fills height)                │
│               │   footer: reset zoom · hints         │
└───────────────┴──────────────────────────────────────┘
```

- Desktop (`lg+`): `h-screen overflow-hidden`; **no page scroll** —
  `scrollHeight === innerHeight` is the acceptance test.
- Mobile: stacks chart-first (`order-1`), snapshot below; chart keeps
  `min-h-[55vh]`. Pinch/pan/tap-to-inspect are the interaction model.
- All data entry stays in the right slide-over drawer (`sm:max-w-xl`).

## 5. Component specs

### 5.1 AreaChart

- **Plot chrome**: flat card surface (drop the blue-tinted gradient), solid
  hairline grid `#e2e8f0`, axis text in muted ink 11px `tabular-nums`.
- **Y axis**: `scale.nice()` + `scale.ticks(6 / 4 mobile)` → round values only
  (€0, €250K, €500K…). Domain still driven by _visible_ series only (the
  hide-to-rescale mechanic is core; keep it).
- **X axis**: age in years, 6 ticks mobile / 11 desktop; "Age" endpoints label
  strip stays.
- **Legend**: one component for all breakpoints — labeled chips (swatch +
  text), horizontally scrollable under 640px, wrap on desktop. Click toggles;
  off-state = 40% opacity + strikethrough. Never color-only dots.
- **Direct end-labels**: for each visible series, text at the last visible
  point, series-colored with a white paint-order stroke for legibility;
  collision-resolved by nudging vertically (same approach as milestone pills).
- **Milestones**: dot + tick at baseline for every event; text pills capped at
  ~5 evenly spaced (existing behavior). Full-height dashed verticals only for
  FIRE and Retirement markers — milestone events no longer paint fences.
- **Tooltip**: shows Age, milestone (if any), then **only visible series** in
  legend order, each row led by its swatch; Cash Flow always shown (derived,
  signed, status-colored). Values right-aligned `tabular-nums`.
- **Safety line**: slate dashed; when both Net Worth and Safety are visible the
  amber warning wash appears as today.
- **Empty state**: unchanged overlay (already good).

### 5.2 OverviewCard (snapshot)

- KPI **dots carry the series color** (chart palette above); Cash Flow dot is
  neutral slate (not a chart series).
- KPI **values in foreground ink**; the only colored values are true status:
  negative net worth / negative cash flow in the status red.
- FIRE grade block unchanged (grade letter, target, savings rate, progress
  bar) — it's the share mechanic; visual weight is intentional.

### 5.3 Edit-plan drawer

- Forms are **2-column max** (`grid-cols-1 sm:grid-cols-2`) — correct for a
  576px surface; full-width Add button on mobile.
- One header level: drawer title row, then tabs. The panel's own
  "Financial Data Entry" banner is removed; "Clear all" moves into a compact
  row beside the tab content.
- Numeric inputs: `inputMode="decimal"`, select-all on focus, consistent
  token styling (`bg-card border-border focus:ring-ring`).
- FormCards drop the four pastel palettes → one neutral `bg-muted/40` card
  with the token border; the emoji + title carries the category identity.

### 5.4 Toolbar & scenario bar

- Mode toggle relabeled **"Future €" / "Today's €"** with title tooltips
  keeping the nominal/real terminology for finance-literate users.
- Presets: "Loaner" → **"Student"**; every chip gets a `title` one-liner
  (e.g. "Salary + student loan, paying it down").
- "Start fresh" keeps its two-step nature via drawer open — no silent wipe
  (clear-all inside the drawer still has confirm).

### 5.5 RealityCheck splash

- Shown **only when the store has no data** (first contact or after full
  clear). A returning user with a plan lands straight on their dashboard.
  Session dismissal still respected within a session.

## 6. Interaction model (unchanged, documented)

- Wheel = zoom around cursor; drag/touch-pan = pan; pinch = zoom; tap = inspect
  (mobile has no hover). Reset Zoom always visible in the chart footer.
- Legend toggle rescales the y-axis to visible series — the intended way to
  read small flows next to million-scale stocks. Defaults: Net Worth,
  Investments, Loans ON; Income, Expenses, Safety OFF.
- Every value shown in the tooltip is also reachable statically: current-month
  values in the snapshot KPIs, thresholds in the wealth panel. Tooltips
  enhance, never gate.

## 7. Accessibility checklist

- [x] Series identity never color-alone: labeled legend chips + direct
      end-labels + mark-shape differences.
- [x] Palette validated for protan/deutan at severity 1.0 (see §3).
- [x] Marks ≥3:1 against surface; axis/label text in ≥4.5:1 ink.
- [x] Touch targets ≥44px on coarse pointers (global CSS, kept).
- [x] Tap-to-inspect gives touch parity with hover.
- [x] `role="switch"`/`aria-checked` on legend toggles; `radiogroup` on
      mode/preset switchers (kept).
- [ ] Focus trap in modals — backlog (Radix drawer has it; HelpModal/ShareModal
      are custom).
- [ ] Full table view of the series — backlog (the KPI snapshot covers the
      current month only).

## 8. Gaps found, deferred (backlog candidates)

1. **No dark mode** — tokens exist but no toggle; chart palette has validated
   dark-mode steps available in the reference palette when this lands.
2. **No undo for destructive actions** — "Start fresh" + "Clear all" clear the
   plan; an undo toast would be safer than the current confirm-only.
3. **Editing an entry = delete + re-add** — items in the drawer lists aren't
   editable in place.
4. **Currency is hard-coded €**.
5. **Focus trap + `aria-live` for toasts** in custom modals.
6. **A "how is this calculated?" explainer** for FIRE number/grade (25× rule is
   asserted, never explained in-app — trust gap for the share loop).
