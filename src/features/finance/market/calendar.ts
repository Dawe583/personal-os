import { addDays } from "@/lib/dates";
import { createCache, type MarketCache } from "./cache";
import { KRAKEN_PAIRS, resolve } from "./instruments";
import { getJson, toMarketError, type MarketDeps } from "./service";
import { MarketFailure } from "./normalize";
import type { MarketError } from "./types";

/** Earnings and dividends for the user's tickers, and this week's U.S. and euro area releases, from Nasdaq's public calendar feeds. */

export type CalendarKind = "earnings" | "exDividend" | "dividendPayment" | "economic";

export interface CalendarEvent {
  id: string;
  kind: CalendarKind;
  /** Calendar day in New York. */
  date: string;
  /** Exact release time (economic events only). */
  at?: string;
  symbol?: string;
  /** Release name (economic events only). */
  title?: string;
  country?: string;
  /** When earnings come out relative to the session. */
  timing?: "beforeOpen" | "afterClose";
  /** Consensus EPS for earnings, cash amount for dividends. */
  amount?: string;
  consensus?: string;
  previous?: string;
  actual?: string;
}

export interface CalendarResponse {
  events: CalendarEvent[];
  errors: ({ id: string } & MarketError)[];
  asOf: string;
}

export const MAX_CALENDAR_SYMBOLS = 12;
export const ECONOMIC_DAYS = 7;
export const ECONOMIC_COUNTRIES = ["United States", "Euro Zone"];

const DAY = 86_400_000;
const HOUR = 3_600_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const NY_PARTS = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const dataOf = (body: unknown): Obj | null => (isObj(body) && isObj(body.data) ? body.data : null);

const ENTITIES: Record<string, string> = { "&nbsp;": " ", "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };

/** Feed text without HTML entities; blank placeholders become undefined. */
export function cleanText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.replace(/&(nbsp|amp|lt|gt|quot|#39);/g, (m) => ENTITIES[m]).replace(/\s+/g, " ").trim();
  return text && text !== "--" && text !== "N/A" ? text : undefined;
}

/** `11/12/2026` → `2026-11-12`. */
export function usDate(value: unknown): string | undefined {
  const m = typeof value === "string" ? /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim()) : null;
  return m ? `${m[3]}-${m[1]}-${m[2]}` : undefined;
}

/**
 * Release instant of an economic calendar row. Nasdaq files a release under the day after it happens and gives
 * its time at a fixed UTC-5 all year: a 14:00 EDT Fed decision on Sep 16 shows up on Sep 17 at 13:00.
 */
export function releaseInstant(queryDate: string, time: string): string | undefined {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(queryDate);
  const t = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!d || !t) return undefined;
  return new Date(Date.UTC(+d[1], +d[2] - 1, +d[3] - 1, +t[1] + 5, +t[2])).toISOString();
}

export function parseEarnings(body: unknown, symbol: string): CalendarEvent | null {
  const data = dataOf(body);
  const m = /:\s*([A-Z][a-z]{2})\s+(\d{1,2}),\s*(\d{4})/.exec(cleanText(data?.announcement) ?? "");
  const month = m ? MONTHS.indexOf(m[1]) : -1;
  if (!m || month < 0) return null;
  const date = `${m[3]}-${String(month + 1).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  const text = cleanText(data?.reportText) ?? "";
  const timing = /before market open/i.test(text) ? "beforeOpen" : /after market close/i.test(text) ? "afterClose" : undefined;
  const eps = /consensus EPS forecast for the quarter is (-?\$?-?\d+(?:\.\d+)?)/i.exec(text)?.[1];
  return { id: `earnings:${symbol}:${date}`, kind: "earnings", date, symbol, ...(timing ? { timing } : {}), ...(eps ? { amount: eps } : {}) };
}

/** Ex-dividend and payment dates from every listed dividend and the headline; old ones are dropped later. */
export function parseDividends(body: unknown, symbol: string): CalendarEvent[] {
  const data = dataOf(body);
  if (!data) return [];
  const rows = isObj(data.dividends) && Array.isArray(data.dividends.rows) ? data.dividends.rows.filter(isObj) : [];
  const events = new Map<string, CalendarEvent>();
  // Distributions sharing a date (a fund's income and capital gains) become one event listing both amounts.
  const add = (kind: "exDividend" | "dividendPayment", date: string | undefined, amount: string | undefined) => {
    if (!date) return;
    const id = `${kind}:${symbol}:${date}`;
    const seen = events.get(id);
    const total = [seen?.amount, amount].filter(Boolean).join(" + ");
    events.set(id, { id, kind, date, symbol, ...(total ? { amount: total } : {}) });
  };
  for (const row of rows) {
    const amount = cleanText(row.amount);
    add("exDividend", usDate(row.exOrEffDate), amount);
    add("dividendPayment", usDate(row.paymentDate), amount);
  }
  const exDate = usDate(data.exDividendDate);
  const payDate = usDate(data.dividendPaymentDate);
  if (exDate && !events.has(`exDividend:${symbol}:${exDate}`)) add("exDividend", exDate, undefined);
  // The headline payment belongs to the headline ex-date's distributions that carry no payment date of their own.
  const undated = rows.filter((row) => !usDate(row.paymentDate) && exDate && usDate(row.exOrEffDate) === exDate).map((row) => cleanText(row.amount)).filter(Boolean).join(" + ");
  if (payDate && !events.has(`dividendPayment:${symbol}:${payDate}`)) add("dividendPayment", payDate, undated || undefined);
  return [...events.values()].sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind));
}

/** Rows Nasdaq returns for `queryDate`, which are the previous day's releases. */
export function parseEconomic(body: unknown, queryDate: string): CalendarEvent[] {
  const rows = dataOf(body)?.rows;
  if (!Array.isArray(rows)) return [];
  return rows.filter(isObj).flatMap((row, i) => {
    const country = cleanText(row.country);
    const title = cleanText(row.eventName);
    if (!country || !title || !ECONOMIC_COUNTRIES.includes(country)) return [];
    const at = releaseInstant(queryDate, cleanText(row.gmt) ?? "");
    const date = at ? newYorkDay(Date.parse(at)) : addDays(queryDate, -1);
    const consensus = cleanText(row.consensus);
    const previous = cleanText(row.previous);
    const actual = cleanText(row.actual);
    return [{
      id: `economic:${queryDate}:${i}`, kind: "economic" as const, date, title, country,
      ...(at ? { at } : {}), ...(consensus ? { consensus } : {}), ...(previous ? { previous } : {}), ...(actual ? { actual } : {}),
    }];
  });
}

/** Tickers with company events: stocks and funds, not indices, metals, currencies or crypto. */
export function companySymbols(ids: string[]): string[] {
  return ids.filter((id) => !KRAKEN_PAIRS[id] && resolve(id).feedSymbol === id && !/[=]/.test(id) && !id.startsWith("."));
}

function newYorkDay(ms: number): string {
  const p = Object.fromEntries(NY_PARTS.formatToParts(ms).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

const calendarDefaults: MarketDeps = { fetch: (...args) => fetch(...args), now: () => Date.now(), cache: createCache(() => Date.now()) };

export function clearCalendarCache(): void {
  calendarDefaults.cache.clear();
}

/** Nasdaq answers fund dividends only under `assetclass=etf`, and says a stock symbol does not exist otherwise. */
async function loadDividends(deps: MarketDeps, symbol: string): Promise<unknown> {
  const url = (assetClass: string) => `https://api.nasdaq.com/api/quote/${encodeURIComponent(symbol)}/dividends?assetclass=${assetClass}`;
  const first = resolve(symbol).known?.assetClass === "etf" ? "etf" : "stocks";
  const body = await getJson(deps, url(first), "Nasdaq dividends");
  return dataOf(body) ? body : getJson(deps, url(first === "etf" ? "stocks" : "etf"), "Nasdaq dividends");
}

/** Leaves room under the route's 30-second limit, so whatever Nasdaq has answered by then is still returned. */
export const CALENDAR_BUDGET_MS = 22_000;

/** Runs at most `size` jobs at a time, starting the next as soon as any finishes, so one slow lookup holds up only its own slot. */
async function withinBudget<T>(jobs: (() => Promise<T>)[], size: number, budgetMs: number): Promise<PromiseSettledResult<T>[]> {
  const outOfTime = () => new MarketFailure("timeout", "Market calendar: out of time");
  let expired = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      expired = true;
      reject(outOfTime());
    }, budgetMs);
  });
  deadline.catch(() => {});
  const out: PromiseSettledResult<T>[] = new Array(jobs.length);
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const i = next++;
      try {
        if (expired) throw outOfTime();
        out[i] = { status: "fulfilled", value: await Promise.race([jobs[i](), deadline]) };
      } catch (reason) {
        out[i] = { status: "rejected", reason };
      }
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(size, jobs.length) }, worker));
  } finally {
    clearTimeout(timer);
  }
  return out;
}

export async function getCalendar(ids: string[], deps: MarketDeps = calendarDefaults): Promise<CalendarResponse> {
  const cache: MarketCache = deps.cache;
  const now = deps.now();
  const today = newYorkDay(now);
  const symbols = companySymbols(ids).slice(0, MAX_CALENDAR_SYMBOLS);
  const days = Array.from({ length: ECONOMIC_DAYS }, (_, i) => addDays(today, i + 1));
  const enc = encodeURIComponent;
  const jobs: { id: string; run: () => Promise<CalendarEvent[]> }[] = [
    // Economic days go first: they are shared by every user, so usually cached, and a slow ticker must not crowd them out.
    ...days.map((day) => ({
      id: `economic:${addDays(day, -1)}`,
      run: async () => parseEconomic((await cache.load(`cal:economic:${day}`, 3 * HOUR, DAY, () => getJson(deps, `https://api.nasdaq.com/api/calendar/economicevents?date=${day}`, "Nasdaq economic calendar"))).value, day),
    })),
    ...symbols.flatMap((symbol) => [
      {
        id: `earnings:${symbol}`,
        run: async () => {
          const body = await cache.load(`cal:earnings:${symbol}`, 6 * HOUR, 2 * DAY, () => getJson(deps, `https://api.nasdaq.com/api/analyst/${enc(symbol)}/earnings-date`, "Nasdaq earnings date"));
          const event = parseEarnings(body.value, symbol);
          return event ? [event] : [];
        },
      },
      { id: `dividends:${symbol}`, run: async () => parseDividends((await cache.load(`cal:dividends:${symbol}`, 6 * HOUR, 2 * DAY, () => loadDividends(deps, symbol))).value, symbol) },
    ]),
  ];
  const results = await withinBudget(jobs.map((job) => job.run), 8, CALENDAR_BUDGET_MS);
  const events: CalendarEvent[] = [];
  const errors: CalendarResponse["errors"] = [];
  results.forEach((result, i) => {
    if (result.status === "fulfilled") events.push(...result.value.filter((e) => e.date >= today));
    else errors.push({ id: jobs[i].id, ...toMarketError(result.reason) });
  });
  events.sort((a, b) => a.date.localeCompare(b.date) || (a.at ?? "").localeCompare(b.at ?? "") || a.id.localeCompare(b.id));
  return { events, errors, asOf: new Date(now).toISOString() };
}
