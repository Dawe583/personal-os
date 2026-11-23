import { realJobDay } from "../jobs";
import type { DayKey, ID } from "../types";
import type { TaxYear } from "./types";

const REGIMES = new Set(["flat_tax", "flat_expenses", "actual_expenses"]);
const ACTIVITIES = new Set(["crafts", "trade", "liberal", "rental"]);
const isId = (v: unknown): v is ID => typeof v === "string" && v.length > 0 && v.length <= 100;

export function newTaxYear(year: number, regime: TaxYear["regime"] = "flat_expenses"): TaxYear {
  return { id: String(year), year, regime, expenseCategoryIds: [], rates: [{ currency: "CZK", czkPerUnit: 1, source: "uniform" }], steps: [], filedOn: [], updatedAt: new Date().toISOString() };
}

export function validTaxYear(v: unknown): v is TaxYear {
  if (!v || typeof v !== "object") return false;
  const t = v as TaxYear;
  const stepsOk = Array.isArray(t.steps) && t.steps.length <= 5000 && t.steps.every((s) =>
    s && isId(s.filingId) && isId(s.stepId) && typeof s.doneAt === "string" && Number.isFinite(Date.parse(s.doneAt)));
  const filedOk = Array.isArray(t.filedOn) && t.filedOn.length <= 1000 && t.filedOn.every((f) =>
    f && isId(f.filingId) && realJobDay(f.date));
  const ratesOk = Array.isArray(t.rates) && t.rates.length <= 100 && t.rates.every((r) =>
    r && /^[A-Z]{3}$/.test(r.currency) && Number.isFinite(r.czkPerUnit) && r.czkPerUnit > 0 && r.czkPerUnit < 1e6
    && (r.source === "uniform" || r.source === "manual"));
  return t.id === String(t.year) && Number.isInteger(t.year) && t.year >= 2000 && t.year <= 2200
    && REGIMES.has(t.regime)
    && (t.flatExpenseActivity === undefined || ACTIVITIES.has(t.flatExpenseActivity))
    && (t.flatTaxBand === undefined || [1, 2, 3].includes(t.flatTaxBand))
    && (t.healthInsurer === undefined || (typeof t.healthInsurer === "string" && t.healthInsurer.length <= 100))
    && Array.isArray(t.expenseCategoryIds) && t.expenseCategoryIds.length <= 1000 && t.expenseCategoryIds.every(isId)
    && ratesOk && stepsOk && filedOk
    && typeof t.updatedAt === "string" && Number.isFinite(Date.parse(t.updatedAt));
}

/** Tax year record for `year`, creating a default one when none is saved yet. */
export function taxYearOf(years: TaxYear[], year: number): TaxYear {
  return years.find((y) => y.year === year) ?? newTaxYear(year);
}

/** Years worth showing: any saved year plus every year with a paid invoice. */
export function knownYears(years: TaxYear[], invoiceYears: number[], today: DayKey): number[] {
  const set = new Set<number>([Number(today.slice(0, 4)), ...years.map((y) => y.year), ...invoiceYears]);
  return [...set].sort((a, b) => b - a);
}
