import { ACCENTS } from "./accents";
import { cleanAlerts, cleanPositions, MAX_ALERTS, MAX_POSITIONS, type Position, type PriceAlert } from "@/features/finance/portfolio";
import { cleanTodayPins, DEFAULT_INSTRUMENTS, normalizeId, unitFor, proxyTarget } from "@/features/finance/market/instruments";
import type { Instrument } from "@/features/finance/market/types";
import { cleanTrades, ledgerIsConsistent, MAX_TRADES, type PortfolioTrade } from "@/features/finance/ledger";
import type { FocusHistory } from "./focus";
import { isClockTime } from "./dates";
import { isEstimate } from "./planning";
import { validRadarTaskSource } from "./radar-task";
import { DEFAULT_SETTINGS, emptyBudget, emptyData, emptyHealth, emptyLearning } from "./seed";
import { isBirthday, MAX_CONTACT_TEXT, MAX_TOUCHES } from "./people";
import { MAX_DOC_FILES, MAX_DOC_TEXT, validDocFile } from "./documents";
import { MAX_INVOICE_ITEMS, MAX_INVOICE_TEXT, validInvoiceItem } from "./invoices";
import { normalizeBankVariableSymbol, validInvoicePayment } from "./invoice-payments";
import { validJob } from "./jobs";
import { validOffer } from "./offers";
import { validCashflowPlan } from "./cashflow";
import { validTaxYear } from "./taxes";
import { validPaperwork, MAX_PAPERWORK, type PaperworkItem } from "./paperwork";
import type { TaxYear } from "./taxes/types";
import type { CashflowPlan } from "./types";
import { MAX_LAUNCHES, validLaunch, type LaunchRun } from "./launches";
import { validVoiceProfile, type VoiceProfile } from "./voice";
import { validGithubLogin } from "./github";
import { MAX_SNIPPETS, validSnippet, type Snippet } from "./snippets";
import { MAX_DECISIONS, validDecision, type Decision } from "./decisions";
import { MAX_INBOX_ITEMS, validInboxItem, type InboxItem } from "./inbox";
import { MAX_CHECKS, MAX_SITES, validSite, type Site } from "./sites";
import { MAX_AI_EXAMPLES, validAiExample, type AiExample } from "./ai/evals";
import { MAX_ASSETS, validAsset, type Asset } from "./assets";
import { MAX_TIME_ENTRIES, MAX_TIMESHEETS, validTimeEntry, validTimesheet, type TimeEntry, type TimesheetPeriod } from "./time";
import { MAX_EXPENSES, validExpense, type Expense } from "./expenses";
import { MAX_CONTRACTS, validContract, type Contract } from "./contracts";
import { MAX_TRIPS, MAX_VEHICLES, validTrip, validVehicle, type Trip, type Vehicle } from "./trips";
import { MAX_BOOKING_RULES, MAX_MEETINGS, validBookingRule, validMeeting, type BookingRule, type Meeting } from "./meetings";
import type { Job, Offer } from "./types";
import { DOC_KINDS, CIRCLES, TOUCH_KINDS, BOOK_STATUSES, MAX_ACTIVE_MINUTES, MAX_WORKOUTS_PER_DAY, WORKOUT_KINDS } from "./types";
import type { Allocation, BankAccount, CategoryRule, Invoice, Doc, Contact, Touch, Article, Book, Flashcard, Learning, AppData, BillingCycle, Budget, BudgetCategory, Subscription, ChatMessage, DiaryEntry, Goal, Health, HealthDay, Workout, Habit, Milestone, Note, Project, Settings, Subtask, Task, Transaction } from "./types";
import { isNavPrefs } from "./nav-prefs";

/** Versioned JSON backup of the whole workspace. `parseBackup` validates every record before anything is replaced. */

export const BACKUP_APP = "personal-os";
export const BACKUP_VERSION = 34;
/** Every version still restores: 2 added Finance, 3 Focus history and the Calendar view, 4 subtasks and repeating tasks, 5 Budget, 6 subscriptions, 7 the journal, 8 health, 9 learning, 10 people, 11 documents, 12 invoices, 13 jobs, 14 offers, 15 launches, 16 cashflow, 17 taxYears, 18 paperwork, 19 voice, 20 aiExamples, 21 assets, 22 timeEntries and timesheets, 23 expenses, 24 contracts, 25 vehicles and trips, 26 meetings and bookingRules, 27 snippets, 28 sites, 29 finance trades, 30 Budget accounts, rules and envelopes, 31 document scans, 32 local decisions, 33 the unified inbox, 34 monthly recurrence day. */
const SUPPORTED_VERSIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, BACKUP_VERSION];
export const MAX_SUBTASKS = 200;

export interface FinanceBackup {
  positions: Position[];
  alerts: PriceAlert[];
  customTickers: Instrument[];
  todayPins?: string[];
  /** The investment ledger; `positions` are derived from it. Older backups leave it out. */
  trades?: PortfolioTrade[];
}

export interface Backup {
  app: typeof BACKUP_APP;
  version: number;
  exportedAt: string;
  data: AppData;
  finance?: FinanceBackup;
  focus?: FocusHistory;
}

export interface BackupSummary {
  inbox: number;
  tasks: number;
  projects: number;
  notes: number;
  bookmarks: number;
  habits: number;
  goals: number;
  chat: number;
  transactions: number;
  subscriptions: number;
  diary: number;
  health: number;
  learning: number;
  people: number;
  documents: number;
  invoices: number;
  jobs: number;
  offers: number;
  cashflow: number;
  taxYears: number;
  paperwork: number;
  launches: number;
  voice: number;
  aiExamples: number;
  assets: number;
  timeEntries: number;
  timesheets: number;
  expenses: number;
  contracts: number;
  vehicles: number;
  trips: number;
  meetings: number;
  bookingRules: number;
  snippets: number;
  decisions: number;
  sites: number;
  positions: number;
  trades: number;
  alerts: number;
  customTickers: number;
  focusDays: number;
  focusSessions: number;
}

export type BackupError = "json" | "app" | "version" | "shape";

export class BackupParseError extends Error {
  constructor(
    readonly reason: BackupError,
    /** Where the problem is, e.g. `tasks[3].status`. */
    readonly path?: string,
  ) {
    super(path ? `${reason}: ${path}` : reason);
  }
}

export function createBackup(
  data: AppData,
  now: Date = new Date(),
  finance: FinanceBackup = { positions: [], alerts: [], customTickers: [] },
  focus: FocusHistory = { log: {} },
): Backup {
  return { app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: now.toISOString(), data, finance, focus };
}

export function backupFileName(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `personal-os-backup-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
}

export function summarizeBackup(data: AppData, finance?: FinanceBackup, focus?: FocusHistory): BackupSummary {
  const bookmarks = data.notes.filter((n) => n.url).length;
  const focusDays = Object.values(focus?.log ?? {});
  return {
    inbox: data.inbox?.length ?? 0,
    tasks: data.tasks.length,
    projects: data.projects.length,
    notes: data.notes.length - bookmarks,
    bookmarks,
    habits: data.habits.length,
    goals: data.goals.length,
    chat: data.chat.length,
    transactions: data.budget?.transactions.length ?? 0,
    subscriptions: data.budget?.subscriptions?.length ?? 0,
    diary: data.diary?.length ?? 0,
    health: data.health?.days.length ?? 0,
    learning: (data.learning?.books.length ?? 0) + (data.learning?.articles.length ?? 0) + (data.learning?.cards.length ?? 0),
    people: data.people?.length ?? 0,
    documents: data.documents?.length ?? 0,
    invoices: data.invoices?.length ?? 0,
    jobs: data.jobs?.length ?? 0,
    offers: data.offers?.length ?? 0,
    cashflow: data.cashflow?.length ?? 0,
    taxYears: data.taxYears?.length ?? 0,
    paperwork: data.paperwork?.length ?? 0,
    launches: data.launches?.length ?? 0,
    voice: data.voice?.length ?? 0,
    aiExamples: data.aiExamples?.length ?? 0,
    assets: data.assets?.length ?? 0,
    timeEntries: data.timeEntries?.length ?? 0,
    timesheets: data.timesheets?.length ?? 0,
    expenses: data.expenses?.length ?? 0,
    contracts: data.contracts?.length ?? 0,
    vehicles: data.vehicles?.length ?? 0,
    trips: data.trips?.length ?? 0,
    meetings: data.meetings?.length ?? 0,
    bookingRules: data.bookingRules?.length ?? 0,
    snippets: data.snippets?.length ?? 0,
    decisions: data.decisions?.length ?? 0,
    sites: data.sites?.length ?? 0,
    positions: finance?.positions.length ?? 0,
    trades: finance?.trades?.length ?? 0,
    alerts: finance?.alerts.length ?? 0,
    customTickers: finance?.customTickers.length ?? 0,
    focusDays: focusDays.length,
    focusSessions: focusDays.reduce((sum, day) => sum + day.sessions, 0),
  };
}

type Obj = Record<string, unknown>;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const isDate = (v: unknown): v is string => isStr(v) && !Number.isNaN(Date.parse(v));
const isDay = (v: unknown): v is string => isStr(v) && DAY.test(v);
/** A day that exists on the calendar; subscription renewals are projected from it. */
const isRealDay = (v: unknown): v is string => isDay(v) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const optional = (v: unknown, check: (v: unknown) => boolean) => v === undefined || v === null || check(v);
const oneOf = <T>(values: readonly T[]) => (v: unknown): v is T => values.includes(v as T);

function list<T>(value: unknown, path: string, check: (item: Obj, at: string) => T): T[] {
  if (!Array.isArray(value)) throw new BackupParseError("shape", path);
  const ids = new Set<string>();
  return value.map((item, i) => {
    const at = `${path}[${i}]`;
    if (!isObj(item)) throw new BackupParseError("shape", at);
    if (!isStr(item.id) || !item.id) throw new BackupParseError("shape", `${at}.id`);
    if (ids.has(item.id)) throw new BackupParseError("shape", `${at}.id`);
    ids.add(item.id);
    return check(item, at);
  });
}

function expectField(ok: boolean, path: string): asserts ok {
  if (!ok) throw new BackupParseError("shape", path);
}

const project = (p: Obj, at: string): Project => {
  expectField(isStr(p.name), `${at}.name`);
  expectField(isStr(p.color), `${at}.color`);
  expectField(isDate(p.createdAt), `${at}.createdAt`);
  expectField(optional(p.note, isStr), `${at}.note`);
  return p as unknown as Project;
};

const subtask = (s: Obj, at: string): Subtask => {
  expectField(isStr(s.title), `${at}.title`);
  expectField(typeof s.done === "boolean", `${at}.done`);
  return { id: s.id as string, title: s.title as string, done: s.done as boolean };
};

const task = (t: Obj, at: string): Task => {
  expectField(isStr(t.title), `${at}.title`);
  expectField(oneOf(["todo", "doing", "done"] as const)(t.status), `${at}.status`);
  expectField(oneOf([0, 1, 2, 3] as const)(t.priority), `${at}.priority`);
  expectField(isNum(t.order), `${at}.order`);
  expectField(isDate(t.createdAt), `${at}.createdAt`);
  expectField(optional(t.due, isDay), `${at}.due`);
  expectField(optional(t.time, isClockTime), `${at}.time`);
  expectField(optional(t.focus, isDay), `${at}.focus`);
  expectField(optional(t.completedAt, isDate), `${at}.completedAt`);
  expectField(optional(t.projectId, isStr), `${at}.projectId`);
  expectField(optional(t.note, isStr), `${at}.note`);
  expectField(optional(t.recurrence, oneOf(["none", "daily", "weekdays", "weekly", "monthly"] as const)), `${at}.recurrence`);
  expectField(optional(t.recurrenceDay, (v): v is number => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 31), `${at}.recurrenceDay`);
  expectField(optional(t.estimateMin, isEstimate), `${at}.estimateMin`);
  expectField(optional(t.radarSource, validRadarTaskSource), `${at}.radarSource`);
  // Backups older than version 4 have neither field. An empty checklist and "none" are dropped, as the app stores them.
  const { subtasks: rawSubtasks, recurrence, ...rest } = t;
  const subtasks = rawSubtasks === undefined || rawSubtasks === null ? [] : list(rawSubtasks, `${at}.subtasks`, subtask);
  expectField(subtasks.length <= MAX_SUBTASKS, `${at}.subtasks`);
  return {
    ...(rest as unknown as Task),
    ...(subtasks.length ? { subtasks } : {}),
    ...(recurrence && recurrence !== "none" ? { recurrence: recurrence as Task["recurrence"] } : {}),
  };
};

const note = (n: Obj, at: string): Note => {
  expectField(isStr(n.title), `${at}.title`);
  expectField(isStr(n.body), `${at}.body`);
  expectField(Array.isArray(n.tags) && n.tags.every(isStr), `${at}.tags`);
  expectField(isDate(n.createdAt), `${at}.createdAt`);
  expectField(isDate(n.updatedAt), `${at}.updatedAt`);
  expectField(optional(n.url, isStr), `${at}.url`);
  return n as unknown as Note;
};

const habit = (h: Obj, at: string): Habit => {
  expectField(isStr(h.name), `${at}.name`);
  expectField(isStr(h.emoji), `${at}.emoji`);
  expectField(isStr(h.color), `${at}.color`);
  expectField(Array.isArray(h.days) && h.days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6), `${at}.days`);
  expectField(Array.isArray(h.log) && h.log.every(isDay), `${at}.log`);
  expectField(isDate(h.createdAt), `${at}.createdAt`);
  return h as unknown as Habit;
};

const milestone = (m: Obj, at: string): Milestone => {
  expectField(isStr(m.title), `${at}.title`);
  expectField(typeof m.done === "boolean", `${at}.done`);
  return m as unknown as Milestone;
};

const goal = (g: Obj, at: string): Goal => {
  expectField(isStr(g.title), `${at}.title`);
  expectField(isNum(g.target) && g.target > 0, `${at}.target`);
  expectField(isNum(g.current) && g.current >= 0, `${at}.current`);
  expectField(isStr(g.unit), `${at}.unit`);
  expectField(isStr(g.color), `${at}.color`);
  expectField(isDate(g.createdAt), `${at}.createdAt`);
  expectField(optional(g.due, isDay), `${at}.due`);
  expectField(g.sinking === undefined || typeof g.sinking === "boolean", `${at}.sinking`);
  if (g.source !== undefined) {
    expectField(isObj(g.source) && oneOf(["netWorth", "budgetCategory", "account"] as const)((g.source as Obj).kind) && optional((g.source as Obj).refId, isStr), `${at}.source`);
  }
  return { ...(g as unknown as Goal), milestones: list(g.milestones, `${at}.milestones`, milestone) };
};

const chatMessage = (c: Obj, at: string): ChatMessage => {
  expectField(oneOf(["user", "assistant"] as const)(c.role), `${at}.role`);
  expectField(isStr(c.content), `${at}.content`);
  expectField(isDate(c.createdAt), `${at}.createdAt`);
  return c as unknown as ChatMessage;
};

/** Known settings are type-checked; missing ones fall back to defaults so older backups still restore. */
function settings(value: unknown): Settings {
  if (!isObj(value)) throw new BackupParseError("shape", "settings");
  const s = value;
  const check = (key: keyof Settings, ok: (v: unknown) => boolean) => expectField(s[key] === undefined || ok(s[key]), `settings.${key}`);
  check("theme", oneOf(["system", "light", "dark"]));
  check("look", oneOf(["ink", "glass", "skeuo"]));
  check("accent", (v) => isStr(v) && v in ACCENTS);
  check("locale", oneOf(["cs", "en"]));
  check("name", isStr);
  check("weekStartsOn", oneOf([0, 1]));
  check("openTerminalUrl", isStr);
  check("sidebarCollapsed", (v) => typeof v === "boolean");
  check("tasksView", oneOf(["list", "board", "calendar"]));
  check("timeZone", isStr);
  check("githubLogin", validGithubLogin);
  check("nav", isNavPrefs);
  check("workdayEnd", isClockTime);
  check("plannedOn", isDay);
  check("shutdownOn", isDay);
  check("healthImportMaps", (v) => isObj(v) && Object.values(v as Obj).every((m) => isObj(m)));
  const known = Object.fromEntries([...Object.keys(DEFAULT_SETTINGS), "timeZone", "healthImportMaps", "githubLogin", "nav", "workdayEnd", "plannedOn", "shutdownOn"].filter((k) => s[k] !== undefined).map((k) => [k, s[k]]));
  // A zone this browser doesn't know would crash every Intl call on the booking pages; drop it.
  try { if (typeof known.timeZone === "string") new Intl.DateTimeFormat("en-US", { timeZone: known.timeZone }); } catch { delete known.timeZone; }
  return { ...DEFAULT_SETTINGS, ...known };
}

/** Validates a backup file's text. Accepts the wrapped format written by `createBackup` and a bare workspace object. */
export function parseBackup(text: string): Backup {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new BackupParseError("json");
  }
  if (!isObj(parsed)) throw new BackupParseError("shape");
  const wrapped = "data" in parsed;
  if (wrapped) {
    if (parsed.app !== BACKUP_APP) throw new BackupParseError("app");
    if (!SUPPORTED_VERSIONS.includes(parsed.version as number)) throw new BackupParseError("version");
  }
  const raw = wrapped ? parsed.data : parsed;
  if (!isObj(raw)) throw new BackupParseError("shape", "data");
  const tasks = list(raw.tasks, "tasks", task);
  const projects = list(raw.projects, "projects", project);
  const projectIds = new Set(projects.map((p) => p.id));
  const data: AppData = {
    ...emptyData(),
    inbox: raw.inbox === undefined ? [] : (() => {
      expectField(Array.isArray(raw.inbox) && raw.inbox.length <= MAX_INBOX_ITEMS, "inbox");
      const items = list(raw.inbox, "inbox", (value, at): InboxItem => {
        expectField(validInboxItem(value), at);
        return value as unknown as InboxItem;
      });
      expectField(new Set(items.map((item) => item.id)).size === items.length, "inbox");
      return items;
    })(),
    projects,
    // A task filed under a project that is not in the backup goes back to the inbox instead of disappearing.
    tasks: tasks.map((t) => (t.projectId && !projectIds.has(t.projectId) ? { ...t, projectId: undefined } : t)),
    notes: list(raw.notes, "notes", note),
    habits: list(raw.habits, "habits", habit),
    goals: list(raw.goals, "goals", goal),
    chat: raw.chat === undefined ? [] : list(raw.chat, "chat", chatMessage),
    budget: raw.budget === undefined ? emptyBudget() : budget(raw.budget),
    diary: raw.diary === undefined ? [] : oneEntryPerDay(list(raw.diary, "diary", diaryEntry)),
    health: raw.health === undefined ? emptyHealth() : health(raw.health),
    learning: raw.learning === undefined ? emptyLearning() : learning(raw.learning),
    people: raw.people === undefined ? [] : list(raw.people, "people", contact),
    documents: raw.documents === undefined ? [] : list(raw.documents, "documents", doc),
    invoices: raw.invoices === undefined ? [] : list(raw.invoices, "invoices", invoice),
    jobs: raw.jobs === undefined ? [] : list(raw.jobs, "jobs", (value, at): Job => {
      expectField(validJob(value), at);
      return value as unknown as Job;
    }),
    offers: raw.offers === undefined ? [] : list(raw.offers, "offers", (value, at): Offer => {
      expectField(validOffer(value), at);
      return value as unknown as Offer;
    }),
    cashflow: raw.cashflow === undefined ? [] : list(raw.cashflow, "cashflow", (value, at): CashflowPlan => {
      expectField(validCashflowPlan(value), at);
      return value as unknown as CashflowPlan;
    }),
    taxYears: raw.taxYears === undefined ? [] : list(raw.taxYears, "taxYears", (value, at): TaxYear => {
      expectField(validTaxYear(value), at);
      return value as unknown as TaxYear;
    }),
    paperwork: raw.paperwork === undefined ? [] : (() => {
      expectField(Array.isArray(raw.paperwork) && raw.paperwork.length <= MAX_PAPERWORK, "paperwork");
      const items = list(raw.paperwork, "paperwork", (value, at): PaperworkItem => {
        expectField(validPaperwork(value), at);
        return value as unknown as PaperworkItem;
      });
      expectField(items.filter((i) => i.kind === "profile").length <= 1, "paperwork");
      return items;
    })(),
    launches: raw.launches === undefined ? [] : (() => {
      expectField(Array.isArray(raw.launches) && raw.launches.length <= MAX_LAUNCHES, "launches");
      const runs = list(raw.launches, "launches", (value, at): LaunchRun => {
        expectField(validLaunch(value), at);
        return value as unknown as LaunchRun;
      });
      expectField(new Set(runs.map((r) => r.id)).size === runs.length, "launches");
      return runs;
    })(),
    voice: raw.voice === undefined ? [] : (() => {
      expectField(Array.isArray(raw.voice) && raw.voice.length <= 1, "voice");
      return list(raw.voice, "voice", (value, at): VoiceProfile => {
        expectField(validVoiceProfile(value), at);
        return value as unknown as VoiceProfile;
      });
    })(),
    aiExamples: raw.aiExamples === undefined ? [] : (() => {
      expectField(Array.isArray(raw.aiExamples) && raw.aiExamples.length <= MAX_AI_EXAMPLES, "aiExamples");
      return list(raw.aiExamples, "aiExamples", (value, at): AiExample => {
        expectField(validAiExample(value), at);
        return value as unknown as AiExample;
      });
    })(),
    assets: raw.assets === undefined ? [] : (() => {
      expectField(Array.isArray(raw.assets) && raw.assets.length <= MAX_ASSETS, "assets");
      const items = list(raw.assets, "assets", (value, at): Asset => {
        expectField(validAsset(value), at);
        return value as unknown as Asset;
      });
      expectField(new Set(items.map((a) => a.id)).size === items.length, "assets");
      return items;
    })(),
    timeEntries: raw.timeEntries === undefined ? [] : (() => {
      expectField(Array.isArray(raw.timeEntries) && raw.timeEntries.length <= MAX_TIME_ENTRIES, "timeEntries");
      const items = list(raw.timeEntries, "timeEntries", (value, at): TimeEntry => {
        expectField(validTimeEntry(value), at);
        return value as unknown as TimeEntry;
      });
      expectField(new Set(items.map((e) => e.id)).size === items.length, "timeEntries");
      return items;
    })(),
    timesheets: raw.timesheets === undefined ? [] : (() => {
      expectField(Array.isArray(raw.timesheets) && raw.timesheets.length <= MAX_TIMESHEETS, "timesheets");
      const items = list(raw.timesheets, "timesheets", (value, at): TimesheetPeriod => {
        expectField(validTimesheet(value), at);
        return value as unknown as TimesheetPeriod;
      });
      const entryIds = new Set(items.flatMap((t) => t.entryIds));
      expectField(entryIds.size <= MAX_TIME_ENTRIES, "timesheets");
      return items;
    })(),
    expenses: raw.expenses === undefined ? [] : (() => {
      expectField(Array.isArray(raw.expenses) && raw.expenses.length <= MAX_EXPENSES, "expenses");
      const items = list(raw.expenses, "expenses", (value, at): Expense => {
        expectField(validExpense(value), at);
        return value as unknown as Expense;
      });
      expectField(new Set(items.map((e) => e.id)).size === items.length, "expenses");
      return items;
    })(),
    contracts: raw.contracts === undefined ? [] : (() => {
      expectField(Array.isArray(raw.contracts) && raw.contracts.length <= MAX_CONTRACTS, "contracts");
      const items = list(raw.contracts, "contracts", (value, at): Contract => {
        expectField(validContract(value), at);
        return value as unknown as Contract;
      });
      expectField(new Set(items.map((c) => c.id)).size === items.length, "contracts");
      return items;
    })(),
    vehicles: raw.vehicles === undefined ? [] : (() => {
      expectField(Array.isArray(raw.vehicles) && raw.vehicles.length <= MAX_VEHICLES, "vehicles");
      const items = list(raw.vehicles, "vehicles", (value, at): Vehicle => {
        expectField(validVehicle(value), at);
        return value as unknown as Vehicle;
      });
      expectField(new Set(items.map((v) => v.id)).size === items.length, "vehicles");
      return items;
    })(),
    trips: raw.trips === undefined ? [] : (() => {
      expectField(Array.isArray(raw.trips) && raw.trips.length <= MAX_TRIPS, "trips");
      const items = list(raw.trips, "trips", (value, at): Trip => {
        expectField(validTrip(value), at);
        return value as unknown as Trip;
      });
      expectField(new Set(items.map((t) => t.id)).size === items.length, "trips");
      return items;
    })(),
    meetings: raw.meetings === undefined ? [] : (() => {
      expectField(Array.isArray(raw.meetings) && raw.meetings.length <= MAX_MEETINGS, "meetings");
      const items = list(raw.meetings, "meetings", (value, at): Meeting => {
        expectField(validMeeting(value), at);
        return value as unknown as Meeting;
      });
      expectField(new Set(items.map((m) => m.id)).size === items.length, "meetings");
      return items;
    })(),
    bookingRules: raw.bookingRules === undefined ? [] : (() => {
      expectField(Array.isArray(raw.bookingRules) && raw.bookingRules.length <= MAX_BOOKING_RULES, "bookingRules");
      const items = list(raw.bookingRules, "bookingRules", (value, at): BookingRule => {
        expectField(validBookingRule(value), at);
        return value as unknown as BookingRule;
      });
      expectField(new Set(items.map((r) => r.id)).size === items.length && new Set(items.map((r) => r.slug)).size === items.length, "bookingRules");
      return items;
    })(),
    snippets: raw.snippets === undefined ? [] : (() => {
      expectField(Array.isArray(raw.snippets) && raw.snippets.length <= MAX_SNIPPETS, "snippets");
      const items = list(raw.snippets, "snippets", (value, at): Snippet => {
        expectField(validSnippet(value), at);
        return value as unknown as Snippet;
      });
      expectField(new Set(items.map((s) => s.id)).size === items.length, "snippets");
      return items;
    })(),
    decisions: raw.decisions === undefined ? [] : (() => {
      expectField(Array.isArray(raw.decisions) && raw.decisions.length <= MAX_DECISIONS, "decisions");
      const items = list(raw.decisions, "decisions", (value, at): Decision => {
        expectField(validDecision(value), at);
        return value;
      });
      expectField(new Set(items.map((item) => item.id)).size === items.length, "decisions");
      return items;
    })(),
    sites: raw.sites === undefined ? [] : (() => {
      expectField(Array.isArray(raw.sites) && raw.sites.length <= MAX_SITES, "sites");
      const items = list(raw.sites, "sites", (value, at): Site => {
        expectField(validSite(value), at);
        const site = value as unknown as Site;
        return { ...site, checks: site.checks.slice(-MAX_CHECKS) };
      });
      expectField(new Set(items.map((s) => s.id)).size === items.length, "sites");
      return items;
    })(),
    settings: settings(raw.settings),
  };
  const bankMovements = new Map(data.budget.transactions.map((tx) => [tx.id, tx]));
  const linkedMovements = new Set<string>();
  data.invoices = data.invoices.map((invoice) => {
    if (!invoice.paymentTransactionId) return invoice;
    const tx = bankMovements.get(invoice.paymentTransactionId);
    if (tx && !linkedMovements.has(tx.id) && tx.date === invoice.paidOn && validInvoicePayment(invoice, tx)) {
      linkedMovements.add(tx.id);
      return invoice;
    }
    const copy = { ...invoice };
    delete copy.paymentTransactionId;
    return copy;
  });
  const exportedAt = wrapped && isDate(parsed.exportedAt) ? parsed.exportedAt : "";
  const finance = wrapped && parsed.finance !== undefined ? validateFinance(parsed.finance) : undefined;
  const focus = wrapped && parsed.focus !== undefined ? validateFocus(parsed.focus) : undefined;
  return { app: BACKUP_APP, version: BACKUP_VERSION, exportedAt, data, ...(finance ? { finance } : {}), ...(focus ? { focus } : {}) };
}

const category = (c: Obj, at: string): BudgetCategory => {
  expectField(isStr(c.name), `${at}.name`);
  expectField(isStr(c.color), `${at}.color`);
  expectField(optional(c.limit, (v) => isNum(v) && v >= 0), `${at}.limit`);
  expectField(optional(c.income, (v) => typeof v === "boolean"), `${at}.income`);
  return { id: c.id as string, name: c.name as string, color: c.color as string, ...(c.limit ? { limit: c.limit as number } : {}), ...(c.income ? { income: true } : {}) };
};

const transaction = (t: Obj, at: string): Transaction => {
  expectField(isDay(t.date), `${at}.date`);
  expectField(isNum(t.amount), `${at}.amount`);
  expectField(isStr(t.description), `${at}.description`);
  expectField(optional(t.categoryId, isStr), `${at}.categoryId`);
  expectField(isDate(t.createdAt), `${at}.createdAt`);
  expectField(optional(t.categorizedAt, isDate), `${at}.categorizedAt`);
  expectField(optional(t.subscriptionId, isStr), `${at}.subscriptionId`);
  expectField(optional(t.assetId, isStr), `${at}.assetId`);
  expectField(optional(t.chargeId, isStr), `${at}.chargeId`);
  expectField(optional(t.expenseId, isStr), `${at}.expenseId`);
  expectField(optional(t.accountId, isStr), `${at}.accountId`);
  expectField(optional(t.bankRef, isStr), `${at}.bankRef`);
  expectField(optional(t.bankCurrency, (v) => isStr(v) && /^[A-Z]{3}$/.test(v)), `${at}.bankCurrency`);
  expectField(optional(t.bankVariableSymbol, (v) => isStr(v) && !!normalizeBankVariableSymbol(v)), `${at}.bankVariableSymbol`);
  expectField(optional(t.fromBankCsv, (v) => v === true), `${at}.fromBankCsv`);
  const { id, date, amount, description, categoryId, createdAt, categorizedAt, subscriptionId, assetId, chargeId, expenseId, accountId, bankRef, bankCurrency, bankVariableSymbol, fromBankCsv } = t as unknown as Transaction;
  return { id, date, amount, description, ...(categoryId ? { categoryId } : {}), createdAt, ...(categorizedAt ? { categorizedAt } : {}), ...(subscriptionId ? { subscriptionId } : {}), ...(assetId ? { assetId } : {}), ...(chargeId ? { chargeId } : {}), ...(expenseId ? { expenseId } : {}), ...(accountId ? { accountId } : {}), ...(bankRef ? { bankRef } : {}), ...(bankCurrency ? { bankCurrency } : {}), ...(bankVariableSymbol ? { bankVariableSymbol } : {}), ...(fromBankCsv ? { fromBankCsv } : {}) };
};

// Fio tokens live on the device only (see fio-token.ts); an account record never carries one.
const account = (a: Obj, at: string): BankAccount => {
  expectField(isStr(a.name), `${at}.name`);
  expectField(a.provider === "fio" || a.provider === "manual", `${at}.provider`);
  expectField(isStr(a.currency) && /^[A-Z]{3}$/.test(a.currency), `${at}.currency`);
  expectField(isNum(a.balance), `${at}.balance`);
  expectField(isRealDay(a.balanceOn), `${at}.balanceOn`);
  expectField(optional(a.number, isStr), `${at}.number`);
  expectField(optional(a.iban, isStr), `${at}.iban`);
  expectField(optional(a.syncedAt, isDate), `${at}.syncedAt`);
  expectField(isDate(a.createdAt), `${at}.createdAt`);
  const { id, name, provider, currency, balance, balanceOn, number, iban, syncedAt, createdAt } = a as unknown as BankAccount;
  return { id, name, provider, currency, balance, balanceOn, ...(number ? { number } : {}), ...(iban ? { iban } : {}), ...(syncedAt ? { syncedAt } : {}), createdAt };
};

const rule = (r: Obj, at: string): CategoryRule => {
  expectField(isStr(r.match) && r.match.trim().length > 0 && r.match.length <= 200, `${at}.match`);
  expectField(isStr(r.categoryId), `${at}.categoryId`);
  expectField(optional(r.direction, (v) => v === "in" || v === "out"), `${at}.direction`);
  expectField(isDate(r.createdAt), `${at}.createdAt`);
  const { id, match, categoryId, direction, createdAt } = r as unknown as CategoryRule;
  return { id, match, categoryId, ...(direction ? { direction } : {}), createdAt };
};

const allocation = (a: Obj, at: string): Allocation => {
  expectField(isStr(a.month) && /^\d{4}-(0[1-9]|1[0-2])$/.test(a.month), `${at}.month`);
  expectField(isStr(a.categoryId), `${at}.categoryId`);
  expectField(isNum(a.amount), `${at}.amount`);
  return { month: a.month as string, categoryId: a.categoryId as string, amount: a.amount as number };
};

const CYCLES: BillingCycle[] = ["weekly", "monthly", "quarterly", "yearly"];

const subscription = (s: Obj, at: string): Subscription => {
  expectField(isStr(s.name), `${at}.name`);
  expectField(isNum(s.amount) && s.amount >= 0, `${at}.amount`);
  expectField(isStr(s.currency) && /^[A-Z]{3}$/.test(s.currency), `${at}.currency`);
  expectField(CYCLES.includes(s.cycle as BillingCycle), `${at}.cycle`);
  expectField(isRealDay(s.next), `${at}.next`);
  expectField(optional(s.categoryId, isStr), `${at}.categoryId`);
  expectField(optional(s.url, isStr), `${at}.url`);
  expectField(optional(s.cancelled, (v) => typeof v === "boolean"), `${at}.cancelled`);
  expectField(isDate(s.createdAt), `${at}.createdAt`);
  const { id, name, amount, currency, cycle, next, categoryId, url, cancelled, createdAt } = s as unknown as Subscription;
  return { id, name, amount, currency, cycle, next, ...(categoryId ? { categoryId } : {}), ...(url ? { url } : {}), ...(cancelled ? { cancelled } : {}), createdAt };
};

export const MAX_DIARY_TEXT = 20_000;

const diaryEntry = (e: Obj, at: string): DiaryEntry => {
  expectField(isRealDay(e.date), `${at}.date`);
  expectField(Number.isInteger(e.mood) && (e.mood as number) >= 1 && (e.mood as number) <= 5, `${at}.mood`);
  expectField(isStr(e.text) && e.text.length <= MAX_DIARY_TEXT, `${at}.text`);
  expectField(isDate(e.createdAt), `${at}.createdAt`);
  expectField(isDate(e.updatedAt), `${at}.updatedAt`);
  const { id, date, mood, text, createdAt, updatedAt } = e as unknown as DiaryEntry;
  return { id, date, mood, text, createdAt, updatedAt };
};

/** Keeps the latest-edited page when a backup has two for the same day. */
function oneEntryPerDay(entries: DiaryEntry[]): DiaryEntry[] {
  const byDay = new Map<string, DiaryEntry>();
  for (const e of entries) if (!byDay.has(e.date) || Date.parse(byDay.get(e.date)!.updatedAt) < Date.parse(e.updatedAt)) byDay.set(e.date, e);
  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
}

const isSleep = (v: unknown) => isNum(v) && v >= 0 && v <= 24;
const isWeight = (v: unknown) => isNum(v) && v >= 20 && v <= 500;

const workout = (w: Obj, at: string): Workout => {
  expectField(oneOf(WORKOUT_KINDS)(w.kind), `${at}.kind`);
  expectField(Number.isInteger(w.minutes) && (w.minutes as number) >= 1 && (w.minutes as number) <= 1440, `${at}.minutes`);
  const { id, kind, minutes } = w as unknown as Workout;
  return { id, kind, minutes };
};

function health(value: unknown): Health {
  if (!isObj(value) || !isObj(value.goals) || !Array.isArray(value.days)) throw new BackupParseError("shape", "health");
  const g = value.goals;
  expectField(isNum(g.sleep) && g.sleep > 0 && g.sleep <= 24, "health.goals.sleep");
  expectField(Number.isInteger(g.activeMinutes) && (g.activeMinutes as number) >= 0 && (g.activeMinutes as number) <= MAX_ACTIVE_MINUTES, "health.goals.activeMinutes");
  expectField(optional(g.weight, isWeight), "health.goals.weight");
  const byDay = new Map<string, HealthDay>();
  value.days.forEach((d, i) => {
    const at = `health.days[${i}]`;
    if (!isObj(d)) throw new BackupParseError("shape", at);
    expectField(isRealDay(d.date), `${at}.date`);
    expectField(optional(d.sleep, isSleep), `${at}.sleep`);
    expectField(optional(d.weight, isWeight), `${at}.weight`);
    expectField(isDate(d.updatedAt), `${at}.updatedAt`);
    expectField(Array.isArray(d.workouts) && d.workouts.length <= MAX_WORKOUTS_PER_DAY, `${at}.workouts`);
    const day: HealthDay = {
      date: d.date as string,
      ...(isNum(d.sleep) ? { sleep: d.sleep } : {}),
      ...(isNum(d.weight) ? { weight: d.weight } : {}),
      workouts: list(d.workouts, `${at}.workouts`, workout),
      updatedAt: d.updatedAt as string,
    };
    const seen = byDay.get(day.date);
    if (!seen || Date.parse(seen.updatedAt) < Date.parse(day.updatedAt)) byDay.set(day.date, day);
  });
  const goals = { sleep: g.sleep as number, activeMinutes: g.activeMinutes as number, ...(isNum(g.weight) ? { weight: g.weight } : {}) };
  return { goals, days: [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date)) };
}

export const MAX_LEARNING_TEXT = 2_000;
const isText = (v: unknown, max = MAX_LEARNING_TEXT) => isStr(v) && v.trim().length > 0 && v.length <= max;
const isCount = (v: unknown, max: number) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;

const book = (b: Obj, at: string): Book => {
  expectField(isText(b.title, 300), `${at}.title`);
  expectField(optional(b.author, (v) => isText(v, 300)), `${at}.author`);
  expectField(oneOf(BOOK_STATUSES)(b.status), `${at}.status`);
  expectField(optional(b.pages, (v) => isCount(v, 100_000) && (v as number) > 0), `${at}.pages`);
  expectField(isCount(b.page, 100_000) && (b.pages === undefined || b.pages === null || (b.page as number) <= (b.pages as number)), `${at}.page`);
  expectField(optional(b.rating, (v) => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 5), `${at}.rating`);
  expectField(optional(b.startedOn, isRealDay), `${at}.startedOn`);
  expectField(optional(b.finishedOn, isRealDay), `${at}.finishedOn`);
  expectField(isDate(b.createdAt), `${at}.createdAt`);
  expectField(isDate(b.updatedAt), `${at}.updatedAt`);
  const { id, title, author, status, pages, page, rating, startedOn, finishedOn, createdAt, updatedAt } = b as unknown as Book;
  return { id, title, ...(author ? { author } : {}), status, ...(pages ? { pages } : {}), page, ...(rating ? { rating } : {}), ...(startedOn ? { startedOn } : {}), ...(finishedOn ? { finishedOn } : {}), createdAt, updatedAt };
};

const article = (a: Obj, at: string): Article => {
  expectField(isText(a.url) && /^https?:\/\//i.test(a.url as string), `${at}.url`);
  expectField(isText(a.title, 500), `${at}.title`);
  expectField(optional(a.readOn, isRealDay), `${at}.readOn`);
  expectField(isDate(a.createdAt), `${at}.createdAt`);
  const { id, url, title, readOn, createdAt } = a as unknown as Article;
  return { id, url, title, ...(readOn ? { readOn } : {}), createdAt };
};

const flashcard = (c: Obj, at: string): Flashcard => {
  expectField(isText(c.deck, 100), `${at}.deck`);
  expectField(isText(c.front), `${at}.front`);
  expectField(isText(c.back), `${at}.back`);
  expectField(isRealDay(c.due), `${at}.due`);
  expectField(isCount(c.interval, 36_500), `${at}.interval`);
  expectField(isNum(c.ease) && c.ease >= 1 && c.ease <= 10, `${at}.ease`);
  expectField(isCount(c.reps, 100_000), `${at}.reps`);
  expectField(isCount(c.lapses, 100_000), `${at}.lapses`);
  expectField(isDate(c.createdAt), `${at}.createdAt`);
  const { id, deck, front, back, due, interval, ease, reps, lapses, createdAt } = c as unknown as Flashcard;
  return { id, deck, front, back, due, interval, ease, reps, lapses, createdAt };
};

const touch = (t: Obj, at: string): Touch => {
  expectField(isRealDay(t.on), `${at}.on`);
  expectField(oneOf(TOUCH_KINDS)(t.kind), `${at}.kind`);
  expectField(optional(t.note, (v) => isText(v, MAX_CONTACT_TEXT)), `${at}.note`);
  const { id, on, kind, note } = t as unknown as Touch;
  return { id, on, kind, ...(note ? { note } : {}) };
};

const invoice = (i: Obj, at: string): Invoice => {
  expectField(isText(i.number, 50), `${at}.number`);
  expectField(isText(i.client, 200), `${at}.client`);
  expectField(isRealDay(i.issued), `${at}.issued`);
  expectField(isRealDay(i.due) && (i.due as string) >= (i.issued as string), `${at}.due`);
  expectField(isNum(i.amount) && i.amount > 0 && i.amount <= 1e9, `${at}.amount`);
  expectField(isStr(i.currency) && /^[A-Z]{3}$/.test(i.currency), `${at}.currency`);
  expectField(optional(i.paidOn, isRealDay), `${at}.paidOn`);
  expectField(optional(i.paymentTransactionId, (value) => isText(value, 100) && !!value), `${at}.paymentTransactionId`);
  expectField(optional(i.description, (v) => isText(v, MAX_INVOICE_TEXT)), `${at}.description`);
  expectField(optional(i.items, (v) => Array.isArray(v) && v.length <= MAX_INVOICE_ITEMS && v.every(validInvoiceItem)), `${at}.items`);
  expectField(optional(i.recurring, (v) => isObj(v) && isText(v.contractId, 100) && !!v.contractId && isRealDay(v.period)), `${at}.recurring`);
  expectField(isDate(i.createdAt), `${at}.createdAt`);
  expectField(isDate(i.updatedAt), `${at}.updatedAt`);
  const { id, number, client, issued, due, amount, currency, paidOn, paymentTransactionId, description, items, recurring, createdAt, updatedAt } = i as unknown as Invoice;
  return { id, number, client, issued, due, amount, currency, ...(paidOn ? { paidOn } : {}), ...(paymentTransactionId ? { paymentTransactionId } : {}), ...(description ? { description } : {}), ...(items?.length ? { items: items.map(({ id, title, quantity, unit, unitPrice }) => ({ id, title, quantity, ...(unit ? { unit } : {}), unitPrice })) } : {}), ...(recurring ? { recurring: { contractId: recurring.contractId, period: recurring.period } } : {}), createdAt, updatedAt };
};

const doc = (d: Obj, at: string): Doc => {
  expectField(isText(d.title, 200), `${at}.title`);
  expectField(oneOf(DOC_KINDS)(d.kind), `${at}.kind`);
  expectField(optional(d.expires, isRealDay), `${at}.expires`);
  expectField(optional(d.every, (v) => isCount(v, 1200) && (v as number) > 0), `${at}.every`);
  expectField(isCount(d.notice, 365), `${at}.notice`);
  for (const key of ["provider", "number", "notes"] as const) expectField(optional(d[key], (v) => isText(v, MAX_DOC_TEXT)), `${at}.${key}`);
  expectField(optional(d.amount, (v) => isNum(v) && v > 0 && v <= 1e9), `${at}.amount`);
  expectField(d.amount === undefined || d.amount === null ? optional(d.currency, () => false) : isStr(d.currency) && /^[A-Z]{3}$/.test(d.currency), `${at}.currency`);
  expectField(optional(d.files, (v) => Array.isArray(v) && v.length <= MAX_DOC_FILES && v.every(validDocFile)), `${at}.files`);
  expectField(isDate(d.createdAt), `${at}.createdAt`);
  expectField(isDate(d.updatedAt), `${at}.updatedAt`);
  const { id, title, kind, expires, every, notice, provider, number, amount, currency, notes, files, createdAt, updatedAt } = d as unknown as Doc;
  return {
    id, title, kind, notice,
    ...(expires ? { expires } : {}), ...(every ? { every } : {}), ...(provider ? { provider } : {}), ...(number ? { number } : {}),
    ...(amount ? { amount, currency } : {}), ...(notes ? { notes } : {}),
    ...(files?.length ? { files: files.map(({ blobKey, mime, name }) => ({ blobKey, mime, name })) } : {}),
    createdAt, updatedAt,
  };
};

const contact = (c: Obj, at: string): Contact => {
  expectField(isText(c.name, 200), `${at}.name`);
  expectField(oneOf(CIRCLES)(c.circle), `${at}.circle`);
  expectField(optional(c.every, (v) => isCount(v, 3650) && (v as number) > 0), `${at}.every`);
  expectField(optional(c.birthday, isBirthday), `${at}.birthday`);
  for (const key of ["phone", "email", "notes"] as const) expectField(optional(c[key], (v) => isText(v, MAX_CONTACT_TEXT)), `${at}.${key}`);
  expectField(isDate(c.createdAt), `${at}.createdAt`);
  expectField(isDate(c.updatedAt), `${at}.updatedAt`);
  const touches = list(c.touches, `${at}.touches`, touch);
  expectField(touches.length <= MAX_TOUCHES, `${at}.touches`);
  const { id, name, circle, every, birthday, phone, email, notes, createdAt, updatedAt } = c as unknown as Contact;
  return {
    id, name, circle,
    ...(every ? { every } : {}), ...(birthday ? { birthday } : {}), ...(phone ? { phone } : {}), ...(email ? { email } : {}), ...(notes ? { notes } : {}),
    touches: touches.sort((a, b) => b.on.localeCompare(a.on)),
    createdAt, updatedAt,
  };
};

function learning(value: unknown): Learning {
  if (!isObj(value) || !isObj(value.reviews)) throw new BackupParseError("shape", "learning");
  expectField(isCount(value.yearlyBooks, 1000) && (value.yearlyBooks as number) > 0, "learning.yearlyBooks");
  const reviews: Learning["reviews"] = {};
  for (const [day, n] of Object.entries(value.reviews)) {
    expectField(isRealDay(day) && isCount(n, 100_000), `learning.reviews.${day}`);
    reviews[day] = n as number;
  }
  return {
    books: list(value.books, "learning.books", book),
    articles: list(value.articles, "learning.articles", article),
    cards: list(value.cards, "learning.cards", flashcard),
    yearlyBooks: value.yearlyBooks as number,
    reviews,
  };
}

function budget(value: unknown): Budget {
  if (!isObj(value)) throw new BackupParseError("shape", "budget");
  expectField(isStr(value.currency) && /^[A-Z]{3}$/.test(value.currency), "budget.currency");
  const categories = list(value.categories, "budget.categories", category);
  const ids = new Set(categories.map((c) => c.id));
  // A transaction filed under a category that is not in the backup stays, uncategorized.
  const transactions = list(value.transactions, "budget.transactions", transaction).map(({ categoryId, ...t }) => (categoryId && ids.has(categoryId) ? { ...t, categoryId } : t));
  const subscriptions = value.subscriptions === undefined ? [] : list(value.subscriptions, "budget.subscriptions", subscription).map(({ categoryId, ...s }) => (categoryId && ids.has(categoryId) ? { ...s, categoryId } : s));
  const accounts = value.accounts == null ? [] : list(value.accounts, "budget.accounts", account);
  const accountIds = new Set(accounts.map((a) => a.id));
  // A rule or envelope for a category not in the backup has nothing to file into, so it is dropped.
  const rules = value.rules == null ? [] : list(value.rules, "budget.rules", rule).filter((r) => ids.has(r.categoryId));
  const allocations = value.allocations == null ? [] : (expectField(Array.isArray(value.allocations) && value.allocations.length <= 20_000 && value.allocations.every(isObj), "budget.allocations"), (value.allocations as Obj[]).map((a, i) => allocation(a, `budget.allocations[${i}]`))).filter((a) => ids.has(a.categoryId));
  expectField(optional(value.dismissedRecurring, (v) => Array.isArray(v) && v.length <= 1000 && v.every(isStr)), "budget.dismissedRecurring");
  const dismissedRecurring = (value.dismissedRecurring as string[] | undefined) ?? [];
  return {
    currency: value.currency as string,
    categories,
    transactions: transactions.map(({ accountId, ...t }) => (accountId && accountIds.has(accountId) ? { ...t, accountId } : t)),
    subscriptions,
    ...(accounts.length ? { accounts } : {}),
    ...(rules.length ? { rules } : {}),
    ...(allocations.length ? { allocations } : {}),
    ...(dismissedRecurring.length ? { dismissedRecurring } : {}),
  };
}

function validateFocus(value: unknown): FocusHistory {
  if (!isObj(value) || !isObj(value.log)) throw new BackupParseError("shape", "focus.log");
  const log: FocusHistory["log"] = {};
  for (const [day, entry] of Object.entries(value.log)) {
    const path = `focus.log.${day}`;
    const timestamp = Date.parse(day);
    if (!isDay(day) || !Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== day || !isObj(entry)) {
      throw new BackupParseError("shape", path);
    }
    const { sessions, minutes } = entry;
    if (typeof sessions !== "number" || !Number.isSafeInteger(sessions) || sessions < 0) throw new BackupParseError("shape", `${path}.sessions`);
    if (typeof minutes !== "number" || !Number.isSafeInteger(minutes) || minutes < 0) throw new BackupParseError("shape", `${path}.minutes`);
    log[day] = { sessions, minutes };
  }
  return { log };
}

function validateFinance(value: unknown): FinanceBackup {
  if (!isObj(value)) throw new BackupParseError("shape", "finance");
  const positions = cleanPositions(value.positions);
  const alerts = cleanAlerts(value.alerts);
  const sameFields = (raw: unknown, clean: Obj) => isObj(raw) && Object.entries(clean).every(([key, v]) => raw[key] === v);
  expectField(Array.isArray(value.positions) && value.positions.length <= MAX_POSITIONS && value.positions.length === positions.length && positions.every((p, i) => sameFields((value.positions as unknown[])[i], { ...p })), "finance.positions");
  expectField(Array.isArray(value.alerts) && value.alerts.length <= MAX_ALERTS && value.alerts.length === alerts.length && alerts.every((a, i) => a.createdAt >= 0 && (a.triggeredAt === null) === (a.triggeredPrice === null) && sameFields((value.alerts as unknown[])[i], { ...a })), "finance.alerts");
  const customTickers = list(value.customTickers, "finance.customTickers", (x, at): Instrument => {
    expectField(isStr(x.id) && normalizeId(x.id) === x.id && !DEFAULT_INSTRUMENTS.some((i) => i.id === x.id), `${at}.id`);
    expectField(isStr(x.name) && x.name.trim().length > 0 && x.name.length <= 80, `${at}.name`);
    expectField(oneOf(["index", "stock", "etf", "metal", "fx", "crypto"])(x.assetClass), `${at}.assetClass`);
    const item = x as unknown as Instrument;
    expectField(x.currency === "USD" && x.unit === unitFor(item.assetClass) && x.custom === true, at);
    expectField(x.exchange === undefined || (isStr(x.exchange) && x.exchange.length > 0 && x.exchange.length <= 40), `${at}.exchange`);
    expectField(x.proxyFor === (x.assetClass === "etf" ? proxyTarget(item.id) : undefined), `${at}.proxyFor`);
    return item;
  });
  expectField(customTickers.length <= 28, "finance.customTickers");
  const todayPins = cleanTodayPins(value.todayPins, [...DEFAULT_INSTRUMENTS, ...customTickers]);
  expectField(value.todayPins === undefined || Array.isArray(value.todayPins) && todayPins.length === value.todayPins.length, "finance.todayPins");
  const trades = value.trades === undefined ? undefined : cleanTrades(value.trades);
  if (trades) {
    const byId = new Map(trades.map((t) => [t.id, t]));
    const raw = value.trades as unknown[];
    expectField(Array.isArray(raw) && raw.length <= MAX_TRADES && raw.length === trades.length && raw.every((r) => isObj(r) && isStr(r.id) && sameFields(r, { ...byId.get(r.id) }) && Object.keys(r).length === Object.keys(byId.get(r.id) ?? {}).length) && ledgerIsConsistent(trades), "finance.trades");
  }
  return { positions, alerts, customTickers, ...(value.todayPins === undefined ? {} : { todayPins }), ...(trades ? { trades } : {}) };
}
