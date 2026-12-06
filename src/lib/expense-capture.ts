import { addDays } from "./dates";
import { EXPENSE_CATEGORIES, type ExpenseCategory } from "./expenses";
import type { ChatAction, DayKey } from "./types";

const CATEGORY_WORDS: [RegExp, ExpenseCategory][] = [
  [/(?:taxi|uber|bolt|vlak|train|bus|benzin|fuel|parking|parkovn|letenk|flight)/i, "travel"],
  [/(?:software|licen|subscription|předplatn|predplatn|hosting|domain|domén|domen)/i, "software"],
  [/(?:telefon|phone|mobil|data)/i, "phone"],
  [/(?:kancel|office|papír|papir|tisk|print)/i, "office"],
  [/(?:kurz|course|školen|skolen|kniha|book)/i, "education"],
  [/(?:notebook|laptop|monitor|počítač|pocitac|computer|equipment)/i, "equipment"],
];

/**
 * "výdaj 250 Kč oběd", "expense 12.50 EUR taxi to airport", "log expense 300 coffee yesterday" → a proposed
 * expense. Undefined when the text is not an expense request; `{}`-ish action without amount is never returned.
 */
export function parseExpense(prompt: string, today: DayKey, fallbackCurrency: string): ChatAction | undefined {
  const m = prompt.trim().match(/^(?:(?:zapiš|zapis|přidej|pridej|log|add|record)\s+)?(?:výdaj|vydaj|útrata|utrata|expense|spent|utratil(?:a)?)\s*:?\s*(.*)$/i);
  if (!m) return;
  let rest = m[1];
  const amount = rest.match(/(\d+(?:[.,]\d{1,2})?)\s*(kč|kc|czk|€|eur|\$|usd|£|gbp)?/i);
  if (!amount) return;
  rest = rest.replace(amount[0], " ");
  const unit = (amount[2] ?? "").toLowerCase();
  const currency = /k[čc]|czk/.test(unit) ? "CZK" : /€|eur/.test(unit) ? "EUR" : /\$|usd/.test(unit) ? "USD" : /£|gbp/.test(unit) ? "GBP" : fallbackCurrency;
  let date = today;
  if (/(?:^|\s)(?:včera|vcera|yesterday)\b/i.test(rest)) {
    date = addDays(today, -1);
    rest = rest.replace(/(?:^|\s)(?:včera|vcera|yesterday)\b/i, " ");
  }
  rest = rest.replace(/(?:^|\s)(?:dnes|today)\b/i, " ").replace(/^\s*(?:za|na|for|on|at)\s+/i, "").replace(/\s{2,}/g, " ").trim();
  const amountMinor = Math.round(Number(amount[1].replace(",", ".")) * 100);
  if (!(amountMinor > 0)) return;
  return { type: "add_expense", title: rest || undefined, amountMinor, currency, due: date, category: CATEGORY_WORDS.find(([re]) => re.test(rest))?.[1] ?? "other" };
}

export const isExpenseCategory = (v: unknown): v is ExpenseCategory => (EXPENSE_CATEGORIES as readonly string[]).includes(v as string);

