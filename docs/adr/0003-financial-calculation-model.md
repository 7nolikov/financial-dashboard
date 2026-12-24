# ADR-0003: Financial calculation model

- Status: Accepted
- Date: 2026-12-24
- Depends on: [ADR-0001](0001-platform-characteristics-goals.md), [ADR-0002](0002-technology-stack.md)

## Context

The current model is built around FIRE: a target of 25× yearly expenses, a letter grade and a 4% withdrawal
rate. That suits people who save half their income and plan to live off a portfolio. Most people have a
salary, rent or a mortgage, some debt, modest savings and a state pension. For them the model asks the wrong
question and gives misleading answers:

- the 25× target ignores the state pension, usually their main retirement income;
- it simulates life from birth, so today's savings are guessed instead of entered;
- homes are left out, and a loan lowers net worth without showing what it bought;
- a workplace pension can be spent at 35, although it is locked in reality.

## Decision

### The question the app answers

> **Will my money cover my life, and if not, when does it fall short and by how much?**

FIRE is removed from the product: the target, date, progress bar, letter grade, confetti and withdrawal rate.
No replacement score is added. A person gets answers, not a mark.

### Headline results

These are the only headline results. Each has one implementation in `src/engine/`.

| Result                    | Definition                                                                                                                                           |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Monthly margin**        | Average over the next 12 months of income − expenses − debt payments, before saving. Averaging stops a yearly bonus from looking like monthly pay.   |
| **Safety buffer**         | Cash today ÷ average monthly expenses and debt payments over the next 12 months, shown in months. The default target is 3 months and can be changed. |
| **Debt-free age**         | Age in the month the last debt reaches zero.                                                                                                         |
| **Retirement income gap** | Average over the first 12 months in which both retirement and the state pension have started: expenses + debt payments − income. Zero if negative.   |
| **Money lasts until**     | Age in the first month with a shortfall, or "past your planning age" if there is none.                                                               |

A **shortfall** is a month that ends with cash below zero after all accessible investments are sold. The app
shows the first one, its largest depth and how many months it lasts, because a brief gap at 35 and running
out at 82 are different problems.

The default planning age is **95**, adjustable from 85 to 100. It is deliberately longer than an average
lifespan, since outliving savings is the risk being tested.

### Starting point

- The projection starts in the plan's **as-of month**, not at birth. Nothing earlier is simulated.
- The user enters today's balances: cash, each investment, each debt and, if they own one, their home.
- If the as-of month is over 6 months old, the app asks the user to update the balances.
- All amounts are entered in as-of-month euros, net of tax.

### Monthly steps

Every month runs in this exact order. Month 1 is the first month after the opening balances.

1. **Growth.** Each investment, cash and the home grow on their opening balance.
2. **Income** is added to cash. Employment income stops in the month retirement age is reached. A state
   pension starts at its own age, so a gap between the two stays visible.
3. **Expenses and debt payments** are taken from cash.
4. **One-off events** are applied: loan proceeds, home purchase and home sale.
5. **Saving.** Planned investment contributions are made only from cash above zero. If there is not enough,
   the contribution is reduced and the app says so.
6. **Cover a deficit.** If cash is below zero, accessible investments are sold, in proportion to their
   balances, to bring it to zero and no further.
7. **Shortfall.** Any deficit left stays as negative cash and is reported. Later surpluses repay it. It
   rises with prices, so that inflation does not shrink what is missing. Loan interest is not added, so
   borrowing would cost more, and the app says so. _(Changed 2026-12-24; before, it did not rise.)_

Investments are never sold merely because someone has retired.

### Inflation and growth

- One yearly inflation rate, 2% by default (the ECB target). The recorded inflation table is removed, because
  the past is no longer simulated.
- Prices rise monthly: `index(t) = (1 + inflation)^(t / 12)`. This removes the yearly sawtooth on the chart.
- Income, expenses and contributions follow inflation by default. An entry can be marked as a fixed amount.
- Yearly return `r` becomes `(1 + r)^(1/12) − 1` per month, so 4% entered means 4% after a year.
- Cash earns 0% by default. New investments are prefilled with 4%. Both are editable assumptions, entered
  after fees and tax, and are not forecasts.
- "Today's €" divides by the index for display only. It never changes a result.

### Debts

- Inputs are the remaining balance, yearly rate and monthly payment. The payoff date is **calculated, never
  entered**, so a debt can only disappear by being paid.
- Monthly interest is `yearly rate / 12`, the usual loan convention. Payments are not indexed.
- The final payment is only what is still owed.
- A payment that does not exceed the first month's interest is rejected with an explanation.
- A future loan adds its amount to cash when it starts. The first payment is due one month later.

### Home

- A home is an asset with a value and a growth rate, equal to inflation by default.
- Buying moves cash into the home, so a purchase does not change net worth by itself. Purchase and selling
  costs are ordinary expenses.
- A home counts towards net worth but **never** as money available to spend. "€300K net worth" must not hide
  an empty account.
- It is sold only if the user plans a sale. The proceeds first repay the loan linked to it.

### Two ways to show amounts

One switch changes every amount in the result, the chart and the table together:

- **Today's prices** (default): the amount divided by the price level of its month.
- **With inflation**: the euros of the month itself.

The calculation is the same, so ages and conclusions never change. The monthly margin covers only the next
12 months and is shown at today's prices in both. _(Added 2026-12-24.)_

### Locked pensions

An investment can have an "available from" age. Before it, the money counts towards net worth but cannot
cover a deficit.

### Two cases, not one promise

Every plan is calculated twice:

| Case     | Investment return | Inflation      |
| -------- | ----------------- | -------------- |
| Expected | as entered        | as entered     |
| Cautious | 2 points lower    | 1 point higher |

The result reads "holds in both", "holds only if things go as expected" or "falls short in both". The
cautious case is a stress test chosen for this product, not a probability.

### Example people

The presets become ordinary situations, starting today:

1. Renter on an average wage
2. Homeowner with a mortgage
3. Parent with childcare costs that later end
4. Self-employed person with uneven income and a small pension
5. Person aged 50 with little saved
6. Person aged 62 close to retirement

The investor and founder presets are removed. The average wage and pension come from Eurostat. Other
amounts are round illustrations and are labelled as such in the app; see `DATA_DESIGN.md`. Presets are illustrations and MUST NOT be tuned to produce a dramatic result.

### Details fixed during implementation

- One-off items are left out of the margin, buffer and retirement gap, but not out of the projection.
- Something planned "at age N" by someone who is already N happens in the first month, not in the past.
  When balances are updated later, the app asks which planned events have happened, removes those, and
  asks for the real balance of a loan taken in the meantime. _(Added 2026-12-24.)_
- Pay, pensions and spending rise with prices unless marked as fixed. The app says so beside the result,
  because real pensions can rise more slowly.
- A yearly amount falls in the last month of each year it runs.
- Contributions stop at retirement unless the user sets another age.
- A future loan or home is entered in today's euros and rises with prices (or the home's own growth rate)
  until it starts. From then on the loan and its payment are fixed.
- Repaying a loan from a home sale is not counted as a monthly debt payment.

### Reference examples

Calculated independently of the engine. Each becomes a test. Inflation and growth are 0 unless stated.

| #   | Given                                                                               | Expected                                                                                 |
| --- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| R1  | Expense of €1,000, inflation 2%, after 24 months                                    | €1,000 × 1.02² = €1,040.40                                                               |
| R2  | €10,000 invested at 4%, after 12 months                                             | €10,400.00                                                                               |
| R3  | Debt of €10,000 at 6%, paying €200 a month                                          | €8,149.67 owed after 12 payments; 58 payments in total, the last €136.14                 |
| R4  | Salary €2,400, yearly bonus €1,200, expenses €2,000, debt payment €200              | Margin = 2,400 + 100 − 2,000 − 200 = €300                                                |
| R5  | Cash €3,000, accessible fund €5,000, locked pension €10,000, deficit €1,000 a month | Cash pays months 1–3, the fund months 4–8, first shortfall in month 9; pension untouched |
| R6  | Cash €60,000, loan €200,000, home bought for €240,000                               | Cash €20,000; net worth €60,000 before and after                                         |
| R7  | Cash €0, margin €100, planned contribution €200                                     | €100 contributed; cash €0                                                                |
| R8  | Retiring at 67 with €120,000 cash, spending €1,900, state pension €1,400            | Gap €500; 120,000 ÷ 500 = 240 months; first shortfall at age 87                          |
| R9  | No income, spending €1,000, inflation 2%, 24 months                                 | Short of €24,000 at today's prices, €24,000 × 1.02² = €24,969.60 with inflation          |

### Limits shown to the user

- Tax rules, benefits, divorce, illness and changing loan rates are not modelled.
- Retiring earlier usually lowers a state pension. The app does not calculate this, so the user must update
  the pension amount. For the same reason it does not suggest an "earliest retirement age".
- Real returns vary from year to year. A smooth line hides the damage of bad early years.

### Existing plans

The stored format moves to version 2. Old plans were simulated from birth, so their current balances were
never entered by the user and cannot be trusted. The migration keeps income, expenses, contributions, rates
and debts, keeps a copy of the original, and asks for today's balances before showing any result.

## Alternatives

- **Keep FIRE as an optional tab.** Rejected: it keeps a second set of goals and rules to maintain, and it
  is outside the audience.
- **Keep simulating from birth.** Rejected: it demands a full financial history to estimate a number people
  can read in their banking app.
- **Monte Carlo simulation.** Rejected: percentages of success look precise, but depend on assumptions most
  users cannot judge. Two named cases are easier to understand and to check by hand.
- **Fill the safety buffer before investing.** Rejected: it would silently override the user's plan. The app
  shows the buffer and leaves the choice to them.
- **Count the home as spendable.** Rejected: selling a home is a life decision, not a withdrawal.

## Consequences

- All current preset figures, FIRE tests and FIRE copy are discarded, including the page metadata and share
  text.
- The chart starts today and leads with spendable money (cash + accessible investments). Net worth is
  secondary.
- The data-entry form needs balances, a home, locked pensions, one-off events and fixed amounts.
- The model has more rules, but each one matches something a user can recognise from their own finances.
- "Is my plan good?" no longer has a one-letter answer. This is intended.

## Implementation order

1. Engine in `src/engine/` with tests R1–R9, plus the C1–C8 checks.
2. Version 2 format and migration.
3. Data-entry form.
4. Headline results and chart.
5. Sourced presets and new copy.

Step 1 can be merged without changing what users see. Steps 2–5 are released together, because migrated
plans need the new form to enter balances.
