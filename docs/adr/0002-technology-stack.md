# ADR-0002: Technology stack

- Status: Accepted
- Date: 2026-12-24
- Depends on: [ADR-0001](0001-platform-characteristics-goals.md)

## Context

ADR-0001 requires a static, private, offline-capable app that one developer can maintain. The defects behind
its "Not met" rows are in calculation rules, forms and tests. None is caused by the framework, so a rewrite
would cost time and fix nothing.

The current stack does have gaps: Node 20 is past end of life, several dependencies are unused, Playwright
is installed without a single test, and the service worker never caches the JavaScript or CSS.

## Decision

Keep the core stack, remove what is unused, and close the testing and offline gaps.

### Chosen stack

| Concern         | Choice                                              | Constraint                                                                |
| --------------- | --------------------------------------------------- | ------------------------------------------------------------------------- |
| Language        | TypeScript 5, `strict` + `noUncheckedIndexedAccess` | No `any` in the engine or validation code                                 |
| UI              | React 18                                            | Components display results and never calculate financial metrics          |
| Build           | Vite 6, static output                               | No server runtime                                                         |
| State           | Zustand 4 with `persist` to `localStorage`          | Validation runs in `merge`, so it applies on every load (D1)              |
| Styling         | Tailwind CSS 3 with the existing design tokens      | No second styling system                                                  |
| Chart           | `@visx/scale`, `@visx/shape`, `@visx/curve`         | Import individual packages, never the `@visx/visx` bundle                 |
| Dialogs         | `@radix-ui/react-dialog`                            | No hand-written modals                                                    |
| Validation      | The existing hand-written sanitizer                 | One module for storage, links and file import                             |
| Unit tests      | Vitest                                              | Engine, metrics, validation and migrations                                |
| Browser tests   | Playwright                                          | User flows, privacy, offline, accessibility and layout; runs in CI        |
| Offline         | Own service worker + a small in-repo Vite plugin    | The plugin writes the list of hashed assets to cache at install time (D4) |
| Runtime         | Node 24 LTS                                         | Same version in `.nvmrc`, `engines` and CI                                |
| Package manager | pnpm 9, frozen lockfile in CI                       |                                                                           |
| Hosting         | GitHub Pages via GitHub Actions                     | Deploys only after all checks pass                                        |

### Code boundaries

- `src/engine/`: pure TypeScript for projection, metrics, inflation and loans. It MUST NOT import React,
  Zustand or browser APIs, or read the clock. The current date is passed in. ESLint enforces this.
- `src/state/`: store, persistence and migrations. It may import the engine.
- `src/components/`: display and input. It gets every metric from the engine.

### Numbers and dates

- Money is a JavaScript `number` in euros, rounded only for display. This is a projection, not a ledger:
  floating-point error is far below the uncertainty of the assumptions. Tests allow €0.01.
- Rates are fractions (`0.065`), converted to and from percent only at the input.
- A date of birth is parsed as year, month and day. `new Date('YYYY-MM-DD')` is forbidden for it because it
  shifts the date in time zones behind UTC (C7).

### Remove

- `@visx/visx`, `@radix-ui/react-tabs`, `clsx`, `tailwind-merge`: unused
- `@testing-library/react`, `@testing-library/user-event`: unused; Playwright covers the interface in real
  browsers
- The unused `placeholder*` files in `public/`

`tailwindcss-animate` moves to `devDependencies`, because it only runs at build time.

### Dependency policy

A new runtime dependency needs a stated reason, must fit the size budget (D5), and must replace more code
than it is worth maintaining here. Major upgrades are separate changes with no feature work mixed in.

## Alternatives

| Option                                 | Why not                                                                                         |
| -------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Rewrite in Svelte or Solid             | Smaller bundle, but the current one is already in budget and the real defects would remain      |
| Next.js                                | Server features have no use in an app with no backend                                           |
| React 19, Tailwind 4 and Zustand 5 now | No requirement needs them. Revisit once every C and P requirement is met                        |
| Recharts or ECharts                    | The chart's custom interaction would have to be rebuilt                                         |
| Decimal library or integer cents       | Growth and inflation produce fractions anyway; adds complexity without better projections       |
| Zod                                    | The existing sanitizer also clamps values and drops bad entries. Reconsider if the schema grows |
| `vite-plugin-pwa`                      | Capable, but adds Workbox for one short asset list. Use it if our own worker fails the D4 test  |
| IndexedDB                              | A plan is a few kilobytes and needs no queries                                                  |

## Consequences

- No rewrite: effort goes to the calculation and data-entry defects.
- The engine moves out of `src/state/selectors.ts`, and FIRE logic leaves `OverviewCard`, `ShareModal` and
  `AreaChart`.
- We own the service worker, so the offline test is mandatory.
- Browser tests make CI slower. That is accepted, because P1–P4, U1–U6 and D1–D4 rely mostly on them.
- GitHub Pages cannot set security headers. The CSP stays in a `<meta>` tag and cannot block framing.

## Adoption order

1. Move to Node 24, remove unused packages, add the time-zone test runs and a first Playwright smoke test.
2. Extract `src/engine/` without changing results.
3. Implement [ADR-0003](0003-financial-calculation-model.md), which covers the C requirements.
4. Fix P, H, U and D requirements.

The privacy and statistics copy fixes (P2–P4, H1) are independent of this order and SHOULD ship first.
