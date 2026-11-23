import type { TaxRules } from "../types";
import { cz2026 } from "./cz-2026";

const RULES: Record<number, TaxRules> = { 2026: cz2026 };

/** Rules for a tax year, or undefined when no verified file exists yet. */
export function ruleFor(year: number): TaxRules | undefined {
  return RULES[year];
}
