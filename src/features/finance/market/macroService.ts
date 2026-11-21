import { createCache, type MarketCache } from "./cache";
import { MACRO_IDS, type MacroId, type MacroResponse, type Observation } from "./macroSeries";
import { MarketFailure } from "./normalize";

const DAY = 86_400_000;
const HALF_HOUR = 30 * 60_000;
const RECENT_POINTS = 24;
type Series = Partial<Record<MacroId, Observation[]>>;

function append(series: Series, id: MacroId, point: Observation) {
  (series[id] ??= []).push(point);
}

function number(value: unknown): number | null {
  if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

const usdMaturities = { "RIFLGFCM03_N.B": "us3m", "RIFLGFCY02_N.B": "us2y", "RIFLGFCY05_N.B": "us5y", "RIFLGFCY10_N.B": "us10y", "RIFLGFCY30_N.B": "us30y" } as const;

/** Fed H.15 lists data series identifiers below the descriptive metadata. */
export function parseTreasury(csv: string): Series {
  const lines = csv.trim().split(/\r?\n/);
  const header = lines.findIndex((line) => line.startsWith('"Time Period",'));
  if (header < 0) return {};
  const names = lines[header].split(",").map((name) => name.replaceAll('"', ""));
  const columns = Object.entries(usdMaturities).map(([code, id]) => [names.indexOf(code), id] as const);
  const out: Series = {};
  for (const line of lines.slice(header + 1)) {
    const [date, ...rates] = line.split(",");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const values: Partial<Record<MacroId, number>> = {};
    for (const [index, id] of columns) {
      const value = number(rates[index - 1]);
      if (value === null) continue;
      values[id] = value;
      append(out, id, { date, value });
    }
    if (values.us2y !== undefined && values.us10y !== undefined) append(out, "curve", { date, value: Math.round((values.us10y - values.us2y) * 100) || 0 });
  }
  return out;
}

const fxIds = { CZK: "eurczk", USD: "eurusd", GBP: "eurgbp", JPY: "eurjpy", CHF: "eurchf" } as const;

/** The ECB SDMX data-only export has identifiers, dates and numbers (no free-form text). */
export function parseEcb(csv: string): Series {
  const [header, ...lines] = csv.trim().split(/\r?\n/);
  const columns = header.replace(/^\uFEFF/, "").split(",");
  const [currencyIndex, dateIndex, valueIndex] = ["CURRENCY", "TIME_PERIOD", "OBS_VALUE"].map((key) => columns.indexOf(key));
  if ([currencyIndex, dateIndex, valueIndex].includes(-1)) return {};
  const out: Series = {};
  for (const line of lines) {
    const cells = line.split(",");
    const currency = cells[currencyIndex] as keyof typeof fxIds;
    if (!Object.hasOwn(fxIds, currency)) continue;
    const id = fxIds[currency];
    const date = cells[dateIndex];
    const value = number(cells[valueIndex]);
    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && value !== null && value > 0) append(out, id, { date, value });
  }
  return out;
}

type NyFedData = { refRates?: { type?: string; effectiveDate?: string; percentRate?: number }[] };
export function parseNyFed(data: NyFedData, id: "effr" | "sofr"): Series {
  const out: Series = {};
  if (!Array.isArray(data?.refRates)) return out;
  for (const row of data.refRates) {
    const date = row?.effectiveDate;
    const value = number(row?.percentRate);
    if (row?.type === id.toUpperCase() && date && /^\d{4}-\d{2}-\d{2}$/.test(date) && value !== null) append(out, id, { date, value });
  }
  return out;
}

const CPI = "CUUR0000SA0";
const UNEMPLOYMENT = "LNS14000000";
type BlsData = { status?: string; Results?: { series?: { seriesID?: string; data?: { year?: string; period?: string; value?: string }[] }[] } };

export function parseBls(data: BlsData, id: "inflation" | "unemployment"): Series {
  if (data?.status !== "REQUEST_SUCCEEDED" || !Array.isArray(data.Results?.series)) return {};
  const rows = data.Results.series.find((s) => s?.seriesID === (id === "inflation" ? CPI : UNEMPLOYMENT))?.data;
  if (!Array.isArray(rows)) return {};
  const monthly = new Map<string, number>();
  for (const row of rows) {
    const year = row?.year;
    const period = row?.period;
    const value = number(row?.value);
    if (year && /^\d{4}$/.test(year) && period && /^M(0[1-9]|1[0-2])$/.test(period) && value !== null) monthly.set(`${year}-${period.slice(1)}`, value);
  }
  const out: Series = {};
  for (const [date, value] of monthly) {
    if (id === "unemployment") {
      if (value >= 0 && value <= 100) append(out, id, { date, value });
    } else {
      const base = monthly.get(`${Number(date.slice(0, 4)) - 1}${date.slice(4)}`);
      if (base !== undefined && base > 0 && value > 0) append(out, id, { date, value: ((value - base) / base) * 100 });
    }
  }
  return out;
}

interface MacroDeps {
  fetch: typeof fetch;
  now: () => number;
  cache: MarketCache;
}

const defaults: MacroDeps = { fetch: (...args) => fetch(...args), now: Date.now, cache: createCache() };

function dateKey(ms: number) {
  return new Date(ms).toISOString().slice(0, 10);
}

export async function getMacro(deps: MacroDeps = defaults): Promise<MacroResponse> {
  const now = deps.now();
  async function fetchFeed<T>(url: string, parse: (res: Response) => Promise<T>): Promise<T> {
    const res = await deps.fetch(url, { signal: AbortSignal.timeout(7500), cache: "no-store", redirect: "error" });
    if (!res.ok) throw new Error(`Macro feed HTTP ${res.status}`);
    return parse(res);
  }
  const cached = (key: string, ttl: number, loader: () => Promise<Series>) => deps.cache.load(key, ttl, 7 * DAY, async () => {
    const data = await loader();
    if (Object.keys(data).length === 0) throw new Error("Macro feed has no usable observations");
    return data;
  });
  const year = new Date(now).getUTCFullYear();
  const treasury = cached("treasury", HALF_HOUR, () => fetchFeed(
    "https://www.federalreserve.gov/datadownload/Output.aspx?rel=H15&series=bf17364827e38702b42a58cf8eaa3f78&lastobs=30&filetype=csv&label=include&layout=seriescolumn",
    async (res) => parseTreasury(await res.text()),
  ));
  const ecb = cached("ecb", HALF_HOUR, () => fetchFeed(
    `https://data-api.ecb.europa.eu/service/data/EXR/D.USD+CZK+GBP+JPY+CHF.EUR.SP00.A?startPeriod=${dateKey(now - 45 * DAY)}&format=csvdata&detail=dataonly`,
    async (res) => parseEcb(await res.text()),
  ));
  const nyFed = (["effr", "sofr"] as const).map((id) => cached(id, HALF_HOUR, () => fetchFeed(
    `https://markets.newyorkfed.org/api/rates/${id === "effr" ? "unsecured" : "secured"}/${id}/last/30.json`,
    async (res) => parseNyFed(await res.json(), id),
  )));
  const bls = (["inflation", "unemployment"] as const).map((id) => cached(id, DAY, () => fetchFeed(
    `https://api.bls.gov/publicAPI/v2/timeseries/data/${id === "inflation" ? CPI : UNEMPLOYMENT}?startyear=${year - 2}&endyear=${year}`,
    async (res) => parseBls(await res.json(), id),
  )));
  const results = await Promise.allSettled([treasury, ecb, ...nyFed, ...bls]);
  const readings: MacroResponse["readings"] = {};
  for (const result of results) {
    if (result.status !== "fulfilled") continue;
    const { value, stale } = result.value;
    for (const id of MACRO_IDS) {
      const unique = new Map(value[id]?.map((point) => [point.date, point]));
      const history = [...unique.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-RECENT_POINTS);
      const latest = history.at(-1);
      if (latest) readings[id] = { latest, previous: history.at(-2) ?? null, history, stale };
    }
  }
  if (Object.keys(readings).length === 0) throw new MarketFailure("upstream", "Macro data sources unavailable");
  return { readings };
}
