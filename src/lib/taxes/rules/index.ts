import type { TaxRules } from "../types";
import { cz2026 } from "./cz-2026";
import { cz2027 } from "./cz-2027";

const RULES: Record<number, TaxRules> = { 2026: cz2026, 2027: cz2027 };

/** Rules for a tax year, or undefined when no verified file exists yet. */
export function ruleFor(year: number): TaxRules | undefined {
  return RULES[year];
}

/** Every year with a verified rules file, newest first. */
export function ruleYears(): number[] {
  return Object.keys(RULES).map(Number).sort((a, b) => b - a);
}
