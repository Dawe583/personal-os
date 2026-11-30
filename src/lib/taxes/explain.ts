import type { DayKey, Locale } from "../types";
import type { Obligation } from "./calc";
import type { RegimeResult, TaxRules, TaxYear } from "./types";

/** The only line keys an explanation may mention; anything else stays on the device. */
export const TAX_EXPLAIN_LINE_KEYS = ["tax.flatExpenses", "tax.base", "tax.income", "tax.credit", "tax.social", "tax.health", "tax.flat.band"] as const;
export type TaxExplainLineKey = (typeof TAX_EXPLAIN_LINE_KEYS)[number];
export const TAX_EXPLAIN_REGIMES = ["flat_tax", "flat_expenses", "actual_expenses"] as const;
export const TAX_EXPLAIN_OBLIGATION_KINDS = ["return", "social_overview", "health_overview", "advance", "flat_tax", "flat_tax_entry"] as const;

export const MAX_TAX_LINES = 12;
export const MAX_TAX_OBLIGATIONS = 40;
/** 1 000 000 000 CZK in minor units: far above any sole trader's year, small enough to bound the request. */
export const MAX_TAX_AMOUNT_MINOR = 100_000_000_000;
export const TAX_EXPLAIN_TEXT_LIMIT = 4000;

/** Exactly what a `tax_explain` request carries. */
export interface TaxExplainPayload {
  year: number;
  regime: TaxYear["regime"];
  locale: Locale;
  incomeMinor: number;
  expensesMinor: number;
  lines: { key: TaxExplainLineKey; amountMinor: number }[];
  totals: { regime: TaxYear["regime"]; totalMinor: number; eligible: boolean }[];
  obligations: { kind: TaxRules["deadlines"][number]["kind"]; date: DayKey }[];
}

const amount = (value: number) => Math.max(0, Math.min(MAX_TAX_AMOUNT_MINOR, Number.isFinite(value) ? Math.round(value) : 0));
const signed = (value: number) => (Number.isFinite(value) ? Math.max(-MAX_TAX_AMOUNT_MINOR, Math.min(MAX_TAX_AMOUNT_MINOR, Math.round(value))) : 0);

/**
 * The one cloud-bound payload for `tax_explain`: the chosen regime's explained lines, every
 * regime's total and the year's obligations. Identity, expense categories, invoices,
 * transactions, rates and filing ids never leave the device.
 */
export function taxExplainPayload({ taxYear, locale, incomeMinor, expensesMinor, results, obligations }: {
  taxYear: TaxYear; locale: Locale; incomeMinor: number; expensesMinor: number; results: RegimeResult[]; obligations: Obligation[];
}): TaxExplainPayload {
  const chosen = results.find((r) => r.regime === taxYear.regime);
  return {
    year: taxYear.year,
    regime: taxYear.regime,
    locale,
    incomeMinor: amount(incomeMinor),
    expensesMinor: amount(expensesMinor),
    lines: (chosen?.lines ?? [])
      .filter((l) => (TAX_EXPLAIN_LINE_KEYS as readonly string[]).includes(l.key))
      .slice(0, MAX_TAX_LINES)
      .map((l) => ({ key: l.key as TaxExplainLineKey, amountMinor: signed(l.amountMinor) })),
    totals: results.slice(0, TAX_EXPLAIN_REGIMES.length).map((r) => ({ regime: r.regime, totalMinor: amount(r.totalMinor), eligible: r.eligible })),
    obligations: obligations.slice(0, MAX_TAX_OBLIGATIONS).map((o) => ({ kind: o.kind, date: o.date })),
  };
}
