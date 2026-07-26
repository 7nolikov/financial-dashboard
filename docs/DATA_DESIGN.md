# Data Design — Financial Life Tracker

_July 2026. The data model semantics, the economic assumptions, and the six
preset scenarios — what every number is, why it has the value it has, and what
the resulting chart is supposed to say. The execution plan
(`EXECUTION_PLAN.md`, Phase 17) tracks the task breakdown; `DESIGN.md` covers
the visual layer._

## 1. Design goals

1. **Pragmatic.** Every entry in a preset is something a real person pays or
   receives; every rate is a defensible 2026 European figure. No filler
   categories, no "miscellaneous €250" fudge lines unless the real budget item
   is genuinely miscellaneous.
2. **Visually clear.** Each preset is designed backwards from the chart shape
   it must produce: the six curves must be distinguishable at a glance and
   each must tell its story without reading a single label.
3. **Presets are extremes.** The six scenarios are archetypes at the corners
   of European financial life — best case, worst case, riskiest path, debt
   start, precarity, and the statistical median — not six variations of the
   same person.
4. **Real economic factors.** Recorded euro-area inflation (including the
   2022 shock), the ECB 2% target, net-of-tax salaries, state pensions,
   2026-vintage loan and return rates.
5. **Internally consistent.** One convention for taxes, one for loan
   payments, one for time boundaries — applied identically across the engine,
   all six presets, and user-entered data.

## 2. Data model semantics (conventions)

These conventions are load-bearing: the engine, the presets, and the entry
forms all assume them.

| Concept                  | Convention                                                                                                                                                                                                                                     |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Units**                | All amounts are **monthly euros** unless the recurrence says otherwise (`everyMonths: 12` = annual, `one_time` = single event).                                                                                                                |
| **Taxes**                | Income amounts are **net of income tax and social contributions**. Taxes are never modeled as expense lines (the old presets mixed both conventions).                                                                                          |
| **Price basis**          | Income/expense/investment-contribution amounts are **base-year (2026) euros**. The engine indexes them to nominal euros with the inflation table, and can deflate everything back for the "Today's €" view.                                    |
| **Loans**                | Principal and monthly payment are **contractual nominal amounts** — deliberately _not_ indexed. This is why inflation visibly erodes debt in the nominal view, and why a fixed payment is heavier in real terms early in the loan.             |
| **Loan payments**        | Cash outflows computed by the engine. **Never duplicated as expense entries** — the old presets did both, in three different ways.                                                                                                             |
| **Loan proceeds**        | Not credited to cash (what the loan bought — degree, car, business — is outside the model). Taking on debt therefore shows as a net-worth dip that repayment closes. Honest for consumption debt; the reason presets avoid mortgages (see §7). |
| **Investment principal** | An **opening balance / windfall** entering the plan from outside tracked cash flow (used for the founder's exit). Recurring contributions, by contrast, are paid out of cash.                                                                  |
| **Time**                 | Month index 0 = birth; the horizon is 100 years (1,200 months). `AgeMonth.monthIndex` is authoritative; `ageYears` is display-only.                                                                                                            |
| **Boundaries**           | Recurrence `end` is **inclusive**. Consecutive phases therefore end at `age*12 − 1` and start at `age*12` (the `until()` helper). The old presets ended and started phases on the same month, double-counting one salary month per transition. |
| **Income categories**    | `employment` — stops at the retirement age (engine-enforced). `government` — state pension, continues for life. `business` / `self-employment` — governed only by their recurrence window.                                                     |

### Engine rules (what the numbers mean at runtime)

- **Cash** accumulates `income − expenses − loan payments − investment
contributions`, plus any investment withdrawals.
- **Net worth** _(the hero series)_ `= cash + investment balances −
outstanding debt`. Previously it was cash alone, which made "Net Worth"
  wrong the moment a portfolio or a loan existed, and rose merrily through
  retirement while the portfolio drained.
- **Loan amortization**: balance after k payments is
  `P·(1+r)^k − PMT·((1+r)^k − 1)/r`. The first payment falls one month after
  the start month; payments **stop automatically at payoff** (with a partial
  final payment) even if the recurrence window runs longer — the old engine
  neither charged payments to cash nor stopped the balance window cleanly.
- **Shortfalls** (expenses + debt service exceeding income) are covered by
  automatic investment withdrawals while anything remains; in retirement an
  additional `withdrawalRate`/12 of the portfolio is drawn each month.
- **Warnings** key off **cash**, not net worth: `savingsDepleted` = cash < 0
  with no investments left; `wealthWarning` = cash < 0 with investments
  available. A student-loan-driven negative _net worth_ is a red wash on the
  chart but not a "depleted" state.

## 3. Inflation: recorded euro-area HICP + ECB target

Presets use `mode: 'yearlyTable'` with euro-area HICP annual averages
1996–2025 (Eurostat, rounded to 0.1 pp) and 2.0% (the ECB target) for every
year from 2026 on. Base year is fixed at **2026** — the year the preset
amounts were calibrated in.

Selected values: 2008 `3.3%` · 2009 `0.3%` · 2015 `0.2%` · **2022 `8.4%`** ·
2023 `5.4%` · 2024 `2.4%` · 2025 `2.1%` · 2026+ `2.0%`.

Why it matters visibly:

- Pre-2026 amounts are deflated through the _actual_ price history, so the
  2022 energy-shock spike appears as a kink in every nominal series.
- Fixed nominal loan payments are correctly _heavier in real terms_ before
  2026 (a 2019 payment of €215 is ≈ €250 in 2026 euros) — an economic reality
  the flat-rate model hid.
- The user can still switch to a flat rate: editing the inflation input in the
  drawer flips `mode` to `'single'` (and says so).

**Display default is `real` ("Today's €").** A century of 2% compounding makes
nominal charts exponential — the working years flatten into an unreadable
sliver next to the retirement decades. Real values keep €1 comparable across
the whole timeline; the FIRE math is mode-consistent either way.

## 4. Chart default window

Default zoom is **ages 18–92** (`minMonth: 216, maxMonth: 1104`). Months 0–216
are a flat zero line (children have no cash flow) and past 92 nothing new
happens in any preset; the old 0–100 default spent ~20% of the plot on
emptiness. "Reset Zoom" still exposes the full 100 years.

## 5. Economic assumptions (2026 vintage)

Nominal, net of fees. With 2% inflation ahead, subtract 2 pp for the real
rate.

| Assumption                   | Value                                                     | Rationale                                                                      |
| ---------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Global equity ETF            | **6.5%**                                                  | ≈ 4.5% real — conservative side of the MSCI World long-run range, net of TER   |
| Mixed-asset pension fund     | **4.5%**                                                  | bond-heavy allocation, typical occupational scheme                             |
| Balanced post-exit portfolio | **5.0%**                                                  | wealth-preservation allocation                                                 |
| Savings account              | **2.0%**                                                  | ≈ 0% real — the point the "average" preset makes                               |
| Student loan APR             | 2.9–4.3%                                                  | subsidised EU (2.9%) vs NL/UK-style tuition debt (4.3%)                        |
| SME business loan APR        | **6.9%**                                                  | 2026 euro-area SME lending                                                     |
| Car loan APR                 | **6.5%**                                                  | euro-area consumer auto credit                                                 |
| Credit card / consumer APR   | 14.9–21.9%                                                | phone financing vs revolving card debt                                         |
| Safe withdrawal rate         | 4% (3.5% for a 50-year horizon)                           | Trinity-style baseline; the investor retires at 45 and needs the stricter rate |
| State pension                | €950–1,800/mo net, from 67 (68 for the investor's cohort) | replacement scaled to each archetype's contribution record                     |

Salary levels are net Western/Central-European figures (Germany/Netherlands/
France band): entry €2,100–2,300, senior specialist €3,300–3,600, senior tech
€4,600–6,000, median equivalised disposable income ≈ €2,300.

## 6. The six presets — extremal archetypes

Each preset states: who they are, the data, why the numbers, and the
**verified outcome** (from the simulation-backed tests in
`tests/store/presets.test.ts`; all figures in real 2026 euros).

Overview (simulated 2026-07):

| Preset      | Archetype         | dob (age in 2026) | FIRE age | Net worth low     | NW at 67 | Money runs out |
| ----------- | ----------------- | ----------------- | -------- | ----------------- | -------- | -------------- |
| worker      | Steady employee   | 1994 (32)         | 64       | −€15K @ 22        | €1.07M   | never          |
| investor    | FIRE extremist    | 1992 (34)         | **37**   | never negative    | €1.90M   | never          |
| businessman | Founder           | 1988 (38)         | 50       | **−€70K @ 32**    | €1.59M   | never          |
| loaner      | Indebted graduate | 2000 (26)         | 63       | **−€50K @ 24**    | €755K    | never          |
| gig         | Platform worker   | 1998 (28)         | never    | (slides after 67) | €186K    | **~85**        |
| average     | Median European   | 1985 (41)         | never    | (slides after 67) | €159K    | **~87**        |

The ordering at 67 (investor > founder > worker > graduate ≫ average/gig) and
each story shape below are pinned by tests.

### 6.1 `worker` — the steady middle (benchmark)

A normal salaried career done right: four pay phases, a small subsidised
student loan, pension from 25, ETF plan from 28, raised at 35. The baseline
the extremes are read against.

| Entry                                                | Amount (net €/mo)             | Window         | Why                                                                                                           |
| ---------------------------------------------------- | ----------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------- |
| Salary junior → mid → senior → lead                  | 2,300 → 2,900 → 3,600 → 4,200 | 22–27–33–45–67 | net Western-EU salary band for a specialist career                                                            |
| State pension                                        | 1,800                         | 67–            | ≈ 45% net replacement, full contribution record                                                               |
| Rent shared → 1-bed                                  | 650 → 1,050                   | 22–27 → 27–    | moves out alone with the first promotion                                                                      |
| Groceries / transport / health / utilities / leisure | 400 / 150 / 150 / 200 / 250   | 22–            | Eurostat-typical single-household structure                                                                   |
| Student loan                                         | €12,000 @ 2.9%, €215/mo       | 22–28          | subsidised EU debt, ~5-year payoff                                                                            |
| Occupational pension                                 | 200 incl. match @ 4.5%        | 25–67          | typical scheme (calibrated so junior years stay cash-positive despite the real weight of early loan payments) |
| Global ETF plan                                      | 300 → 500 @ 6.5%              | 28–35 → 35–67  | savings rate rises with seniority                                                                             |
| Safety rule                                          | 6 × €2,200                    | from 25        | standard guidance                                                                                             |

**Outcome (verified):** zero negative-cash-flow months across the whole
working life; net worth briefly −€15K at 22 (the student debt), then a smooth
climb; FIRE at 64, three years before retiring at 67 — grade B, "retiring on
schedule". €720K invested at 67.

### 6.2 `investor` — best case: the FIRE extremist

High tech income, fixed costs frozen at junior-engineer level, 40–55% of net
income invested from day one. Rents by choice — no mortgage (see §7). Quits
work at 45; the conservative 3.5% withdrawal carries a 50-year retirement.

| Entry                                           | Amount (net €/mo)            | Window      | Why                                               |
| ----------------------------------------------- | ---------------------------- | ----------- | ------------------------------------------------- |
| Tech salary junior → senior → staff             | 3,400 → 4,600 → 6,000        | 24–27–32–45 | net tech-hub band incl. equity                    |
| Annual bonus                                    | 8,000/yr                     | 28–45       | paid every December — visible spikes in cash flow |
| State pension (reduced)                         | 1,300                        | 68–         | only ~21 contribution years                       |
| Rent room → modest 1-bed                        | 700 → 1,000                  | 24–30 → 30– | deliberate lifestyle ceiling                      |
| Groceries / bike / health / utilities / leisure | 350 / 80 / 130 / 140 / 200   | 24–         | frugal by design                                  |
| Global ETF, three phases                        | 1,400 → 2,500 → 3,400 @ 6.5% | 24–27–32–45 | contribution tracks salary                        |
| Occupational pension                            | 250 @ 4.5%                   | 24–45       | employer scheme                                   |
| Safety rule                                     | 6 × €1,600                   | from 25     |                                                   |

**Outcome (verified):** financially independent at **37** (grade A), €1.15M
invested at 67, never depletes, still a millionaire at 92. The negative
cash-flow months from 45–50 are the deliberate pre-pension bridge, covered by
automatic portfolio withdrawals.

### 6.3 `businessman` — high risk, high reward: the founder

The only preset that uses a **one-time event**. Quits a €2,600 salary at 29,
draws €1,800 through four lean years while servicing an €80K loan at 6.9% —
net worth bottoms at **−€70K at 32** (the valley of death, a visible red
zone). Profits from 33, catches up on investing hard, sells the company at 50
for a net €400K, consults half-heartedly to 55, then spends their wealth.

| Entry                             | Amount (net €/mo)            | Window      | Why                                     |
| --------------------------------- | ---------------------------- | ----------- | --------------------------------------- |
| Salary before founding            | 2,600                        | 24–29       |                                         |
| Founder draw (lean years)         | 1,800                        | 29–33       | pays themselves below their old salary  |
| Business profit distribution      | 8,000                        | 33–50       | net SME owner income, established phase |
| Consulting post-exit              | 2,500                        | 50–55       |                                         |
| State pension (minimal)           | 950                          | 67–         | self-employed minimal contributions     |
| Living costs → family & lifestyle | 1,800 → 3,200                | 24–33 → 33– | lifestyle follows success               |
| Business loan                     | €80,000 @ 6.9%, €1,600/mo    | 29–36       | 2026 SME rate, ~5-year payoff           |
| Global ETF                        | 2,500 @ 6.5%                 | 33–50       | late start, aggressive catch-up         |
| Private pension                   | 400 @ 4.5%                   | 34–55       |                                         |
| **Business sale proceeds**        | **€400,000 one-time** @ 5.0% | at 50       | net exit into a balanced portfolio      |
| Safety rule                       | 12 × €3,200                  | from 33     | volatile income needs a deep buffer     |

**Outcome (verified):** valley to −€70K, recovery crossing zero around 38,
step-jump of +€400K at 50, €1.59M at 67, and — uniquely — net worth
_declines_ through retirement (spends 3,200 against a 950 pension): the
founder dies having used their money.

### 6.4 `loaner` (shown as "Student") — the debt start

The recoverable bad start: graduates with **€35K tuition debt + €4K credit
card** (~€40K in the red including the student years' overdraft), digs out
through their 20s, invests late but steadily, and still reaches an ordinary
retirement — the counter-story to both doom and denial.

| Entry                                                | Amount (net €/mo)          | Window        | Why                                                 |
| ---------------------------------------------------- | -------------------------- | ------------- | --------------------------------------------------- |
| Part-time & internships                              | 1,100                      | 21–24         | student poverty is real: cash flow is negative here |
| Salary junior → mid → senior                         | 2,100 → 2,800 → 3,300      | 24–28–40–67   | ordinary specialist track                           |
| State pension                                        | 1,500                      | 67–           | full record                                         |
| Rent room → 1-bed                                    | 550 → 950                  | 21–28 → 28–   |                                                     |
| Groceries / transport / health / utilities / leisure | 320 / 90 / 110 / 130 / 180 | 21–           | lean budget                                         |
| Student loan                                         | €35,000 @ 4.3%, €360/mo    | 24–35         | NL/UK-style tuition debt, 10-year payoff            |
| Credit card                                          | €4,000 @ 21.9%, €180/mo    | 22–25         | graduation moving costs at card rates               |
| Occupational pension                                 | 200 @ 4.5%                 | 28–67         |                                                     |
| Global ETF                                           | 150 → 400 @ 6.5%           | 30–40 → 40–67 | small while the loan dominates, raised after        |
| Safety rule                                          | 3 × €1,800                 | from 28       |                                                     |

**Outcome (verified):** net worth −€50K at 24, positive by 33, FIRE at 63,
€755K at 67. Grade at age 26 is honest and harsh (0% FIRE progress) — the
story is in the recovery curve.

### 6.5 `gig` — worst case: the precarity trap

Fifteen years of platform work: income net of platform fees, **self-paid
health & social insurance (€350/mo — no employer pays half)**, work equipment,
and **zero pension contributions until 36**. An employed logistics job from 35
stabilizes but never repairs the lost years.

| Entry                                               | Amount (net €/mo)                  | Window                | Why                                                          |
| --------------------------------------------------- | ---------------------------------- | --------------------- | ------------------------------------------------------------ |
| Gig platform earnings                               | 1,700                              | 20–35                 | EU platform-worker median, net of fees & costs               |
| Freelance side work                                 | 300                                | 25–35                 |                                                              |
| Logistics job                                       | 2,200                              | 35–67                 | modest but stable, employer covers half of insurance         |
| State pension (patchy record)                       | 1,100                              | 67–                   | 15 missing contribution years                                |
| Rent room → small 1-bed                             | 700 → 1,050                        | 20–30 → 30–           |                                                              |
| Health & social insurance                           | 350 self-paid → 150 employee share | 20–35 → 35–           | the gig premium, made visible as its own line                |
| Groceries / transport / phone / leisure / equipment | 350 / 100 / 60 / 120 / 80          | 20– (equipment to 35) |                                                              |
| Healthcare (older age)                              | 150                                | 67–                   | co-pays rise with age                                        |
| Phone financing                                     | €1,100 @ 14.9%, €55/mo             | 22–24                 | the only credit they get                                     |
| Pension fund + ETF                                  | 100 + 100                          | 36–67                 | first retirement saving at 36 — two lost compounding decades |
| Safety rule                                         | 2 × €1,900                         | from 30               | below-guidance buffer, deliberately                          |

**Outcome (verified):** never reaches FIRE; €135K invested at 67 against a
€880/mo pension gap; **savings run out at ~85**. Net worth scrapes near zero
for two decades — the chart's flatline _is_ the message.

### 6.6 `average` — the statistical mirror

The wake-up-call preset: euro-area **median** net wage, a pension fund at
~6.5% of income, a savings account earning 0% real, one car loan, full
reliance on the state pension. Nothing goes wrong — and it still ends short.

| Entry                                                       | Amount (net €/mo)                 | Window        | Why                                            |
| ----------------------------------------------------------- | --------------------------------- | ------------- | ---------------------------------------------- |
| Wage early → median                                         | 1,900 → 2,300                     | 22–30 → 30–67 | euro-area median equivalised disposable income |
| State pension                                               | 1,500                             | 67–           | ≈ 65% net replacement, EU average              |
| Housing shared → housing & energy                           | 400 → 700                         | 22–30 → 30–   | EU average housing-cost share (~25%)           |
| Groceries / transport / health / utilities / leisure / misc | 400 / 240 / 100 / 170 / 280 / 130 | 22–           | Eurostat consumption structure                 |
| Healthcare (older age)                                      | 180                               | 67–           |                                                |
| Car loan                                                    | €12,000 @ 6.5%, €280/mo           | 35–40         | typical EU car finance                         |
| Pension fund                                                | 150 @ 4.5%                        | 30–67         | the median saver                               |
| Savings account                                             | 100 @ 2.0%                        | 25–67         | Europeans' favourite "investment", ~0% real    |
| Safety rule                                                 | 2 × €2,050                        | from 30       | most households hold < 3 months                |

**Outcome (verified):** never reaches FIRE (6% progress at 41 → grade F —
that _is_ the wake-up call); €151K total at 67 against a €730/mo gap;
**money runs out at ~87**. Paycheck-to-paycheck is visible as a cash-flow
line that hugs zero for 45 years.

## 7. Gaps found during the audit

### Fixed in this rework

1. **Loan payments never reached cash flow.** The engine ignored
   `monthlyPayment` entirely — while the Loan form promised the opposite.
   Presets papered over it in three inconsistent ways (loaner duplicated
   payments as expenses; investor duplicated the mortgage; worker/gig/average
   didn't charge them at all). → Engine now pays loans from cash; duplicate
   expense lines removed; test-guarded.
2. **"Net Worth" was only cash.** A user with €1M invested and a loan showed
   the same "net worth" as one with neither. → Now cash + investments − debt.
3. **Loans kept charging after payoff** when the recurrence window outlived
   the balance (investor's mortgage window was 5 years longer than its
   amortization). → Payments stop at payoff with a partial final payment.
4. **Boundary double-counting:** every salary transition month counted both
   the old and new salary (inclusive `end` at `age*12` + next `start` at
   `age*12`). The loaner preset stacked both salaries _permanently_ (+€3,400/mo
   of phantom income). → `until()` convention + overlap test.
5. **Tax incoherence:** some presets pretended gross-with-tax-expense, others
   net. → All net, documented.
6. **Double-counted returns:** investor's flat €650/mo "dividend income"
   forever, on top of the same portfolio's growth rate. → Removed; total
   return lives in the rate.
7. **Flat 2.5–3% inflation invented numbers** while the engine supported
   yearly tables. → Recorded HICP + ECB target.
8. **No state pensions** (except one preset) — unrealistic for any European
   projection and made every retirement look worse than reality. → All six.
9. **Optimistic returns** (9–10% "European stock portfolio" / "Growth ETF").
   → 4.5–6.5% nominal, sourced.
10. **Safety-rule amounts drifted from actual expenses** (e.g. rule said
    €8,300/mo against €3,500 of modeled expenses). → Aligned to each preset's
    real expense base.
11. **Default view wasted the plot** (0–100 years, 20% flat zero; nominal
    exponential blow-up). → Ages 18–92, real euros.
12. **Unused schema paths:** `one_time` recurrence and investment `principal`
    had zero coverage in presets (and principal semantics were undefined). →
    Founder's exit exercises both; semantics documented (§2).

### Known limitations (accepted, documented)

- **Contributions are unconditional.** Investment plans keep contributing even
  in months where cash flow is negative (the engine then withdraws to cover
  the gap — net effect is churn, not error). Acceptable at demo granularity.
- **No property assets.** A mortgage without the house it buys would show as
  pure negative net worth, so presets model housing as rent. A `homeValue`
  asset type is the right fix (backlog).
- **Returns are deterministic.** No sequence-of-returns risk; the 3.5–4%
  withdrawal rates embed the safety margin instead (an in-app explainer is on
  the backlog).
- **State pensions are flat real amounts** — no indexation policy modeling,
  no contribution-based accrual formula.
- **FIRE grade ignores pension income** (25× expenses assumes the portfolio
  carries everything). This makes the D/F grades of the cautionary presets
  slightly harsher than their simulated reality — directionally right for the
  product's message, noted for a future "pension-adjusted FIRE" refinement.
- **Preset amounts are a Western/Central-EU band**, not any single country;
  a currency/locale selector is on the product backlog.

## 8. Regression guardrails

`tests/store/presets.test.ts` pins both integrity and narrative:

- structural: 1,200 finite months per preset; no overlapping monthly
  employment incomes; no loan-payment expense duplicates; state pension in
  every preset; HICP table + real display + 18-year zoom.
- narrative: worker has zero negative cash-flow months and FIREs in 60–66;
  investor FIREs ≤ 40 and never depletes; founder dips below −€40K then jumps
  ≥ €250K at 50; student is < −€30K at 24 and positive by 33; gig and average
  deplete between 75 and 95; wealth-at-67 ordering.

`tests/state/loans-cashflow.test.ts` pins the engine contract: payment
timing, payoff stop, partial final payment, interest bounds, the net-worth
identity, and that depletion flags key off cash rather than debt-driven
negative net worth.
