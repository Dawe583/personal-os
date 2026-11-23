import type { TaxRules } from "../types";

/**
 * Czech OSVČ rules for tax year 2026 (filings due in 2027).
 * Every value must be re-checked against the sources before the next release.
 */
export const cz2026: TaxRules = {
  country: "CZ",
  year: 2026,
  verifiedOn: "2026-11-23",
  sources: [
    { label: "Finanční správa — Paušální daň 2026: Novinky, termíny a doporučení pro OSVČ", url: "https://financnisprava.gov.cz/cs/financni-sprava/media-a-verejnost/tiskove-zpravy-gfr/tiskove-zpravy-2025/pausalni-dan-2026-novinky-terminy" },
    { label: "ČSSZ — OSVČ v paušálním režimu", url: "https://www.cssz.gov.cz/osvc-v-pausalnim-rezimu" },
    { label: "Finanční správa — popis daňového systému", url: "https://financnisprava.gov.cz/cs/dane/danovy-system-cr/popis-systemu" },
    { label: "VZP — minimální výše záloh OSVČ", url: "https://www.vzp.cz/platci/informace/osvc/osvc-minimalni-vyse-zaloh" },
    { label: "Živnostenský list — minimální zálohy 2026", url: "https://zivnostenskylist.cz/pojisteni-osvc/minimalni-zalohy-2026" },
    { label: "Finanční správa — Zákon o daních z příjmů § 26–32 (odpisové skupiny)", url: "https://financnisprava.gov.cz/cs/legislativa/legislativni-dokumenty/zakon-c-5861992-sb" },
    { label: "MPSV — vyhláška o sazbách náhrad za jízdné (5,80 Kč/km)", url: "https://www.mpsv.cz/sazby-nahrad-za-jizdne" },
  ],
  incomeTax: {
    rate: 0.15,
    upperRate: 0.23,
    // 36násobek průměrné mzdy 48 967 Kč (§ 16 zákona o daních z příjmů).
    upperThresholdMinor: 176_281_200,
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
    // Monthly flat advance per band for 2026 (Finanční správa press release
    // 16 Dec 2025). Band eligibility also depends on the 75 % expense share —
    // the calculator reports eligibility.
    bands: [
      { band: 1, incomeLimitMinor: 100_000_000, monthlyMinor: 998_400 },
      { band: 2, incomeLimitMinor: 150_000_000, monthlyMinor: 1_674_500 },
      { band: 3, incomeLimitMinor: 200_000_000, monthlyMinor: 2_713_900 },
    ],
  },
  social: {
    // 55 % since the 2024 consolidation act (zákon č. 349/2023 Sb.).
    assessmentBasePercent: 0.55,
    ratePercent: 0.292,
    // Main activity: 5 720 Kč Jan–Jun (40 % of avg wage), 5 005 Kč from July
    // (35 %, zákon č. 90/2026 Sb.).
    minMonthlyAdvanceMinor: 572_000,
    julyAdvanceMinor: 500_500,
  },
  health: {
    assessmentBasePercent: 0.5,
    ratePercent: 0.135,
    minMonthlyAdvanceMinor: 330_600,
  },
  vat: { registrationThresholdMinor: 200_000_000 },
  mileage: {
    // Základní náhrada 5,80 Kč/km za osobní automobil (vyhláška MPSV č. 431/2025 Sb.
    // o náhradách mzdy, platná pro rok 2026). Fuel component: průměrná spotřeba ×
    // the decree's average fuel prices, converted to minor units per km.
    basePerKmMinor: 580,
    fuelPerKmMinor: {
      petrol: 308,   // 8 l/100 km × 38,50 Kč/l benzín 95
      diesel: 271,   // 7 l/100 km × 38,70 Kč/l nafta
      lpg: 174,      // 9 l/100 km × 19,30 Kč/l LPG
      electric: 145, // 20 kWh/100 km × 7,25 Kč/kWh
      hybrid: 250,   // blended petrol + electric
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
    { id: "return", kind: "return", date: "2027-05-02", label: "tax.deadline.return" },
    { id: "social_overview", kind: "social_overview", date: "2027-06-01", label: "tax.deadline.social" },
    { id: "health_overview", kind: "health_overview", date: "2027-06-01", label: "tax.deadline.health" },
    { id: "flat_tax_entry", kind: "flat_tax_entry", date: "2027-01-10", label: "tax.deadline.flatTaxEntry" },
    { id: "advance_social", kind: "advance", date: "monthly", dayOfMonth: 31, label: "tax.deadline.advanceSocial" },
    { id: "advance_health", kind: "advance", date: "monthly", dayOfMonth: 8, label: "tax.deadline.advanceHealth" },
    { id: "flat_tax_monthly", kind: "flat_tax", date: "monthly", dayOfMonth: 20, label: "tax.deadline.flatTaxMonthly" },
  ],
};
