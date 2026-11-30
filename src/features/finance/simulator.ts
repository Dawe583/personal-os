/**
 * Deterministic net worth & runway projection. No randomness and no network:
 * the same input always yields the same bands, so the fan chart is a pure
 * function of the sliders the user sees.
 */

export const STRESS_IDS = ["none", "clientGap", "drawdown", "expenseJump", "rateHike"] as const;
export type StressId = (typeof STRESS_IDS)[number];

export const MIN_HORIZON = 12;
export const MAX_HORIZON = 60;

export interface SimulatorInput {
  /** Projection length, 12–60 months. */
  months: number;
  /** Cash on hand today, minor units. */
  cashMinor: number;
  /** Invested portfolio value today, minor units. */
  portfolioMinor: number;
  /** Expected monthly income (freelance + recurring), minor units. */
  monthlyIncomeMinor: number;
  /** Fixed monthly outflow incl. subscriptions, minor units. */
  monthlyExpensesMinor: number;
  /** Expected annual portfolio return, percent. */
  expectedReturnPct: number;
  /** Annual portfolio volatility, percent. */
  volatilityPct: number;
  /** Annual inflation, percent — deflates the base path into today's money. */
  inflationPct: number;
  /** One-off FX shock applied to the portfolio, percent (e.g. -10 = CZK +10% stronger). */
  fxShockPct: number;
  stress: StressId;
}

export interface SimulatorPoint {
  /** 1-based month index. */
  month: number;
  /** Total net worth in minor units at the 10th / 50th / 90th percentile. */
  p10: number;
  p50: number;
  p90: number;
  /** Median deflated by inflation, minor units in today's purchasing power. */
  real50: number;
}

export interface SimulatorResult {
  points: SimulatorPoint[];
  /** First month the median path drops below zero, null when it never does. */
  runwayMonths: number | null;
  /** First month the bear (p10) path drops below zero. */
  bearRunwayMonths: number | null;
  /** Median net worth at the end of the horizon, minor units. */
  endP50: number;
  /** First month the median ends above today's net worth, or null when it never does. */
  breakEvenMonth: number | null;
}

const Z10 = -1.2816;
const Z90 = 1.2816;

export interface StressSpec {
  /** Months of zero income at the start (a client gap). */
  incomeGapMonths?: number;
  /** Instant portfolio haircut, e.g. 0.25 for -25%. */
  drawdown?: number;
  /** Multiplier on monthly expenses, e.g. 1.15 for +15%. */
  expenseFactor?: number;
  /** Added to annual expected return, in points (negative hurts). */
  returnShiftPct?: number;
  /** Added to annual inflation, in points. */
  inflationShiftPct?: number;
}

/** Named stress presets; the UI labels them. */
export const STRESSES: Record<StressId, StressSpec> = {
  none: {},
  clientGap: { incomeGapMonths: 3 },
  drawdown: { drawdown: 0.25 },
  expenseJump: { expenseFactor: 1.15 },
  rateHike: { returnShiftPct: -4, expenseFactor: 1.05, inflationShiftPct: 1 },
};

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Portfolio value at the `z` percentile after `k` months of drift + volatility. */
function band(portfolio: number, muM: number, sigmaM: number, k: number, z: number): number {
  // Median-corrected lognormal path: E is centred so p50 grows at muM.
  return portfolio * Math.exp(k * (muM - 0.5 * sigmaM * sigmaM) + z * sigmaM * Math.sqrt(k));
}

export function simulate(input: SimulatorInput): SimulatorResult {
  const months = Math.round(clamp(input.months || MIN_HORIZON, MIN_HORIZON, MAX_HORIZON));
  const stress = STRESSES[input.stress] ?? STRESSES.none;
  const muM = (input.expectedReturnPct + (stress.returnShiftPct ?? 0)) / 100 / 12;
  const sigmaM = Math.max(0, input.volatilityPct) / 100 / Math.sqrt(12);
  const inflationM = Math.max(0, input.inflationPct + (stress.inflationShiftPct ?? 0)) / 100 / 12;
  const expenses = Math.max(0, input.monthlyExpensesMinor) * (stress.expenseFactor ?? 1);
  const portfolio0 = Math.max(0, input.portfolioMinor) * (1 - (stress.drawdown ?? 0)) * (1 + input.fxShockPct / 100);
  const startTotal = Math.max(0, input.cashMinor) + Math.max(0, input.portfolioMinor);

  const points: SimulatorPoint[] = [];
  let runwayMonths: number | null = null;
  let bearRunwayMonths: number | null = null;
  let breakEvenMonth: number | null = null;
  for (let k = 1; k <= months; k++) {
    const earned = Math.max(0, input.monthlyIncomeMinor) * Math.max(0, k - (stress.incomeGapMonths ?? 0));
    const cash = Math.max(0, input.cashMinor) + earned - k * expenses;
    const p50 = cash + band(portfolio0, muM, sigmaM, k, 0);
    const p10 = cash + band(portfolio0, muM, sigmaM, k, Z10);
    const p90 = cash + band(portfolio0, muM, sigmaM, k, Z90);
    const real50 = p50 / Math.pow(1 + Math.max(0, inflationM), k);
    if (runwayMonths === null && p50 < 0) runwayMonths = k;
    if (bearRunwayMonths === null && p10 < 0) bearRunwayMonths = k;
    if (breakEvenMonth === null && p50 > startTotal) breakEvenMonth = k;
    points.push({ month: k, p10, p50, p90, real50 });
  }
  return { points, runwayMonths, bearRunwayMonths, endP50: points.at(-1)?.p50 ?? startTotal, breakEvenMonth };
}

/** Average of last `count` monthly sums, minor units per month; 0 with no history. */
export function monthlyAverage(monthlySums: number[], count = 6): number {
  const tail = monthlySums.slice(-count);
  if (!tail.length) return 0;
  return Math.round(tail.reduce((a, b) => a + b, 0) / tail.length);
}

/** Monthly sum per calendar month `YYYY-MM` from dated amounts (budget transactions). */
export function monthlySums(items: { date: string; amount: number }[], predicate: (amount: number) => boolean): number[] {
  const byMonth = new Map<string, number>();
  for (const item of items) {
    const key = item.date.slice(0, 7);
    if (predicate(item.amount)) byMonth.set(key, (byMonth.get(key) ?? 0) + item.amount);
  }
  return [...byMonth.keys()].sort().map((key) => Math.abs(byMonth.get(key)!));
}

/** Fixed monthly cost of one subscription in its cycle. */
export function subscriptionMonthly(amount: number, cycle: "weekly" | "monthly" | "quarterly" | "yearly"): number {
  return cycle === "weekly" ? (amount * 52) / 12 : cycle === "quarterly" ? amount / 3 : cycle === "yearly" ? amount / 12 : amount;
}
