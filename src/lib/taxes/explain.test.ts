import { describe, expect, it } from "vitest";
import { MAX_TAX_AMOUNT_MINOR, MAX_TAX_LINES, MAX_TAX_OBLIGATIONS, taxExplainPayload } from "./explain";
import { newTaxYear } from "./index";
import type { Obligation } from "./calc";
import type { RegimeResult } from "./types";

const line = (key: string, amountMinor: number) => ({ key, amountMinor, formula: { cs: "vzorec", en: "formula" }, inputs: { baseMinor: 1 } });

const results: RegimeResult[] = [
  { regime: "flat_tax", eligible: false, blockedReason: { cs: "Příjmy přesahují pásmo", en: "Income over the band" }, lines: [line("tax.flat.band", 120_000)], totalMinor: 120_000 },
  {
    regime: "flat_expenses", eligible: true, totalMinor: 90_000,
    lines: [line("tax.flatExpenses", 48_000), line("tax.base", 120_000), line("tax.income", 18_000), line("tax.credit", -30_840), line("tax.social", 50_000), line("tax.health", 22_000), line("tax.unknown", 1)],
  },
];

const dues: Obligation[] = [
  { filingId: "return", kind: "return", date: "2027-05-03", labelKey: "tax.deadline.return" },
  { filingId: "advance_social:2026-03", kind: "advance", date: "2026-03-20", labelKey: "tax.deadline.advanceSocial", monthly: true, filed: "2026-03-19" },
];

const taxYear = { ...newTaxYear(2026), healthInsurer: "VZP", expenseCategoryIds: ["groceries"], flatExpenseActivity: "liberal" as const };

describe("tax explanation payload", () => {
  it("carries only the year's figures: no identity, categories, invoices or filing ids", () => {
    const payload = taxExplainPayload({ taxYear, locale: "cs", incomeMinor: 120_000, expensesMinor: 48_000, results, obligations: dues });
    expect(payload).toEqual({
      year: 2026, regime: "flat_expenses", locale: "cs", incomeMinor: 120_000, expensesMinor: 48_000,
      lines: [
        { key: "tax.flatExpenses", amountMinor: 48_000 }, { key: "tax.base", amountMinor: 120_000 },
        { key: "tax.income", amountMinor: 18_000 }, { key: "tax.credit", amountMinor: -30_840 },
        { key: "tax.social", amountMinor: 50_000 }, { key: "tax.health", amountMinor: 22_000 },
      ],
      totals: [
        { regime: "flat_tax", totalMinor: 120_000, eligible: false },
        { regime: "flat_expenses", totalMinor: 90_000, eligible: true },
      ],
      obligations: [{ kind: "return", date: "2027-05-03" }, { kind: "advance", date: "2026-03-20" }],
    });
    const wire = JSON.stringify(payload);
    for (const privateValue of ["VZP", "groceries", "advance_social", "Příjmy přesahují", "vzorec"]) expect(wire).not.toContain(privateValue);
  });

  it("clamps amounts and caps the lists so the request stays bounded", () => {
    const payload = taxExplainPayload({
      taxYear, locale: "en", incomeMinor: Number.NaN, expensesMinor: 1e15,
      results: [{ regime: "flat_expenses", eligible: true, totalMinor: -5, lines: Array.from({ length: 20 }, (_, i) => line("tax.social", i)) }],
      obligations: Array.from({ length: 60 }, (_, i) => ({ filingId: `f${i}`, kind: "advance" as const, date: `2026-01-${String((i % 28) + 1).padStart(2, "0")}`, labelKey: "tax.deadline.advanceSocial" as const })),
    });
    expect(payload.incomeMinor).toBe(0);
    expect(payload.expensesMinor).toBe(MAX_TAX_AMOUNT_MINOR);
    expect(payload.lines).toHaveLength(MAX_TAX_LINES);
    expect(payload.totals).toEqual([{ regime: "flat_expenses", totalMinor: 0, eligible: true }]);
    expect(payload.obligations).toHaveLength(MAX_TAX_OBLIGATIONS);
    expect(payload.obligations.every((o) => Object.keys(o).join() === "kind,date")).toBe(true);
  });
});
