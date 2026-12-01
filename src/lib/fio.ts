import { normalizeBankVariableSymbol } from "./invoice-payments";
import type { DayKey, Transaction } from "./types";

/** Fio serves at most this many days back without a fresh approval in its internet banking. */
export const FIO_HISTORY_DAYS = 89;
/** Fio answers 409 to a second request with the same token within 30 seconds. */
export const FIO_COOLDOWN_MS = 30_000;

/** A Fio API token: 64 letters and digits; anything else never reaches the URL. */
export const validFioToken = (token: string) => /^[A-Za-z0-9]{20,128}$/.test(token);

export const fioUrl = (token: string, from: DayKey, to: DayKey) => `https://fioapi.fio.cz/v1/rest/periods/${token}/${from}/${to}/transactions.json`;

export interface FioStatement {
  account: { number: string; iban?: string; currency: string; balance: number; balanceOn: DayKey };
  transactions: Pick<Transaction, "date" | "amount" | "description" | "bankRef" | "bankVariableSymbol">[];
}

type Column = { value: string | number | null } | null | undefined;
type Row = Record<string, Column>;

const text = (c: Column) => (c && c.value !== null && c.value !== undefined ? String(c.value).trim() : "");
const day = (raw: unknown): DayKey | undefined => (typeof raw === "string" && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : undefined);

/** Reads `transactions.json` from the Fio API; undefined when it is not one. */
export function parseFioStatement(json: unknown): FioStatement | undefined {
  const statement = (json as { accountStatement?: { info?: Record<string, unknown>; transactionList?: { transaction?: Row[] | null } } } | null)?.accountStatement;
  const info = statement?.info;
  const balanceOn = day(info?.dateEnd);
  if (!info || typeof info.closingBalance !== "number" || typeof info.currency !== "string" || !/^[A-Z]{3}$/.test(info.currency) || !balanceOn) return undefined;
  const transactions: FioStatement["transactions"] = [];
  for (const row of statement?.transactionList?.transaction ?? []) {
    const date = day(row.column0?.value);
    const amount = row.column1?.value;
    const ref = text(row.column22);
    if (!date || typeof amount !== "number" || !Number.isFinite(amount) || amount === 0 || !ref) continue;
    // Counterparty name, else the payer's own note, then the message; card payments carry the merchant in the note.
    const who = text(row.column10) || text(row.column7) || text(row.column2);
    const parts = [who, text(row.column16), text(row.column25)].filter(Boolean);
    const description = [...new Set(parts)].join(" · ").slice(0, 200) || text(row.column8);
    const bankVariableSymbol = normalizeBankVariableSymbol(text(row.column5));
    transactions.push({ date, amount: Math.round(amount * 100) / 100, description, bankRef: `fio:${ref}`, ...(bankVariableSymbol ? { bankVariableSymbol } : {}) });
  }
  const iban = typeof info.iban === "string" ? info.iban : undefined;
  return {
    account: { number: `${info.accountId ?? ""}/${info.bankId ?? "2010"}`, ...(iban ? { iban } : {}), currency: info.currency, balance: Math.round(info.closingBalance * 100) / 100, balanceOn },
    transactions,
  };
}
