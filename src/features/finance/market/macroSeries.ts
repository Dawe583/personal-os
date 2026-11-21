export const MACRO_SOURCES = {
  treasury: { name: "Fed H.15", url: "https://www.federalreserve.gov/releases/h15/" },
  nyfed: { name: "New York Fed", url: "https://www.newyorkfed.org/markets/reference-rates" },
  ecb: { name: "ECB", url: "https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html" },
  bls: { name: "U.S. Bureau of Labor Statistics", url: "https://www.bls.gov/data/" },
} as const;

export const MACRO_GROUPS = {
  yields: "treasury",
  funding: "nyfed",
  economy: "bls",
  currencies: "ecb",
} as const;

export type MacroGroup = keyof typeof MACRO_GROUPS;
type MacroUnit = "percent" | "basisPoints" | "rate";

export const MACRO_METRICS = {
  us3m: { group: "yields", unit: "percent" },
  us2y: { group: "yields", unit: "percent" },
  us5y: { group: "yields", unit: "percent" },
  us10y: { group: "yields", unit: "percent" },
  us30y: { group: "yields", unit: "percent" },
  curve: { group: "yields", unit: "basisPoints" },
  effr: { group: "funding", unit: "percent" },
  sofr: { group: "funding", unit: "percent" },
  eurczk: { group: "currencies", unit: "rate" },
  eurusd: { group: "currencies", unit: "rate" },
  eurgbp: { group: "currencies", unit: "rate" },
  eurjpy: { group: "currencies", unit: "rate" },
  eurchf: { group: "currencies", unit: "rate" },
  inflation: { group: "economy", unit: "percent" },
  unemployment: { group: "economy", unit: "percent" },
} as const satisfies Record<string, { group: MacroGroup; unit: MacroUnit }>;

export type MacroId = keyof typeof MACRO_METRICS;
export const MACRO_IDS = Object.keys(MACRO_METRICS) as MacroId[];
export const MACRO_GROUP_IDS = Object.keys(MACRO_GROUPS) as MacroGroup[];

export interface Observation {
  /** YYYY-MM-DD for daily series; YYYY-MM for monthly statistics. */
  date: string;
  value: number;
}

export interface MacroResponse {
  readings: Partial<Record<MacroId, { latest: Observation; previous: Observation | null; history: Observation[]; stale: boolean }>>;
}

/** Changes compare the last two published observations, not two wall-clock days. */
export function macroChange(id: MacroId, latest: number, previous: number): number | null {
  switch (MACRO_METRICS[id].unit) {
    case "rate": return previous > 0 ? ((latest - previous) / previous) * 100 : null;
    case "percent": return Math.round((latest - previous) * 100) || 0;
    case "basisPoints": return Math.round(latest - previous) || 0;
  }
}
