# Financial Life Tracker

**Try life's big decisions before you make them.** What does a home, a child, a new job, a break or an earlier
retirement do to your whole life? For ordinary people in Europe, with a salary, rent or a mortgage, some debt, modest
savings and a state pension. It runs entirely in the browser, with no server or account.

Live: https://7nolikov.dev/financial-dashboard/

## Background

I work in backend / distributed systems (Go, Java). This was a learning project on the frontend side — an exercise in shipping a non-trivial React + TypeScript + Visx app end-to-end with AI assistance for the parts of the React/Tailwind/Visx idiom I didn't already know. The local-first constraint (no backend, ever) kept the scope honest and the architecture interesting.

Not a finished product. A working, deployed sandbox.

## What it does

- An example to look around in first, before any questions
- A first result from six questions, with more detail when you want it
- What if: move sliders for spending, investing, work and income, and see the effect at once
- The smallest change that reaches your goal, and one next step at a time
- Your whole life on one chart, with 13 kinds of big decisions on it: partner, child, home, work, money
- Whether a decision can be paid for on the day, and if not, from what age or up to what price
- What each decision does, with and without it, and two paths side by side
- Tests for bad luck: a lost job, illness, separation, the death of a partner, care
- When money is tightest, how much is missing and for how long
- Your to-do list, without the same advice twice, and an age range instead of false precision
- A check-in that shows progress and asks what worked out, with a calendar reminder
- Money left each month, safety buffer, debt-free age, retirement gap, and how long the money lasts
- Every plan calculated twice: as expected, and with weaker returns and faster price rises
- Homes, mortgages and locked workplace pensions
- Works offline, installs from the browser, and saves to a file

## Tech stack

React 18, TypeScript, Vite, Tailwind CSS, Zustand and visx. Tested with Vitest and Playwright. Deployed to GitHub
Pages.

## Development

```bash
pnpm install
pnpm dev
pnpm test        # unit tests
pnpm test:tz     # the same in other time zones
pnpm build
pnpm size        # JavaScript budget; needs a build
pnpm e2e         # browser tests; needs a build and `pnpm exec playwright install`
pnpm lint
pnpm typecheck
```

`tests/random/` checks lives nobody thought of; `RANDOM_LIVES=4000 pnpm test tests/random` tries more of them.
`tests/people/` holds fifty invented people, each with the advice a sensible friend would give first. Run
`pnpm test` after changing any advice or decision.

Requires Node 24.

Decisions are recorded in [`docs/adr/`](docs/adr/README.md). See also the [data](docs/DATA_DESIGN.md) and
[interface](docs/DESIGN.md) notes.

## License

MIT. Planning tool, not financial advice. The Figtree font is under the SIL Open Font License
([text](public/licenses.txt)).
