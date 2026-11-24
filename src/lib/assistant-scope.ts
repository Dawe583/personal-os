import { create } from "zustand";
import { addDays, currentStreak, dayKey, isScheduled } from "./dates";
import { fold } from "./domain";
import { EXPENSE_CATEGORIES, type ExpenseCategory } from "./expenses";
import type { Meeting } from "./meetings";
import type { AppData, ChatAction, DayKey, Locale } from "./types";

/**
 * Cross-app context for the Assistant. Each module the user allows turns into short, plain lines the
 * on-device engine searches and, only for modules opted in to cloud, the online model reads.
 * Secrets never enter a line: no tokens, calendar feed addresses, bank account numbers, bank references,
 * portfolio holdings, document numbers or contact phone/email.
 */
export const SCOPE_MODULES = ["tasks", "calendar", "notes", "habits", "finance", "health", "people", "documents", "work"] as const;
export type ScopeModule = (typeof SCOPE_MODULES)[number];

export interface ScopeSettings {
  /** Modules the assistant may read on this device. */
  read: Record<ScopeModule, boolean>;
  /** Modules whose lines may be sent to the online model; only counts while `read` is on too. */
  cloud: Record<ScopeModule, boolean>;
}

export interface ScopeSection { module: ScopeModule; items: string[] }

export const SCOPE_KEY = "personal-os:assistant-scope:v1";
export const SCOPE_ITEM_LIMIT = 30;
export const SCOPE_LINE_LIMIT = 240;

const all = (value: boolean) => Object.fromEntries(SCOPE_MODULES.map((m) => [m, value])) as Record<ScopeModule, boolean>;

export const defaultScope = (): ScopeSettings => ({ read: all(true), cloud: all(false) });

export function sanitizeScope(value: unknown): ScopeSettings {
  const base = defaultScope();
  if (!value || typeof value !== "object") return base;
  const v = value as Record<string, unknown>;
  const pickBools = (raw: unknown, fallback: Record<ScopeModule, boolean>) => {
    const r = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
    return Object.fromEntries(SCOPE_MODULES.map((m) => [m, typeof r[m] === "boolean" ? r[m] : fallback[m]])) as Record<ScopeModule, boolean>;
  };
  return { read: pickBools(v.read, base.read), cloud: pickBools(v.cloud, base.cloud) };
}

/** Device setting like the AI area policy: localStorage only, never backups or sync. */
export const useScope = create<ScopeSettings>(() => defaultScope());

export function loadScope() {
  try {
    useScope.setState(sanitizeScope(JSON.parse(localStorage.getItem(SCOPE_KEY) ?? "null")), true);
  } catch {
    useScope.setState(defaultScope(), true);
  }
}

export function saveScope(next: ScopeSettings) {
  const clean = sanitizeScope(next);
  try {
    localStorage.setItem(SCOPE_KEY, JSON.stringify(clean));
  } catch { /* private mode */ }
  useScope.setState(clean, true);
}

export const readable = (scope: ScopeSettings) => SCOPE_MODULES.filter((m) => scope.read[m]);
export const cloudModules = (scope: ScopeSettings) => SCOPE_MODULES.filter((m) => scope.read[m] && scope.cloud[m]);

type ScopeData = Pick<AppData, "tasks" | "notes" | "habits" | "budget" | "health" | "people" | "documents" | "jobs" | "invoices" | "expenses" | "meetings">;

const money = (minor: number, currency: string) => `${(minor / 100).toFixed(2)} ${currency}`;
const clip = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, SCOPE_LINE_LIMIT);
const meetingDay = (m: Meeting) => dayKey(new Date(m.startsAt));
const meetingTime = (m: Meeting) => new Date(m.startsAt).toTimeString().slice(0, 5);

function lines(module: ScopeModule, data: ScopeData, today: DayKey): string[] {
  switch (module) {
    case "tasks":
      return data.tasks.filter((t) => t.status !== "done")
        .sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999") || b.priority - a.priority)
        .map((t) => `${t.title}${t.due ? ` · due ${t.due}${t.time ? ` ${t.time}` : ""}` : ""}${t.priority ? ` · priority ${t.priority}` : ""}${t.status === "doing" ? " · in progress" : ""}`);
    case "calendar": {
      const end = addDays(today, 14);
      const meetings = data.meetings.filter((m) => m.status !== "cancelled" && meetingDay(m) >= today && meetingDay(m) <= end)
        .map((m) => ({ day: meetingDay(m), text: `${meetingDay(m)} ${meetingTime(m)} · ${m.title} (${m.minutes} min, ${m.status})` }));
      const dated = data.tasks.filter((t) => t.status !== "done" && t.due && t.due >= today && t.due <= end)
        .map((t) => ({ day: t.due!, text: `${t.due}${t.time ? ` ${t.time}` : ""} · task: ${t.title}` }));
      return [...meetings, ...dated].sort((a, b) => a.text.localeCompare(b.text)).map((e) => e.text);
    }
    case "notes":
      return [...data.notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .map((n) => `${n.title || "—"}${n.tags.length ? ` #${n.tags.join(" #")}` : ""}: ${n.body.slice(0, 160)}`);
    case "habits":
      return data.habits.filter((h) => !h.archived).map((h) => `${h.name} · streak ${currentStreak(h, today)} days${isScheduled(h, today) ? (h.log.includes(today) ? " · done today" : " · due today") : ""}`);
    case "finance": {
      const { budget } = data;
      const category = (id?: string) => budget.categories.find((c) => c.id === id)?.name;
      const since = addDays(today, -30);
      const spent = budget.transactions.filter((t) => t.date >= since && t.amount < 0).reduce((sum, t) => sum - t.amount, 0);
      return [
        `Spent in the last 30 days: ${spent.toFixed(2)} ${budget.currency}`,
        ...[...budget.transactions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 12)
          .map((t) => `${t.date} · ${t.amount.toFixed(2)} ${budget.currency} · ${t.description || "—"}${category(t.categoryId) ? ` · ${category(t.categoryId)}` : ""}`),
        ...data.expenses.slice(0, 10).map((e) => `expense ${e.date} · ${money(e.totalMinor, e.currency)} · ${e.vendor || e.note || "—"} · ${e.category}`),
        ...budget.subscriptions.filter((s) => !s.cancelled).map((s) => `subscription ${s.name} · ${s.amount} ${s.currency}/${s.cycle} · next ${s.next}`),
      ];
    }
    case "health": {
      const { goals, days } = data.health;
      return [
        `Goals: sleep ${goals.sleep} h, ${goals.activeMinutes} active min/week${goals.weight ? `, weight ${goals.weight} kg` : ""}`,
        ...[...days].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 14).map((d) => [
          d.date,
          d.sleep !== undefined ? `sleep ${d.sleep} h` : "",
          d.weight !== undefined ? `weight ${d.weight} kg` : "",
          d.workouts.length ? `workouts ${d.workouts.map((w) => `${w.kind} ${w.minutes} min`).join(", ")}` : "",
        ].filter(Boolean).join(" · ")),
      ];
    }
    case "people":
      return data.people.map((p) => {
        const last = p.touches[0]?.on;
        const due = p.every && (!last || addDays(last, p.every) <= today);
        return `${p.name} · ${p.circle}${last ? ` · last in touch ${last}` : ""}${due ? " · due for a reach-out" : ""}${p.birthday ? ` · birthday ${p.birthday}` : ""}`;
      });
    case "documents":
      return [...data.documents].sort((a, b) => (a.expires ?? "9999").localeCompare(b.expires ?? "9999"))
        .map((d) => `${d.title} · ${d.kind}${d.expires ? ` · expires ${d.expires}` : ""}${d.provider ? ` · ${d.provider}` : ""}`);
    case "work":
      return [
        ...data.jobs.filter((j) => j.status === "active").map((j) => `job ${j.title} · ${j.client}${j.baselineDue ? ` · due ${j.baselineDue}` : ""}`),
        ...data.invoices.filter((i) => !i.paidOn).map((i) => `unpaid invoice ${i.number} · ${i.client} · ${i.amount} ${i.currency} · due ${i.due}${i.due < today ? " (overdue)" : ""}`),
      ];
  }
}

export function buildScope(data: ScopeData, modules: readonly ScopeModule[], today: DayKey): ScopeSection[] {
  return modules.map((module) => ({ module, items: lines(module, data, today).slice(0, SCOPE_ITEM_LIMIT).map(clip).filter(Boolean) }));
}

// Structural words every line repeats ("due", "priority") would match everything, so they never count.
const STOP = new Set("a an the is are was what when where who how do does my me i to of in on for and or with about any have has je jsou co kdy kde kdo jak mam mám moje muj můj na do od pro nebo se si o v ve s z ze mi due priority task tasks next last touch".split(" ").map(fold));
const words = (value: string) => (fold(value).match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length > 1 && !STOP.has(w));

/** Lines from every allowed module that share words with the question, best first. */
export function searchScope(sections: ScopeSection[], question: string, limit = 8): { module: ScopeModule; line: string }[] {
  const query = new Set(words(question));
  if (!query.size) return [];
  return sections.flatMap(({ module, items }) => items.map((line) => {
    const have = new Set(words(line));
    // prefix match lets "invoice" find "invoices" and Czech case endings find their stem
    const score = [...query].filter((q) => have.has(q) || [...have].some((w) => w.length > 3 && q.length > 3 && (w.startsWith(q.slice(0, -1)) || q.startsWith(w.slice(0, -1))))).length;
    return { module, line, score };
  })).filter((r) => r.score > 0).sort((a, b) => b.score - a.score).slice(0, limit).map(({ module, line }) => ({ module, line }));
}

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

const pick = (locale: Locale, cs: string, en: string) => (locale === "cs" ? cs : en);

/** Upcoming week from the calendar module (meetings and dated tasks). */
export function agendaReply(sections: ScopeSection[], locale: Locale): string | undefined {
  const calendar = sections.find((s) => s.module === "calendar");
  if (!calendar) return;
  if (!calendar.items.length) return pick(locale, "Na příštích 14 dní nemáš v kalendáři nic naplánováno.", "Nothing is scheduled for the next 14 days.");
  return [pick(locale, "**Příštích 14 dní**", "**Next 14 days**"), "", ...calendar.items.map((line) => `- ${line}`)].join("\n");
}

const MODULE_LABEL: Record<ScopeModule, [string, string]> = {
  tasks: ["Úkoly", "Tasks"], calendar: ["Kalendář", "Calendar"], notes: ["Poznámky", "Notes"], habits: ["Návyky", "Habits"],
  finance: ["Finance", "Finance"], health: ["Zdraví", "Health"], people: ["Lidé", "People"], documents: ["Dokumenty", "Documents"], work: ["Zakázky", "Work"],
};

const AGENDA = /(?:kalend|agend|schedule|upcoming|meetings?\b|sch[ůu]zk|co m[aá]m (?:tento|p[řr][ií]št[ií]) t[ýy]den|what'?s (?:on|coming|next))/i;

/**
 * Cross-module answers on this device: expense proposals, the calendar agenda and a keyword search over every
 * allowed module. Undefined hands the prompt to the fixed intents in `localReply`.
 */
export function scopedReply(prompt: string, sections: ScopeSection[], today: DayKey, locale: Locale, currency: string, fixedIntent: boolean): { content: string; actions?: ChatAction[] } | undefined {
  const expense = parseExpense(prompt, today, currency);
  if (expense) return { content: pick(locale, "Navrhuju zapsat tento výdaj:", "I suggest logging this expense:"), actions: [expense] };
  if (AGENDA.test(prompt)) {
    const agenda = agendaReply(sections, locale);
    if (agenda) return { content: agenda };
  }
  if (fixedIntent) return;
  const hits = searchScope(sections, prompt);
  if (!hits.length) return sections.length ? undefined : { content: pick(locale, "Asistent teď nesmí číst žádný modul. Zapni je v sekci **Kontext**.", "The assistant may not read any module right now. Turn some on under **Context**.") };
  const grouped = SCOPE_MODULES.flatMap((module) => {
    const rows = hits.filter((h) => h.module === module);
    return rows.length ? [`**${pick(locale, ...MODULE_LABEL[module])}**`, ...rows.map((h) => `- ${h.line}`), ""] : [];
  });
  return { content: [pick(locale, "Tohle jsem našel ve tvých povolených modulech:", "Here is what I found in the modules you allow:"), "", ...grouped].join("\n").trim() };
}
