import type { MessageKey } from "../locales/en";
import type { DayKey, ID } from "../types";

/** One persisted tax year per OSVČ client; numbers are always derived from Invoices and Budget. */
export interface TaxYear {
  /** "2026" — the year the income belongs to, not the year of filing. */
  id: string;
  year: number;
  regime: "flat_tax" | "flat_expenses" | "actual_expenses";
  /** Picks the flat-rate expense percentage; required for flat_expenses. */
  flatExpenseActivity?: "crafts" | "trade" | "liberal" | "rental";
  flatTaxBand?: 1 | 2 | 3;
  healthInsurer?: string;
  /** Budget categories that count as business expenses. */
  expenseCategoryIds: ID[];
  /** CZK conversion for foreign-currency invoices paid in the year. */
  rates: { currency: string; czkPerUnit: number; source: "uniform" | "manual" }[];
  /** Checklist progress per filing and year. */
  steps: { filingId: string; stepId: string; doneAt: string }[];
  /** Filings marked as submitted, with the day they were filed. */
  filedOn: { filingId: string; date: DayKey }[];
  updatedAt: string;
}

export interface TaxRules {
  country: "CZ";
  year: number;
  /** DayKey when someone last checked the values against sources. */
  verifiedOn: DayKey;
  sources: { label: string; url: string }[];
  incomeTax: { rate: number; upperRate: number; upperThresholdMinor: number; taxpayerCreditMinor: number };
  flatExpenses: Record<"crafts" | "trade" | "liberal" | "rental", { percent: number; capMinor: number }>;
  flatTax: { bands: { band: 1 | 2 | 3; incomeLimitMinor: number; monthlyMinor: number }[] };
  social: { assessmentBasePercent: number; ratePercent: number; minMonthlyAdvanceMinor: number; julyAdvanceMinor?: number };
  health: { assessmentBasePercent: number; ratePercent: number; minMonthlyAdvanceMinor: number };
  vat: { registrationThresholdMinor: number };
  /** § 24 odst. 2 písm. k) mileage write-off for business kilometres. Absent rules hide the CZK figure; the log still works. */
  mileage?: {
    /** Basic rate per business kilometre, minor units (cz-2026: 5.80 Kč/km). */
    basePerKmMinor: number;
    /** Fuel reimbursement component per km, by fuel type — average consumption × the year's average fuel price. */
    fuelPerKmMinor: Record<"petrol" | "diesel" | "lpg" | "electric" | "hybrid", number>;
  };
  /** Tangible-asset depreciation (§ 29–32 ZDP). Absent rules mean the schedule is not shown. */
  depreciation?: {
    /** Below this entry price the asset is expensed directly, not depreciated. */
    thresholdMinor: number;
    groups: {
      group: number;
      years: number;
      /** § 31 straight-line: first-year rate %, then the same rate % every later year. */
      straightFirstRate: number;
      straightRate: number;
      /** § 32 accelerated: first-year coefficient, subsequent-year coefficient. */
      acceleratedFirstCoeff: number;
      acceleratedNextCoeff: number;
    }[];
  };
  deadlines: {
    id: string;
    kind: "return" | "social_overview" | "health_overview" | "advance" | "flat_tax" | "flat_tax_entry";
    /** Exact date in the filing year, or "monthly" for repeating obligations. */
    date: DayKey | "monthly";
    dayOfMonth?: number;
    label: MessageKey;
  }[];
}

/** One explained number inside a regime comparison. */
export interface TaxLine {
  key: string;
  amountMinor: number;
  /** Human-readable formula, e.g. "15 % ze základu 1 200 000 Kč". */
  formula: { cs: string; en: string };
  /** Informational lines (tax base, expense deduction) do not count toward the total. */
  informational?: boolean;
  /** Clamped up to the statutory minimum advance. */
  minimumFloor?: boolean;
  inputs: Record<string, number>;
}

export interface RegimeResult {
  regime: TaxYear["regime"];
  eligible: boolean;
  /** Why the regime cannot be used (uneligible income over a band limit). */
  blockedReason?: { cs: string; en: string };
  lines: TaxLine[];
  totalMinor: number;
}
