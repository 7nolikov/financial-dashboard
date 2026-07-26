import type { AgeMonth, CoreState, InflationConfig, PresetName, Recurrence } from './store';

/**
 * Preset data — six archetypes spanning the extremes of European financial
 * life in 2026. The full data design (conventions, sources, per-preset
 * narratives and verified outcomes) lives in docs/DATA_DESIGN.md.
 *
 * Conventions in force here:
 *  - All amounts are MONTHLY and NET of income tax & social contributions,
 *    expressed in BASE_YEAR (2026) euros. The engine indexes them to nominal
 *    euros with the inflation table below. Taxes are therefore never modeled
 *    as expense lines.
 *  - Loan principal & payment are contractual nominal amounts (not indexed).
 *    The engine subtracts payments from cash flow — loan payments are never
 *    duplicated as expense entries.
 *  - Income phases are contiguous, non-overlapping segments: each phase ends
 *    the month before the next begins (see `until()`), so no month is ever
 *    double-counted.
 *  - Every preset carries a state pension from its statutory age — no
 *    European lifetime projection is realistic without one.
 *  - Investment `principal` is an opening balance / windfall entering the plan
 *    from outside tracked cash flow (used for the entrepreneur's exit).
 */

export const STATE_VERSION = 1;

/** All preset amounts are calibrated in euros of this year. */
export const BASE_YEAR = 2026;

/**
 * Euro-area HICP annual inflation, 1996–2025 (Eurostat annual averages,
 * rounded to 0.1pp). Because preset amounts are 2026 euros, the engine
 * deflates them back through the *actual* price history — the 2022 energy
 * shock is visible as a kink in every nominal series.
 */
const EU_HICP: Record<number, number> = {
  1996: 0.022,
  1997: 0.017,
  1998: 0.012,
  1999: 0.011,
  2000: 0.021,
  2001: 0.024,
  2002: 0.023,
  2003: 0.021,
  2004: 0.022,
  2005: 0.022,
  2006: 0.022,
  2007: 0.021,
  2008: 0.033,
  2009: 0.003,
  2010: 0.016,
  2011: 0.027,
  2012: 0.025,
  2013: 0.014,
  2014: 0.004,
  2015: 0.002,
  2016: 0.002,
  2017: 0.015,
  2018: 0.018,
  2019: 0.012,
  2020: 0.003,
  2021: 0.026,
  2022: 0.084,
  2023: 0.054,
  2024: 0.024,
  2025: 0.021,
};

/** Historical HICP where recorded; the 2% ECB target for every future year. */
function euInflationTable(): Record<number, number> {
  const table: Record<number, number> = { ...EU_HICP };
  for (let y = BASE_YEAR; y <= 2130; y++) table[y] = 0.02;
  return table;
}

const inflationDefaults = (): InflationConfig => ({
  mode: 'yearlyTable',
  baseYear: BASE_YEAR,
  singleRate: 0.02, // fallback if the user switches to a flat rate
  yearlyRates: euInflationTable(),
  // "Today's €" by default: real values stay comparable across a century;
  // nominal values explode exponentially and dwarf the working years.
  display: { seriesMode: 'real' },
});

// Expected NOMINAL annual returns, net of fees (2026 vintage — see
// docs/DATA_DESIGN.md §5 for sourcing):
const RETURN_EQUITY = 0.065; // global equity ETF: ~4.5% real + 2% inflation
const RETURN_PENSION = 0.045; // mixed-asset pension fund
const RETURN_DEPOSIT = 0.02; // savings account: ~0% real
const RETURN_BALANCED = 0.05; // post-exit diversified portfolio

// Default viewport: ages 18–92 — the part of a life with money in it. The
// first 18 years are a flat zero line; "Reset Zoom" still shows all 100.
const CHART_DEFAULT = { zoom: { minMonth: 18 * 12, maxMonth: 92 * 12 } };

const am = (age: number): AgeMonth => ({ ageYears: age, monthIndex: age * 12 });

/** End marker: the month BEFORE `age` starts. Recurrence ends are inclusive,
 * so a phase ending with `until(28)` and one starting at `am(28)` never
 * overlap — the old presets double-counted exactly that boundary month. */
const until = (age: number): AgeMonth => ({ ageYears: age - 1, monthIndex: age * 12 - 1 });

/** Monthly flow active from `fromAge` (inclusive) until `toAge` (exclusive). */
const monthly = (fromAge: number, toAge?: number): Recurrence => ({
  kind: 'recurring',
  start: am(fromAge),
  ...(toAge == null ? {} : { end: until(toAge) }),
  everyMonths: 1,
});

/** Once-a-year flow (e.g. an annual bonus), first paid at `fromAge`. */
const yearly = (fromAge: number, toAge: number): Recurrence => ({
  kind: 'recurring',
  start: am(fromAge),
  end: until(toAge),
  everyMonths: 12,
});

const once = (age: number): Recurrence => ({ kind: 'one_time', at: am(age) });

export const presets: Record<PresetName, () => CoreState> = {
  /**
   * WORKER — "Steady career employee". The stable middle: a normal salaried
   * career with four pay phases, disciplined but unspectacular saving.
   * Expected shape: smooth net-worth climb, FIRE just before the statutory
   * retirement age. The benchmark the other extremes are read against.
   */
  worker: (): CoreState => ({
    version: STATE_VERSION,
    dobISO: '1994-01-01', // age 32 in 2026 — mid-career
    incomes: [
      {
        id: 'inc-junior',
        label: 'Salary (junior)',
        amount: 2300, // net ≈ €40k gross, Western-EU entry level
        recurrence: monthly(22, 27),
        category: 'employment',
      },
      {
        id: 'inc-mid',
        label: 'Salary (mid-level)',
        amount: 2900,
        recurrence: monthly(27, 33),
        category: 'employment',
      },
      {
        id: 'inc-senior',
        label: 'Salary (senior)',
        amount: 3600,
        recurrence: monthly(33, 45),
        category: 'employment',
      },
      {
        id: 'inc-lead',
        label: 'Salary (team lead)',
        amount: 4200,
        recurrence: monthly(45, 67),
        category: 'employment',
      },
      {
        id: 'inc-pension',
        label: 'State pension',
        amount: 1800, // ≈ 45% net replacement of final salary
        recurrence: monthly(67),
        category: 'government',
      },
    ],
    expenses: [
      {
        id: 'exp-rent-shared',
        label: 'Rent (shared flat)',
        amount: 650,
        recurrence: monthly(22, 27),
      },
      { id: 'exp-rent', label: 'Rent (1-bed flat)', amount: 1050, recurrence: monthly(27) },
      { id: 'exp-food', label: 'Groceries & household', amount: 400, recurrence: monthly(22) },
      { id: 'exp-transport', label: 'Transport', amount: 150, recurrence: monthly(22) },
      { id: 'exp-health', label: 'Health & insurance', amount: 150, recurrence: monthly(22) },
      { id: 'exp-utilities', label: 'Utilities & internet', amount: 200, recurrence: monthly(22) },
      { id: 'exp-leisure', label: 'Leisure & travel', amount: 250, recurrence: monthly(22) },
    ],
    loans: [
      {
        id: 'loan-student',
        label: 'Student loan',
        principal: 12000, // subsidised EU student debt
        monthlyPayment: 215, // clears in ~5 years
        recurrence: monthly(22, 28),
        interestRate: 0.029,
        category: 'education',
      },
    ],
    investments: [
      {
        id: 'inv-pension',
        label: 'Occupational pension',
        principal: 0,
        recurringAmount: 200, // incl. employer match
        recurrence: monthly(25, 67),
        model: { type: 'fixed', fixedRate: RETURN_PENSION },
      },
      {
        id: 'inv-etf',
        label: 'Global ETF plan',
        principal: 0,
        recurringAmount: 300,
        recurrence: monthly(28, 35),
        model: { type: 'fixed', fixedRate: RETURN_EQUITY },
      },
      {
        id: 'inv-etf-2',
        label: 'Global ETF plan (raised)',
        principal: 0,
        recurringAmount: 500, // senior salary → higher savings rate
        recurrence: monthly(35, 67),
        model: { type: 'fixed', fixedRate: RETURN_EQUITY },
      },
    ],
    safetySavings: [
      {
        id: 'ss-1',
        label: 'Emergency fund',
        start: am(25),
        monthsCoverage: 6,
        monthlyExpenses: 2200,
      },
    ],
    retirement: { age: 67, withdrawalRate: 0.04 },
    milestones: [],
    inflation: inflationDefaults(),
    chart: CHART_DEFAULT,
  }),

  /**
   * INVESTOR — "FIRE extremist". Best case: high tech income, frugal fixed
   * costs, 50%+ savings rate, rents by choice and invests the difference.
   * Expected shape: steep portfolio climb, financially independent early-40s,
   * quits work at 45 and lives off the portfolio for half a century.
   */
  investor: (): CoreState => ({
    version: STATE_VERSION,
    dobISO: '1992-01-01', // age 34 in 2026
    incomes: [
      {
        id: 'inc-junior',
        label: 'Tech salary (junior)',
        amount: 3400, // net ≈ €60k gross
        recurrence: monthly(24, 27),
        category: 'employment',
      },
      {
        id: 'inc-senior',
        label: 'Tech salary (senior)',
        amount: 4600,
        recurrence: monthly(27, 32),
        category: 'employment',
      },
      {
        id: 'inc-staff',
        label: 'Tech salary (staff)',
        amount: 6000, // net ≈ €115k gross incl. equity
        recurrence: monthly(32, 45),
        category: 'employment',
      },
      {
        id: 'inc-bonus',
        label: 'Annual bonus',
        amount: 8000, // paid once a year
        recurrence: yearly(28, 45),
        category: 'employment',
      },
      {
        id: 'inc-pension',
        label: 'State pension (reduced)',
        amount: 1300, // only ~21 contribution years
        recurrence: monthly(68),
        category: 'government',
      },
    ],
    expenses: [
      {
        id: 'exp-room',
        label: 'Rent (room, shared flat)',
        amount: 700,
        recurrence: monthly(24, 30),
      },
      { id: 'exp-rent', label: 'Rent (modest 1-bed)', amount: 1000, recurrence: monthly(30) },
      { id: 'exp-food', label: 'Groceries & household', amount: 350, recurrence: monthly(24) },
      { id: 'exp-transport', label: 'Bike & transit', amount: 80, recurrence: monthly(24) },
      { id: 'exp-health', label: 'Health insurance', amount: 130, recurrence: monthly(24) },
      { id: 'exp-utilities', label: 'Utilities & internet', amount: 140, recurrence: monthly(24) },
      { id: 'exp-leisure', label: 'Leisure', amount: 200, recurrence: monthly(24) },
    ],
    loans: [], // rents by choice — no mortgage, no consumer debt
    investments: [
      {
        id: 'inv-etf-1',
        label: 'Global ETF (junior years)',
        principal: 0,
        recurringAmount: 1400, // ~41% savings rate from day one
        recurrence: monthly(24, 27),
        model: { type: 'fixed', fixedRate: RETURN_EQUITY },
      },
      {
        id: 'inv-etf-2',
        label: 'Global ETF (senior years)',
        principal: 0,
        recurringAmount: 2500,
        recurrence: monthly(27, 32),
        model: { type: 'fixed', fixedRate: RETURN_EQUITY },
      },
      {
        id: 'inv-etf-3',
        label: 'Global ETF (staff years)',
        principal: 0,
        recurringAmount: 3400, // >55% savings rate at peak
        recurrence: monthly(32, 45),
        model: { type: 'fixed', fixedRate: RETURN_EQUITY },
      },
      {
        id: 'inv-pension',
        label: 'Occupational pension',
        principal: 0,
        recurringAmount: 250,
        recurrence: monthly(24, 45),
        model: { type: 'fixed', fixedRate: RETURN_PENSION },
      },
    ],
    safetySavings: [
      {
        id: 'ss-1',
        label: 'Emergency fund',
        start: am(25),
        monthsCoverage: 6,
        monthlyExpenses: 1600,
      },
    ],
    // Quits salaried work at 45 (income phases end there); official withdrawal
    // phase starts at 50 with a conservative 3.5% for the 40+ year horizon.
    retirement: { age: 50, withdrawalRate: 0.035 },
    milestones: [],
    inflation: inflationDefaults(),
    chart: CHART_DEFAULT,
  }),

  /**
   * BUSINESSMAN — "Entrepreneur". High risk, high reward: quits a salary at
   * 29, burns savings through four lean startup years while servicing an
   * €80k business loan (net worth dips deep below zero in the early 30s),
   * then high profits and a €400k exit at 50.
   * Expected shape: valley of death → steep recovery → step-jump at the exit.
   */
  businessman: (): CoreState => ({
    version: STATE_VERSION,
    dobISO: '1988-01-01', // age 38 in 2026 — deep in the growth phase
    incomes: [
      {
        id: 'inc-salary',
        label: 'Salary (before founding)',
        amount: 2600,
        recurrence: monthly(24, 29),
        category: 'employment',
      },
      {
        id: 'inc-draw',
        label: 'Founder draw (lean years)',
        amount: 1800, // pays themselves less than their old salary
        recurrence: monthly(29, 33),
        category: 'business',
      },
      {
        id: 'inc-profit',
        label: 'Business profit distribution',
        amount: 8000, // net of corporate & personal tax
        recurrence: monthly(33, 50),
        category: 'business',
      },
      {
        id: 'inc-consulting',
        label: 'Consulting (post-exit)',
        amount: 2500,
        recurrence: monthly(50, 55),
        category: 'business',
      },
      {
        id: 'inc-pension',
        label: 'State pension (minimal)',
        amount: 950, // self-employed: minimal statutory contributions
        recurrence: monthly(67),
        category: 'government',
      },
    ],
    expenses: [
      { id: 'exp-living', label: 'Living costs', amount: 1800, recurrence: monthly(24, 33) },
      { id: 'exp-family', label: 'Family & lifestyle', amount: 3200, recurrence: monthly(33) },
    ],
    loans: [
      {
        id: 'loan-business',
        label: 'Business loan',
        principal: 80000, // 2026 SME lending rate
        monthlyPayment: 1600, // clears in ~5 years
        recurrence: monthly(29, 36),
        interestRate: 0.069,
        category: 'business',
      },
    ],
    investments: [
      {
        id: 'inv-etf',
        label: 'Global ETF plan',
        principal: 0,
        recurringAmount: 2500, // catching up: nothing invested before 33
        recurrence: monthly(33, 50),
        model: { type: 'fixed', fixedRate: RETURN_EQUITY },
      },
      {
        id: 'inv-pension',
        label: 'Private pension',
        principal: 0,
        recurringAmount: 400,
        recurrence: monthly(34, 55),
        model: { type: 'fixed', fixedRate: RETURN_PENSION },
      },
      {
        id: 'inv-exit',
        label: 'Business sale proceeds',
        principal: 400000, // net exit, reinvested in a balanced portfolio
        recurrence: once(50),
        model: { type: 'fixed', fixedRate: RETURN_BALANCED },
      },
    ],
    safetySavings: [
      {
        id: 'ss-1',
        label: 'Owner reserve',
        start: am(33),
        monthsCoverage: 12, // volatile income needs a deep buffer
        monthlyExpenses: 3200,
      },
    ],
    retirement: { age: 55, withdrawalRate: 0.04 },
    milestones: [],
    inflation: inflationDefaults(),
    chart: CHART_DEFAULT,
  }),

  /**
   * LOANER (shown as "Student") — "Graduate with debt". Debt-start extreme:
   * enters working life ~€39k in the red (student loan + credit card), digs
   * out through their late 20s, invests late but steadily.
   * Expected shape: net worth starts deep negative, crosses zero around 33,
   * modest but respectable finish. The recoverable bad start.
   */
  loaner: (): CoreState => ({
    version: STATE_VERSION,
    dobISO: '2000-01-01', // age 26 in 2026 — mid-payoff
    incomes: [
      {
        id: 'inc-parttime',
        label: 'Part-time & internships',
        amount: 1100,
        recurrence: monthly(21, 24),
        category: 'employment',
      },
      {
        id: 'inc-junior',
        label: 'Salary (junior)',
        amount: 2100,
        recurrence: monthly(24, 28),
        category: 'employment',
      },
      {
        id: 'inc-mid',
        label: 'Salary (mid-level)',
        amount: 2800,
        recurrence: monthly(28, 40),
        category: 'employment',
      },
      {
        id: 'inc-senior',
        label: 'Salary (senior)',
        amount: 3300,
        recurrence: monthly(40, 67),
        category: 'employment',
      },
      {
        id: 'inc-pension',
        label: 'State pension',
        amount: 1500,
        recurrence: monthly(67),
        category: 'government',
      },
    ],
    expenses: [
      {
        id: 'exp-room',
        label: 'Rent (room, shared flat)',
        amount: 550,
        recurrence: monthly(21, 28),
      },
      { id: 'exp-rent', label: 'Rent (1-bed flat)', amount: 950, recurrence: monthly(28) },
      { id: 'exp-food', label: 'Groceries & household', amount: 320, recurrence: monthly(21) },
      { id: 'exp-transport', label: 'Transport', amount: 90, recurrence: monthly(21) },
      { id: 'exp-health', label: 'Health & insurance', amount: 110, recurrence: monthly(21) },
      { id: 'exp-utilities', label: 'Utilities & phone', amount: 130, recurrence: monthly(21) },
      { id: 'exp-leisure', label: 'Leisure', amount: 180, recurrence: monthly(21) },
    ],
    loans: [
      {
        id: 'loan-student',
        label: 'Student loan',
        principal: 35000, // NL/UK-style tuition debt — the "debt generation"
        monthlyPayment: 360, // ~10-year payoff
        recurrence: monthly(24, 35),
        interestRate: 0.043,
        category: 'education',
      },
      {
        id: 'loan-credit',
        label: 'Credit card',
        principal: 4000, // furniture + moving costs at graduation
        monthlyPayment: 180, // ~2.5-year payoff at card rates
        recurrence: monthly(22, 25),
        interestRate: 0.219,
        category: 'credit',
      },
    ],
    investments: [
      {
        id: 'inv-pension',
        label: 'Occupational pension',
        principal: 0,
        recurringAmount: 200,
        recurrence: monthly(28, 67),
        model: { type: 'fixed', fixedRate: RETURN_PENSION },
      },
      {
        id: 'inv-etf',
        label: 'Global ETF plan',
        principal: 0,
        recurringAmount: 150, // starts small while the loan dominates
        recurrence: monthly(30, 40),
        model: { type: 'fixed', fixedRate: RETURN_EQUITY },
      },
      {
        id: 'inv-etf-2',
        label: 'Global ETF plan (raised)',
        principal: 0,
        recurringAmount: 400, // debt gone + senior salary
        recurrence: monthly(40, 67),
        model: { type: 'fixed', fixedRate: RETURN_EQUITY },
      },
    ],
    safetySavings: [
      {
        id: 'ss-1',
        label: 'Emergency fund',
        start: am(28),
        monthsCoverage: 3,
        monthlyExpenses: 1800,
      },
    ],
    retirement: { age: 67, withdrawalRate: 0.04 },
    milestones: [],
    inflation: inflationDefaults(),
    chart: CHART_DEFAULT,
  }),

  /**
   * GIG — "Platform worker". Precarity extreme: 15 years of platform work
   * with self-paid insurance and zero pension contributions, then a modest
   * employed job from 35. First retirement savings at 36.
   * Expected shape: net worth scrapes zero for two decades; the state pension
   * alone can't carry retirement, and savings run out in the late 70s.
   */
  gig: (): CoreState => ({
    version: STATE_VERSION,
    dobISO: '1998-01-01', // age 28 in 2026 — peak gig demographic
    incomes: [
      {
        id: 'inc-gig',
        label: 'Gig platform earnings',
        amount: 1700, // net of platform fees & vehicle costs
        recurrence: monthly(20, 35),
        category: 'self-employment',
      },
      {
        id: 'inc-side',
        label: 'Freelance side work',
        amount: 300,
        recurrence: monthly(25, 35),
        category: 'self-employment',
      },
      {
        id: 'inc-job',
        label: 'Logistics job',
        amount: 2200, // finally employed — modest but stable
        recurrence: monthly(35, 67),
        category: 'employment',
      },
      {
        id: 'inc-pension',
        label: 'State pension (patchy record)',
        amount: 1100, // 15 years of missing contributions
        recurrence: monthly(67),
        category: 'government',
      },
    ],
    expenses: [
      {
        id: 'exp-room',
        label: 'Rent (room, shared flat)',
        amount: 700,
        recurrence: monthly(20, 30),
      },
      { id: 'exp-rent', label: 'Rent (small 1-bed)', amount: 1050, recurrence: monthly(30) },
      { id: 'exp-food', label: 'Groceries & household', amount: 350, recurrence: monthly(20) },
      {
        id: 'exp-transport',
        label: 'Transport & bike upkeep',
        amount: 100,
        recurrence: monthly(20),
      },
      {
        id: 'exp-insurance-self',
        label: 'Health & social insurance (self-paid)',
        amount: 350, // the gig premium: no employer pays half
        recurrence: monthly(20, 35),
      },
      {
        id: 'exp-insurance-emp',
        label: 'Health insurance (employee share)',
        amount: 150,
        recurrence: monthly(35),
      },
      { id: 'exp-phone', label: 'Phone & internet', amount: 60, recurrence: monthly(20) },
      { id: 'exp-leisure', label: 'Leisure', amount: 120, recurrence: monthly(20) },
      {
        id: 'exp-equipment',
        label: 'Work equipment & repairs',
        amount: 80,
        recurrence: monthly(20, 35),
      },
      {
        id: 'exp-elder-health',
        label: 'Healthcare (older age)',
        amount: 150,
        recurrence: monthly(67),
      },
    ],
    loans: [
      {
        id: 'loan-phone',
        label: 'Phone financing',
        principal: 1100,
        monthlyPayment: 55, // ~2-year consumer credit
        recurrence: monthly(22, 25),
        interestRate: 0.149,
        category: 'credit',
      },
    ],
    investments: [
      {
        id: 'inv-pension',
        label: 'Pension fund (late start)',
        principal: 0,
        recurringAmount: 100, // first retirement saving at 36
        recurrence: monthly(36, 67),
        model: { type: 'fixed', fixedRate: RETURN_PENSION },
      },
      {
        id: 'inv-etf',
        label: 'ETF savings plan',
        principal: 0,
        recurringAmount: 100,
        recurrence: monthly(36, 67),
        model: { type: 'fixed', fixedRate: RETURN_EQUITY },
      },
    ],
    safetySavings: [
      {
        id: 'ss-1',
        label: 'Emergency fund (target)',
        start: am(30),
        monthsCoverage: 2,
        monthlyExpenses: 1900,
      },
    ],
    retirement: { age: 67, withdrawalRate: 0.04 },
    milestones: [],
    inflation: inflationDefaults(),
    chart: CHART_DEFAULT,
  }),

  /**
   * AVERAGE — "Median European". The statistical mirror: median net wage,
   * near-zero savings rate, one pension fund and a savings account, a car
   * loan in the 30s, full reliance on the state pension.
   * Expected shape: net worth crawls sideways for 45 years, then the
   * retirement gap eats the small pot — money runs out in the early 80s.
   * This is the wake-up-call preset.
   */
  average: (): CoreState => ({
    version: STATE_VERSION,
    dobISO: '1985-01-01', // age 41 in 2026 — median EU adult
    incomes: [
      {
        id: 'inc-early',
        label: 'Wage (early career)',
        amount: 1900,
        recurrence: monthly(22, 30),
        category: 'employment',
      },
      {
        id: 'inc-median',
        label: 'Median net wage',
        amount: 2300, // euro-area median equivalised disposable income
        recurrence: monthly(30, 67),
        category: 'employment',
      },
      {
        id: 'inc-pension',
        label: 'State pension',
        amount: 1500, // ~65% net replacement — EU average
        recurrence: monthly(67),
        category: 'government',
      },
    ],
    expenses: [
      {
        id: 'exp-housing-early',
        label: 'Housing (shared)',
        amount: 400,
        recurrence: monthly(22, 30),
      },
      { id: 'exp-housing', label: 'Housing & energy', amount: 700, recurrence: monthly(30) },
      { id: 'exp-food', label: 'Groceries', amount: 400, recurrence: monthly(22) },
      { id: 'exp-transport', label: 'Transport & car costs', amount: 240, recurrence: monthly(22) },
      { id: 'exp-health', label: 'Health co-pays', amount: 100, recurrence: monthly(22) },
      { id: 'exp-utilities', label: 'Utilities & phone', amount: 170, recurrence: monthly(22) },
      { id: 'exp-leisure', label: 'Leisure & dining', amount: 280, recurrence: monthly(22) },
      { id: 'exp-misc', label: 'Clothing & misc', amount: 130, recurrence: monthly(22) },
      {
        id: 'exp-elder-health',
        label: 'Healthcare (older age)',
        amount: 180,
        recurrence: monthly(67),
      },
    ],
    loans: [
      {
        id: 'loan-car',
        label: 'Car loan',
        principal: 12000,
        monthlyPayment: 280, // ~4-year payoff
        recurrence: monthly(35, 40),
        interestRate: 0.065,
        category: 'car',
      },
    ],
    investments: [
      {
        id: 'inv-pension',
        label: 'Pension fund',
        principal: 0,
        recurringAmount: 150, // ~6.5% of net income — the EU median saver
        recurrence: monthly(30, 67),
        model: { type: 'fixed', fixedRate: RETURN_PENSION },
      },
      {
        id: 'inv-savings',
        label: 'Savings account',
        principal: 0,
        recurringAmount: 100, // Europeans' favourite "investment"
        recurrence: monthly(25, 67),
        model: { type: 'fixed', fixedRate: RETURN_DEPOSIT },
      },
    ],
    safetySavings: [
      {
        id: 'ss-1',
        label: 'Emergency fund',
        start: am(30),
        monthsCoverage: 2, // most Europeans hold under 3 months of buffer
        monthlyExpenses: 2050,
      },
    ],
    retirement: { age: 67, withdrawalRate: 0.04 },
    milestones: [],
    inflation: inflationDefaults(),
    chart: CHART_DEFAULT,
  }),
};
