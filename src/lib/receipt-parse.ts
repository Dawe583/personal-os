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
const CURRENCY_RE = /(Kč|Kc|CZK|EUR|€|USD|\$)/i;

const currencyOf = (line: string): string | undefined => {
  const m = line.match(CURRENCY_RE);
  if (!m) return undefined;
  const s = m[1].toUpperCase();
  return s === "€" ? "EUR" : s === "$" ? "USD" : s === "KČ" || s === "KC" ? "CZK" : s;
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

function receiptIdentity(lines: string[], today: DayKey): Pick<ReceiptParse, "date" | "vendor"> {
  let date: DayKey | undefined;
  let vendor: string | undefined;
  for (const [i, line] of lines.entries()) {
    const day = line.match(DATE_RE);
    if (day && !date) date = day[4] ? toDay(day[4], day[5], day[6]) : toDay(day[3], day[2], day[1]);
    // The first letter-heavy line that is not a receipt header is a vendor hint.
    if (!vendor && i < 6 && /[a-zA-Zá-žÁ-Ž]{3}/.test(line) && !TOTAL_LABEL.test(line) && !VAT_LABEL.test(line) && !day
      && !/účtenka|receipt|paragon|doklad|faktura/i.test(line)) {
      vendor = line.replace(/\s{2,}/g, " ").slice(0, 60);
    }
  }
  return { ...(date && date <= today ? { date } : {}), ...(vendor ? { vendor } : {}) };
}

export function parseReceiptText(text: string, today: DayKey): ReceiptParse {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const result: ReceiptParse = receiptIdentity(lines, today);

  const ico = text.match(ICO_LABEL) ?? text.match(/\b(\d{8})\b/);
  if (ico) result.vendorIco = ico[1];

  let bestTotal = 0;
  let bestCurrency: string | undefined;
  let bestVat: number | undefined;
  for (const line of lines) {
    const cur = currencyOf(line);
    if (cur && !result.currency) result.currency = cur;
    if (cur) bestCurrency = cur;


    const found = amounts(line);
    const vatLine = VAT_LABEL.test(line) && (!TOTAL_LABEL.test(line) || /z\s*toho|základ|zaklad|vč|incl/i.test(line));
    for (const { minor } of found) {
      if (vatLine) bestVat = minor;
      else if (TOTAL_LABEL.test(line) && minor > bestTotal) bestTotal = minor;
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
  return result;
}

export const RECEIPT_REVIEW_LIMIT = 12_000;
const EXPLICIT_CURRENCY = "(CZK|Kč|Kc|EUR|€|USD)";
const LABELLED_AMOUNT = "([0-9]+(?:[ ,.'\u00a0][0-9]{3})*(?:[.,][0-9]{1,2})?)";
const AMOUNT_END = `\\s*\\|?\\s*(?:${EXPLICIT_CURRENCY}\\s*)?${LABELLED_AMOUNT}\\s*(?:${EXPLICIT_CURRENCY})?\\s*$`;
const TOTAL_ROW = new RegExp(`^(?:celkem(?: k úhradě)?|celkom|k úhradě|k uhrade|total(?: due)?|grand total|amount due)\\s*:?${AMOUNT_END}`, "iu");
const TAX_ROW = new RegExp(`^(?:dph|vat|mwst\\.?)\\s*(?:[0-9]{1,2}\\s*%\\s*)?:?${AMOUNT_END}`, "iu");

function labelledMinor(raw: string): number | undefined {
  const decimal = /[.,](\d{1,2})$/.exec(raw);
  const wholePart = decimal ? raw.slice(0, decimal.index) : raw;
  const whole = Number(wholePart.replace(/[^0-9]/g, ""));
  const value = whole * 100 + (decimal ? Number(decimal[1].padEnd(2, "0")) : 0);
  return value > 0 && value <= 100_000_000_000 ? value : undefined;
}

function agreedAmount(rows: string[], pattern: RegExp): { minor: number; currency?: string } | undefined {
  const values = new Set<number>();
  const currencies = new Set<string>();
  for (const row of rows) {
    const match = pattern.exec(row.trim());
    if (!match) continue;
    const value = labelledMinor(match[2]);
    if (value === undefined) continue;
    values.add(value);
    for (const value of [match[1], match[3]]) {
      const currency = value ? currencyOf(value) : undefined;
      if (currency) currencies.add(currency);
    }
  }
  if (values.size !== 1 || currencies.size > 1) return undefined;
  return { minor: [...values][0], currency: [...currencies][0] };
}

/** Only an unambiguous labelled amount reaches the on-device review draft. */
export function proposeReceiptFields(text: string, today: DayKey): ReceiptParse {
  if (!text.trim() || text.length > RECEIPT_REVIEW_LIMIT) return {};
  const rows = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const identity = receiptIdentity(rows, today);
  const vendorIco = text.match(ICO_LABEL)?.[1];
  const total = agreedAmount(rows, TOTAL_ROW);
  const vat = total && agreedAmount(rows, TAX_ROW);
  return {
    ...identity,
    ...(vendorIco ? { vendorIco } : {}),
    ...(total ? { totalMinor: total.minor } : {}),
    ...(total?.currency ? { currency: total.currency } : {}),
    ...(vat && total && vat.minor < total.minor && (!vat.currency || vat.currency === total.currency) ? { vatMinor: vat.minor } : {}),
  };
}
