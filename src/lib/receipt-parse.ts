import type { DayKey } from "./types";

/**
 * Pure receipt-text parser for the on-device OCR pipeline. Czech and English
 * receipts: pulls out the total, currency, VAT, date, seller's IČO and a vendor
 * guess. Returns only what it is reasonably sure about — every field is
 * confirmed or fixed by the user before the expense saves.
 */

export interface ReceiptParse {
  totalMinor?: number;
  currency?: string;
  vatMinor?: number;
  date?: DayKey;
  /** IČO — 8-digit Czech business id, `undefined` when not found. */
  vendorIco?: string;
  vendor?: string;
}

const NUM = /(-?\d[\d\s.,\u00a0]*\d)/;
const toMinor = (raw: string): number | undefined => {
  let s = raw.replace(/[\s\u00a0]/g, "");
  // 1 234,56 and 1,234.56 both appear; the rightmost separator is decimal.
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma > lastDot) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/,/g, "");
  const n = Number(s);
  if (!Number.isFinite(n) || n <= 0 || n > 1_000_000_000) return undefined;
  return Math.round(n * 100);
};

const TOTAL_LABEL = /celkem|celkom|k\s*úhrad|k\s*uhrad|úhradě|uhradě|zaplat|total|suma|sum:|amount|zu\s*zahlen|součet|soucet/i;
const VAT_LABEL = /dph|vat|mwst|tax/i;
const ICO_LABEL = /i[čc]o?[:#]?\s*(\d{8})\b/i;
const DATE_RE = /\b(\d{1,2})[.\/ ](\d{1,2})[.\/ ](20\d{2})\b|\b(20\d{2})-(\d{2})-(\d{2})\b/;
const CURRENCY_RE = /(Kč|CZK|EUR|€|USD|\$)/i;

const currencyOf = (line: string): string | undefined => {
  const m = line.match(CURRENCY_RE);
  if (!m) return undefined;
  const s = m[1].toUpperCase();
  return s === "€" ? "EUR" : s === "$" ? "USD" : s === "KČ" ? "CZK" : s;
};

const toDay = (y: string, m: string, d: string): DayKey | undefined => {
  const day = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  return Number.isFinite(Date.parse(`${day}T00:00:00Z`)) && new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) === day ? day : undefined;
};

/** Amount candidates on a line, as minor units with their index in the line. */
const amounts = (line: string): { minor: number; index: number }[] => {
  const out: { minor: number; index: number }[] = [];
  for (const m of line.matchAll(new RegExp(NUM.source, "g"))) {
    const minor = toMinor(m[1]);
    if (minor !== undefined && minor >= 100) out.push({ minor, index: m.index ?? 0 });
  }
  return out;
};

export function parseReceiptText(text: string, today: DayKey): ReceiptParse {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const result: ReceiptParse = {};

  const ico = text.match(ICO_LABEL) ?? text.match(/\b(\d{8})\b/);
  if (ico) result.vendorIco = ico[1];

  let bestTotal = 0;
  let bestCurrency: string | undefined;
  let bestVat: number | undefined;
  let vendor = "";
  for (const [i, line] of lines.entries()) {
    const cur = currencyOf(line);
    if (cur && !result.currency) result.currency = cur;
    if (cur) bestCurrency = cur;

    const day = line.match(DATE_RE);
    if (day && !result.date) {
      result.date = day[4] ? toDay(day[4], day[5], day[6]) : toDay(day[3], day[2], day[1]);
    }

    const found = amounts(line);
    const vatLine = VAT_LABEL.test(line) && (!TOTAL_LABEL.test(line) || /z\s*toho|základ|zaklad|vč|incl/i.test(line));
    for (const { minor } of found) {
      if (vatLine) bestVat = minor;
      else if (TOTAL_LABEL.test(line) && minor > bestTotal) bestTotal = minor;
    }

    // Vendor guess: the first line that is mostly letters and is not a header word.
    if (!vendor && i < 6 && /[a-zA-Zá-žÁ-Ž]{3}/.test(line) && !TOTAL_LABEL.test(line) && !VAT_LABEL.test(line) && !DATE_RE.test(line) && !/účtenka|receipt|paragon|doklad|faktura/i.test(line)) {
      vendor = line.replace(/\s{2,}/g, " ").slice(0, 60);
    }
  }

  // No labelled total: take the largest amount on the receipt — on most
  // receipts the total is the biggest printed number.
  if (!bestTotal) {
    for (const line of lines) for (const { minor } of amounts(line)) if (minor > bestTotal) bestTotal = minor;
  }
  if (bestTotal) result.totalMinor = bestTotal;
  if (bestCurrency) result.currency = bestCurrency ?? "CZK";
  else result.currency = "CZK";
  if (bestVat && bestVat < (result.totalMinor ?? Infinity)) result.vatMinor = bestVat;
  if (result.date && result.date > today) result.date = undefined;
  if (vendor) result.vendor = vendor;
  return result;
}
