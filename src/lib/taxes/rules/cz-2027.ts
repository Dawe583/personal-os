import type { TaxRules } from "../types";

/**
 * Czech OSVČ rules for tax year 2027 (filings due in 2028).
 * Every value must be re-checked against the sources before the next release.
 */
export const cz2027: TaxRules = {
  country: "CZ",
  year: 2027,
  verifiedOn: "2026-11-29",
  sources: [
    { label: "Nařízení vlády č. 177/2026 Sb. — průměrná mzda 51 663 Kč", url: "https://www.epi.cz/sb/2026-177" },
    { label: "ČSSZ — OSVČ v paušálním režimu", url: "https://www.cssz.gov.cz/osvc-v-pausalnim-rezimu" },
    { label: "Finanční správa — popis daňového systému", url: "https://financnisprava.gov.cz/cs/dane/danovy-system-cr/popis-systemu" },
    { label: "VZP — minimální výše záloh OSVČ", url: "https://www.vzp.cz/platci/informace/osvc/osvc-minimalni-vyse-zaloh" },
    { label: "Finanční správa — Zákon o daních z příjmů § 26–32 (odpisové skupiny)", url: "https://financnisprava.gov.cz/cs/legislativa/legislativni-dokumenty/zakon-c-5861992-sb" },
  ],
  incomeTax: {
    rate: 0.15,
    upperRate: 0.23,
    // 36násobek průměrné mzdy 51 663 Kč (§ 16 zákona o daních z příjmů).
    upperThresholdMinor: 185_986_800,
    taxpayerCreditMinor: 3_084_000,
  },
  flatExpenses: {
    // § 7 odst. 7 zákona o daních z příjmů; caps are yearly.
    crafts: { percent: 0.8, capMinor: 160_000_000 },
    trade: { percent: 0.6, capMinor: 120_000_000 },
    liberal: { percent: 0.4, capMinor: 80_000_000 },
    rental: { percent: 0.3, capMinor: 60_000_000 },
  },
  flatTax: {
    // Monthly flat advance per band for 2027. Band 1 is statutory-recomputed:
    // 100 Kč tax + 6 073 Kč social + 3 488 Kč health = 9 661 Kč. Bands 2 and 3
    // are fixed in law and unchanged from 2026.
    bands: [
      { band: 1, incomeLimitMinor: 100_000_000, monthlyMinor: 966_100 },
      { band: 2, incomeLimitMinor: 150_000_000, monthlyMinor: 1_674_500 },
      { band: 3, incomeLimitMinor: 200_000_000, monthlyMinor: 2_713_900 },
    ],
  },
  social: {
    // 55 % since the 2024 consolidation act (zákon č. 349/2023 Sb.).
    assessmentBasePercent: 0.55,
    ratePercent: 0.292,
    // Main activity minimum: 29,2 % of 35 % of the 51 663 Kč average wage
    // (nařízení č. 177/2026 Sb.), rounded up = 5 281 Kč/month.
    minMonthlyAdvanceMinor: 528_100,
  },
  health: {
    assessmentBasePercent: 0.5,
    ratePercent: 0.135,
    // 13,5 % of half the average wage = 3 488 Kč/month.
    minMonthlyAdvanceMinor: 348_800,
  },
  vat: { registrationThresholdMinor: 200_000_000 },
  mileage: {
    // 2027 decree not yet published; keep the 2026 values (vyhláška MPSV
    // č. 431/2025 Sb.) until a 2027 decree confirms new rates.
    basePerKmMinor: 580,
    fuelPerKmMinor: {
      petrol: 308,
      diesel: 271,
      lpg: 174,
      electric: 145,
      hybrid: 250,
    },
  },
  depreciation: {
    // § 26 odst. 3: drobný hmotný majetek do 80 000 Kč se odepisuje jako výdaj.
    thresholdMinor: 8_000_000,
    // § 30 (rovnoměrné) a § 32 (zrychlené) sazby a koeficienty pro skupiny 1–6.
    groups: [
      { group: 1, years: 3, straightFirstRate: 20, straightRate: 40, acceleratedFirstCoeff: 3, acceleratedNextCoeff: 4 },
      { group: 2, years: 5, straightFirstRate: 11, straightRate: 22.25, acceleratedFirstCoeff: 5, acceleratedNextCoeff: 6 },
      { group: 3, years: 10, straightFirstRate: 5.5, straightRate: 10.5, acceleratedFirstCoeff: 10, acceleratedNextCoeff: 11 },
      { group: 4, years: 20, straightFirstRate: 2.15, straightRate: 5.15, acceleratedFirstCoeff: 20, acceleratedNextCoeff: 21 },
      { group: 5, years: 30, straightFirstRate: 1.4, straightRate: 3.4, acceleratedFirstCoeff: 30, acceleratedNextCoeff: 31 },
      { group: 6, years: 50, straightFirstRate: 1.02, straightRate: 2.02, acceleratedFirstCoeff: 50, acceleratedNextCoeff: 51 },
    ],
  },
  deadlines: [
    // Filed in year+1 for income of `year`. Dates use the electronic-filing
    // defaults; the paper return (1 April) and advisor deadline (1 July) are
    // named inside the guide, not as separate deadlines.
    { id: "return", kind: "return", date: "2028-05-02", label: "tax.deadline.return" },
    { id: "social_overview", kind: "social_overview", date: "2028-06-01", label: "tax.deadline.social" },
    { id: "health_overview", kind: "health_overview", date: "2028-06-01", label: "tax.deadline.health" },
    { id: "flat_tax_entry", kind: "flat_tax_entry", date: "2028-01-10", label: "tax.deadline.flatTaxEntry" },
    { id: "advance_social", kind: "advance", date: "monthly", dayOfMonth: 31, label: "tax.deadline.advanceSocial" },
    { id: "advance_health", kind: "advance", date: "monthly", dayOfMonth: 8, label: "tax.deadline.advanceHealth" },
    { id: "flat_tax_monthly", kind: "flat_tax", date: "monthly", dayOfMonth: 20, label: "tax.deadline.flatTaxMonthly" },
  ],
};
