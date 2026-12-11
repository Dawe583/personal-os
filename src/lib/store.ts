"use client";

import { createStore, getMany, promisifyRequest } from "idb-keyval";
import { create } from "zustand";
import { ACCENTS } from "./accents";
import { loadLocale } from "./locale-loader";
import { addDays, dayKey } from "./dates";
import { finishDecision, MAX_DECISIONS, startDecision, validDecision, type Decision, type DecisionPlan, type DecisionReview } from "./decisions";
import { archiveInboxItem as archiveInboxRecord, createInboxItem, fileInboxItem as fileInboxRecord, MAX_INBOX_ITEMS, reopenInboxItem as reopenInboxRecord, validInboxItem, type InboxItem, type InboxSource, type InboxTarget } from "./inbox";
import { addSubtask, changeStatus, createTask, findNoteByTitle, isAppData, moveTask, patchGoal, patchSubtask, removeSubtask, restoreDue, rollOver, rollToTomorrow, toggleFocus, toggleHabitDay, undoCompletion, type DueChange, type NewTask } from "./domain";
import { patchBook, schedule, START_EASE } from "./learning";
import { DEFAULT_SETTINGS, emptyBudget, emptyData, emptyHealth, emptyLearning, seedData } from "./seed";
import { MAX_CONTACT_TEXT, MAX_TOUCHES } from "./people";
import { cleanDocFiles, DEFAULT_NOTICE, MAX_DOC_TEXT, renewedExpiry } from "./documents";
import { itemsTotal, MAX_INVOICE_ITEMS, MAX_INVOICE_TEXT, nextInvoiceNumber, validInvoiceItem } from "./invoices";
import { invoicePaymentSuggestions, validInvoicePayment } from "./invoice-payments";
import { validJob, MAX_JOB_WORK } from "./jobs";
import { assessLaunch, launchBlockers, LAUNCH_TEMPLATE_VERSION, MAX_LAUNCHES, validLaunch, websiteLaunchChecks, type LaunchAssessment, type LaunchRun } from "./launches";
import { MAX_OFFER_ITEMS, canSendOffer, offerToJob, offerTotals, validOffer } from "./offers";
import { validServicePackage, type ServicePackage } from "./service-packages";
import { validCashflowPlan } from "./cashflow";
import { lockOn, MAX_PAPERWORK, validPaperwork, type PaperworkItem } from "./paperwork";
import { validTaxYear } from "./taxes";
import { validVoiceProfile } from "./voice";
import { assetCharges, isAssetChargeBooked, assetTransaction, validAsset, type Asset } from "./assets";
import { addAiExample, validAiExample, type AiExample } from "./ai/evals";
import { entryFromTimer, MAX_TIME_ENTRIES, MAX_TIMESHEETS, sanitizeRunningTimer, validTimeEntry, validTimesheet, type RunningTimer, type TimeEntry, type TimesheetPeriod } from "./time";
import { MAX_EXPENSES, validExpense, type Expense } from "./expenses";
import { MAX_CONTRACT_OBLIGATIONS, MAX_CONTRACTS, validContract, type Contract } from "./contracts";
import { MAX_TRIPS, MAX_VEHICLES, validTrip, validVehicle, type Trip, type Vehicle } from "./trips";
import { MAX_SNIPPETS, validSnippet, type Snippet } from "./snippets";
import { addCheck, MAX_SITES, sameSite, validSite, type Site, type SiteCheck } from "./sites";
import { MAX_BOOKING_RULES, MAX_MEETINGS, validBookingRule, validMeeting, type BookingRule, type Meeting } from "./meetings";
import type { CashflowPlan } from "./types";
import type { Job, JobChange, JobWork, Offer, OfferExpense, OfferWork } from "./types";
import { fioTransactions, ruleMatches } from "@/features/budget/engine";
import type { BankReference } from "@/features/budget/budget";
import type { FioStatement } from "./fio";
import type { BankAccount, CategoryRule, Invoice, Doc, Contact, Touch, AppData, Article, Book, Flashcard, Grade, BudgetCategory, Subscription, ChatMessage, DiaryEntry, DayKey, HealthDay, HealthGoals, Workout, Goal, Habit, ID, Locale, Note, Project, Settings, Subtask, Task, TaskStatus, Transaction } from "./types";
import { MAX_ACTIVE_MINUTES, MAX_WORKOUTS_PER_DAY } from "./types";
import { uid } from "./utils";
import { mapWikiLinks, normalizeTitle } from "./wiki";
import { mergeHealthImport } from "@/features/health/health-import-merge";
import type { ImportDay, ImportOptions, ImportSummary } from "@/features/health/apple-health";

export const DB_KEY = "personal-os:v1";
/** Each workspace field is its own IndexedDB record; DB_KEY then holds only `{ format, stamp }`. */
export const domainKey = (field: string) => `personal-os:${field}:v1`;
const WORKSPACE_FORMAT = 2;
// Before the per-domain format, older cached clients rewrote DB_KEY without fields they did not
// recognize, so these domains were also saved beside it. Those copies still fill such a workspace.
export const JOBS_KEY = "personal-os:jobs:v1";
export const OFFERS_KEY = "personal-os:offers:v1";
export const LAUNCHES_KEY = "personal-os:launches:v1";
export const CASHFLOW_KEY = "personal-os:cashflow:v1";
export const TAXES_KEY = "personal-os:taxYears:v1";
export const PAPERWORK_KEY = "personal-os:paperwork:v1";
export const VOICE_KEY = "personal-os:voice:v1";
export const AI_EXAMPLES_KEY = "personal-os:aiExamples:v1";
export const ASSETS_KEY = "personal-os:assets:v1";
export const TIME_ENTRIES_KEY = "personal-os:timeEntries:v1";
export const TIMESHEETS_KEY = "personal-os:timesheets:v1";
export const EXPENSES_KEY = "personal-os:expenses:v1";
export const CONTRACTS_KEY = "personal-os:contracts:v1";
export const VEHICLES_KEY = "personal-os:vehicles:v1";
export const TRIPS_KEY = "personal-os:trips:v1";
export const MEETINGS_KEY = "personal-os:meetings:v1";
export const BOOKING_RULES_KEY = "personal-os:bookingRules:v1";
export const SNIPPETS_KEY = "personal-os:snippets:v1";
export const SITES_KEY = "personal-os:sites:v1";
const SIDE_DOMAINS = [{ field: "jobs", valid: validJob }, { field: "offers", valid: validOffer }, { field: "packages", valid: validServicePackage }, { field: "cashflow", valid: validCashflowPlan }, { field: "launches", valid: validLaunch }, { field: "taxYears", valid: validTaxYear }, { field: "paperwork", valid: validPaperwork }, { field: "voice", valid: validVoiceProfile }, { field: "aiExamples", valid: validAiExample }, { field: "assets", valid: validAsset }, { field: "timeEntries", valid: validTimeEntry }, { field: "timesheets", valid: validTimesheet }, { field: "expenses", valid: validExpense }, { field: "contracts", valid: validContract }, { field: "vehicles", valid: validVehicle }, { field: "trips", valid: validTrip }, { field: "meetings", valid: validMeeting }, { field: "bookingRules", valid: validBookingRule }, { field: "snippets", valid: validSnippet }, { field: "sites", valid: validSite }, { field: "decisions", valid: validDecision }, { field: "inbox", valid: validInboxItem }] as const;
const workspaceDB = createStore("keyval-store", "keyval");

function isDomainWorkspace(value: unknown): value is { format: typeof WORKSPACE_FORMAT; stamp: string } {
  return (value as { format?: unknown } | undefined)?.format === WORKSPACE_FORMAT;
}

async function readWorkspace(): Promise<unknown> {
  const [stored, ...records]: unknown[] = await getMany([DB_KEY, ...DATA_KEYS.map(domainKey)]);
  const saved = Object.fromEntries(DATA_KEYS.flatMap((field, i) => records[i] === undefined ? [] : [[field, records[i]]]));
  // Older clients never write over this format: they fail to read it and their saves conflict.
  if (isDomainWorkspace(stored)) {
    SIDE_DOMAINS.forEach(({ field, valid }) => {
      const items = saved[field];
      if (items !== undefined && (!Array.isArray(items) || !items.every(valid))) throw new Error(`Invalid saved ${field}`);
    });
    return { ...saved, stamp: stored.stamp };
  }
  if (!isAppData(stored)) return stored;
  let merged: AppData = stored;
  SIDE_DOMAINS.forEach(({ field, valid }) => {
    const items = saved[field];
    if (Object.hasOwn(stored, field) || items === undefined) return;
    if (!Array.isArray(items) || !items.every(valid)) throw new Error(`Invalid saved ${field}`);
    merged = { ...merged, [field]: items };
  });
  return merged;
}
export const THEME_KEY = "personal-os:theme";
/** Synchronous copy of an unsaved change, written when the page closes before the debounced save ran. */
export const JOURNAL_KEY = "personal-os:v1:journal";
const LEGACY_TASKS_VIEW_KEY = "personal-os:tasks:view:v1";

function legacyCalendarSelected() {
  try {
    const raw = localStorage.getItem(LEGACY_TASKS_VIEW_KEY);
    return raw !== null && JSON.parse(raw)?.state?.calendar === true;
  } catch {
    return false;
  }
}

const DATA_KEYS = ["inbox", "projects", "tasks", "notes", "habits", "goals", "chat", "budget", "diary", "health", "learning", "people", "documents", "invoices", "jobs", "offers", "packages", "cashflow", "taxYears", "paperwork", "launches", "voice", "aiExamples", "assets", "timeEntries", "timesheets", "expenses", "contracts", "vehicles", "trips", "meetings", "bookingRules", "snippets", "sites", "decisions", "settings"] as const;

interface Actions {
  saveCashflowPlan: (plan: CashflowPlan) => void;
  saveTaxYear: (year: import("./taxes/types").TaxYear) => void;
  saveVoice: (profile: import("./voice").VoiceProfile) => void;
  /** Records one judged AI output (approved/edited/rejected) for Evals; returns the stored example. */
  recordAiExample: (input: Omit<AiExample, "id" | "createdAt">) => void;
  savePaperwork: (item: PaperworkItem) => void;
  deletePaperwork: (id: ID) => void;
  hydrate: () => Promise<void>;
  startWorkspace: (sample: boolean) => void;

  addInboxItem: (input: { text: string; url?: string; source?: InboxSource }) => InboxItem | undefined;
  updateInboxItem: (id: ID, patch: Partial<Pick<InboxItem, "text" | "url">>) => boolean;
  deleteInboxItem: (id: ID) => boolean;
  fileInboxItem: (id: ID, targetType: InboxTarget, targetId: ID) => boolean;
  archiveInboxItem: (id: ID) => boolean;
  reopenInboxItem: (id: ID) => boolean;

  addTask: (input: NewTask) => Task;
  updateTask: (id: ID, patch: Partial<Task>) => void;
  /** These three return the next occurrence when the change completed a repeating task. */
  setStatus: (id: ID, status: TaskStatus) => Task | undefined;
  toggleTask: (id: ID) => Task | undefined;
  moveTask: (id: ID, status: TaskStatus, index: number) => Task | undefined;
  /** Undo for a completion: restores `previous` and removes the occurrence it filed. */
  undoCompletion: (previous: Task, nextId?: ID) => void;
  /** Moves unfinished tasks due today or earlier to tomorrow; returns the changes for `restoreDue`. */
  rollUnfinished: (today?: DayKey) => DueChange[];
  restoreDue: (moved: DueChange[]) => void;
  addSubtask: (taskId: ID, title: string) => void;
  updateSubtask: (taskId: ID, subtaskId: ID, patch: Partial<Pick<Subtask, "title" | "done">>) => void;
  deleteSubtask: (taskId: ID, subtaskId: ID) => void;
  /** Returns false when today's three priorities are already taken. */
  toggleFocus: (id: ID) => boolean;
  deleteTask: (id: ID) => void;
  restoreTask: (task: Task) => void;

  addProject: (name: string, color: string) => Project;
  updateProject: (id: ID, patch: Partial<Project>) => void;
  deleteProject: (id: ID) => void;
  /** Undo for `deleteProject`: brings the project back and re-files the tasks it held. */
  restoreProject: (project: Project, taskIds: ID[], index?: number) => void;

  addNote: (input?: Partial<Pick<Note, "title" | "body" | "tags" | "url">>) => Note;
  updateNote: (id: ID, patch: Partial<Note>) => void;
  deleteNote: (id: ID) => void;
  restoreNote: (note: Note) => void;

  addHabit: (input: Pick<Habit, "name" | "emoji" | "color" | "days" | "goalId">) => Habit;
  updateHabit: (id: ID, patch: Partial<Habit>) => void;
  toggleHabit: (id: ID, day?: DayKey) => void;
  deleteHabit: (id: ID) => void;

  addGoal: (input: Pick<Goal, "title" | "target" | "unit" | "color"> & Partial<Goal>) => Goal;
  updateGoal: (id: ID, patch: Partial<Goal>) => void;
  deleteGoal: (id: ID) => void;

  pushChat: (message: Omit<ChatMessage, "id" | "createdAt">) => ChatMessage;
  updateChat: (id: ID, patch: Partial<ChatMessage>) => void;
  clearChat: () => void;

  setBudgetCurrency: (currency: string) => void;
  /** Adds a category, or updates the one with `id`. */
  saveCategory: (input: Omit<BudgetCategory, "id"> & { id?: ID }) => BudgetCategory;
  /** Removes a category; its transactions stay, uncategorized. */
  deleteCategory: (id: ID) => void;
  addTransactions: (items: Omit<Transaction, "id">[]) => Transaction[];
  backfillBankReferences: (references: ReadonlyMap<ID, BankReference>) => void;
  updateTransaction: (id: ID, patch: Partial<Omit<Transaction, "id">>) => void;
  deleteTransaction: (id: ID) => void;
  restoreTransaction: (transaction: Transaction) => void;
  saveSubscription: (input: Omit<Subscription, "id" | "createdAt"> & { id?: ID }) => Subscription;
  deleteSubscription: (id: ID) => void;
  restoreSubscription: (subscription: Subscription) => void;
  /** Adds a bank account, or updates the one with `id`. */
  saveAccount: (input: Omit<BankAccount, "id" | "createdAt"> & { id?: ID }) => BankAccount;
  /** Removes an account; its transactions stay, unlinked. */
  deleteAccount: (id: ID) => void;
  /** Saves the real balance of a Fio download and adds its new movements, filed by rules; returns the ones added. */
  importFio: (accountId: ID, statement: FioStatement, at?: string) => Transaction[];
  /** Adds a rule, or updates the one with `id`, and files uncategorized transactions it matches; returns how many. */
  saveRule: (input: Omit<CategoryRule, "id" | "createdAt"> & { id?: ID }) => number;
  deleteRule: (id: ID) => void;
  /** Sets what is assigned to an envelope in a month; 0 removes it. */
  setAllocation: (month: string, categoryId: ID, amount: number) => void;
  dismissRecurring: (key: string) => void;
  /** Writes the page for `date`, replacing any earlier page that day. */
  saveDiaryEntry: (input: Pick<DiaryEntry, "date" | "mood" | "text">) => DiaryEntry;
  deleteDiaryEntry: (id: string) => void;
  restoreDiaryEntry: (entry: DiaryEntry) => void;
  /** Sets or (with `null`) clears a day's sleep hours and weight. */
  logHealth: (date: DayKey, patch: { sleep?: number | null; weight?: number | null }) => void;
  /** Adds a workout, or returns undefined when the day already holds `MAX_WORKOUTS_PER_DAY`. */
  addWorkout: (date: DayKey, input: Omit<Workout, "id">) => Workout | undefined;
  removeWorkout: (date: DayKey, id: ID) => void;
  restoreWorkout: (date: DayKey, workout: Workout) => void;
  setHealthGoals: (patch: Partial<HealthGoals>) => void;
  importHealth: (days: ImportDay[], options: ImportOptions) => ImportSummary;
  addBook: (input: Pick<Book, "title" | "author" | "pages" | "status">) => Book;
  updateBook: (id: ID, patch: Partial<Omit<Book, "id" | "createdAt" | "updatedAt">>) => void;
  deleteBook: (id: ID) => void;
  restoreBook: (book: Book) => void;
  addArticle: (input: Pick<Article, "url" | "title">) => Article;
  toggleArticleRead: (id: ID) => void;
  deleteArticle: (id: ID) => void;
  restoreArticle: (article: Article) => void;
  addCard: (input: Pick<Flashcard, "deck" | "front" | "back">) => Flashcard;
  updateCard: (id: ID, patch: Partial<Pick<Flashcard, "deck" | "front" | "back">>) => void;
  /** Schedules the card's next review from the grade and counts the review for today. */
  reviewCard: (id: ID, grade: Grade) => void;
  deleteCard: (id: ID) => void;
  restoreCard: (card: Flashcard) => void;
  setYearlyBooks: (n: number) => void;

  addContact: (input: Pick<Contact, "name" | "circle"> & Partial<Pick<Contact, "every" | "birthday" | "phone" | "email" | "notes">>) => Contact;
  updateContact: (id: ID, patch: Partial<Pick<Contact, "name" | "circle" | "every" | "birthday" | "phone" | "email" | "notes">>) => void;
  deleteContact: (id: ID) => void;
  restoreContact: (contact: Contact) => void;
  logTouch: (id: ID, input: Pick<Touch, "kind"> & Partial<Pick<Touch, "on" | "note">>) => void;
  deleteTouch: (id: ID, touchId: ID) => void;

  addDoc: (input: Pick<Doc, "title" | "kind"> & Partial<Omit<Doc, "id" | "title" | "kind" | "createdAt" | "updatedAt">>) => Doc;
  updateDoc: (id: ID, patch: Partial<Omit<Doc, "id" | "createdAt" | "updatedAt">>) => void;
  /** Moves the expiry on by one renewal period (past today), or to `expires` when given. */
  renewDoc: (id: ID, today: DayKey, expires?: DayKey) => void;
  deleteDoc: (id: ID) => void;
  restoreDoc: (doc: Doc) => void;

  /** Numbers the invoice in the issue year's sequence unless `number` is given. */
  addInvoice: (input: Pick<Invoice, "client" | "issued" | "due" | "amount" | "currency"> & Partial<Pick<Invoice, "number" | "description" | "paidOn" | "items" | "recurring">>) => Invoice | undefined;
  updateInvoice: (id: ID, patch: Partial<Omit<Invoice, "id" | "createdAt" | "updatedAt" | "paymentTransactionId" | "paidOn">>) => void;
  /** Marks paid on `on`, or back to unpaid without it. */
  setInvoicePaid: (id: ID, on?: DayKey) => void;
  matchInvoicePayment: (invoiceId: ID, transactionId: ID) => boolean;
  unmatchInvoicePayment: (invoiceId: ID, transactionId: ID) => boolean;
  deleteInvoice: (id: ID) => void;
  restoreInvoice: (invoice: Invoice) => void;

  addJob: (input: Pick<Job, "title" | "client" | "currency" | "baselinePriceMinor" | "baselineMinutes" | "baselineScope"> & Partial<Pick<Job, "baselineDue" | "costRateMinor" | "directCostMinor">>) => Job | undefined;
  updateJob: (id: ID, patch: Partial<Pick<Job, "status" | "costRateMinor" | "directCostMinor" | "remainingMinutes">>) => void;
  addJobWork: (id: ID, entries: Omit<JobWork, "id" | "costRateMinor">[]) => void;
  deleteJobWork: (id: ID, workId: ID) => void;
  restoreJobWork: (id: ID, work: JobWork) => void;
  addJobChange: (id: ID, input: Pick<JobChange, "title" | "priceMinor" | "minutes" | "delayDays">) => void;
  decideJobChange: (id: ID, changeId: ID, status: "approved" | "rejected", decisionNote: string) => void;
  deleteJobChange: (id: ID, changeId: ID) => void;
  deleteJob: (id: ID) => void;
  restoreJob: (job: Job) => void;

  addOffer: (input: Pick<Offer, "title" | "client" | "currency" | "inquiry" | "receivedOn"> & Partial<Pick<Offer, "source">>) => Offer | undefined;
  updateOffer: (id: ID, patch: Partial<Pick<Offer, "title" | "client" | "inquiry" | "source" | "scope" | "contingencyPercent" | "discountPercent" | "costRateMinor" | "validUntil" | "deliveryDays">>) => void;
  addOfferWork: (id: ID, input: Omit<OfferWork, "id">) => void;
  addOfferExpense: (id: ID, input: Omit<OfferExpense, "id">) => void;
  removeOfferItem: (id: ID, itemId: ID) => void;
  sendOffer: (id: ID) => void;
  reviseOffer: (id: ID) => void;
  decideOffer: (id: ID, status: "approved" | "declined", decisionNote: string) => void;
  convertOffer: (id: ID) => Job | undefined;
  deleteOffer: (id: ID) => void;
  restoreOffer: (offer: Offer) => void;

  savePackage: (input: Omit<ServicePackage, "createdAt" | "updatedAt"> & Partial<Pick<ServicePackage, "createdAt" | "updatedAt">>) => ServicePackage | undefined;
  deletePackage: (id: ID) => void;
  restorePackage: (pkg: ServicePackage) => void;

  /** Adds or replaces a snippet; keeps its usage when editing. */
  saveSnippet: (input: Omit<Snippet, "id" | "uses" | "lastUsedAt" | "createdAt" | "updatedAt"> & { id?: ID }) => Snippet | undefined;
  deleteSnippet: (id: ID) => void;
  restoreSnippet: (snippet: Snippet) => void;
  /** Counts a copy for ranking. */
  useSnippet: (id: ID) => void;

  /** Adds or replaces a watched site; keeps its history when editing. */
  saveSite: (input: Pick<Site, "name" | "url" | "pinned"> & { repo?: string; id?: ID }) => Site | undefined;
  deleteSite: (id: ID) => void;
  restoreSite: (site: Site) => void;
  /** Appends one uptime probe to a site's history. */
  recordCheck: (id: ID, check: SiteCheck) => void;

  /** Adds or replaces an asset (validated whole). */
  saveAsset: (asset: Asset) => void;
  deleteAsset: (id: ID) => void;
  restoreAsset: (asset: Asset) => void;
  /** Books one purchase or instalment as a budget transaction; returns undefined when already booked. */
  bookAssetCharge: (id: ID, chargeId: string) => import("./types").Transaction | undefined;

  addLaunch: (input: { title: string; client: string; jobId?: string }) => LaunchRun | undefined;
  assessLaunch: (id: ID, checkId: ID, input: LaunchAssessment) => void;
  launchExceptionTask: (id: ID, checkId: ID) => Task | undefined;
  handOverLaunch: (id: ID) => void;
  deleteLaunch: (id: ID) => void;
  restoreLaunch: (run: LaunchRun) => void;

  addTimeEntry: (input: Omit<TimeEntry, "id" | "createdAt" | "updatedAt">) => TimeEntry | undefined;
  /** Locked entries are never edited: corrections are new entries. */
  updateTimeEntry: (id: ID, patch: Partial<Pick<TimeEntry, "jobId" | "taskId" | "date" | "minutes" | "billable" | "rateMinorPerHour" | "currency" | "note">>) => void;
  deleteTimeEntry: (id: ID) => void;
  restoreTimeEntry: (entry: TimeEntry) => void;
  startTimer: (input: Omit<RunningTimer, "startedAt">) => void;
  /** Stops the running timer into an entry; returns it, or undefined when nothing ran. */
  stopTimer: (today?: DayKey) => TimeEntry | undefined;
  discardTimer: () => void;
  /** Drafts a timesheet over the given entries and locks them to it. */
  saveTimesheet: (input: Pick<TimesheetPeriod, "clientId" | "month" | "entryIds"> & Partial<Pick<TimesheetPeriod, "note">>) => TimesheetPeriod | undefined;
  setTimesheetStatus: (id: ID, status: "sent") => void;
  markTimesheetInvoiced: (id: ID, invoiceId: ID) => void;
  /** Deletes a draft timesheet and unlocks its entries. */
  deleteTimesheet: (id: ID) => void;

  saveExpense: (input: Omit<Expense, "id" | "createdAt" | "updatedAt"> & { id?: ID }) => Expense | undefined;
  deleteExpense: (id: ID) => void;
  restoreExpense: (expense: Expense) => void;
  saveContract: (input: Omit<Contract, "id" | "createdAt" | "updatedAt"> & { id?: ID }) => Contract | undefined;
  saveVehicle: (input: Omit<Vehicle, "id"> & { id?: ID }) => Vehicle | undefined;
  deleteVehicle: (id: ID) => void;
  saveTrip: (input: Omit<Trip, "id" | "createdAt" | "updatedAt"> & { id?: ID }) => Trip | undefined;
  deleteTrip: (id: ID) => void;
  restoreTrip: (trip: Trip) => void;
  deleteContract: (id: ID) => void;
  restoreContract: (contract: Contract) => void;
  saveMeeting: (input: Omit<Meeting, "id" | "createdAt" | "updatedAt"> & { id?: ID }) => Meeting | undefined;
  deleteMeeting: (id: ID) => void;
  restoreMeeting: (meeting: Meeting) => void;
  saveBookingRule: (input: Omit<BookingRule, "id"> & { id?: ID }) => BookingRule | undefined;
  deleteBookingRule: (id: ID) => void;
  restoreBookingRule: (rule: BookingRule) => void;
  draftContractFromOffer: (offerId: ID) => Contract | undefined;
  /** Books the expense as one negative budget transaction in the budget currency; no-op when booked already. */
  bookExpense: (id: ID) => Transaction | undefined;
  unbookExpense: (id: ID) => void;

  setSettings: (patch: Partial<Settings>) => void;
  replaceData: (data: AppData) => void;
  startDecision: (plan: DecisionPlan) => Decision | undefined;
  reviewDecision: (id: ID, input: Omit<DecisionReview, "reviewedAt">) => boolean;
  deleteDecision: (id: ID) => void;
  resetToSample: () => void;
  clearAll: () => void;
}

export type SaveStatus = "loading" | "saving" | "saved" | "error" | "conflict" | "readError";
export type Store = AppData & { hydrated: boolean; needsWorkspaceChoice: boolean; saveStatus: SaveStatus; recovery?: AppData } & Actions;

function detectLocale(): Locale {
  // On the server Node exposes a meaningless en-US navigator; the Czech-first default keeps the first paint Czech.
  if (typeof window === "undefined") return "cs";
  const langs = navigator.languages?.length ? navigator.languages : [navigator.language];
  return langs.some((l) => /^(cs|sk)\b/i.test(l)) ? "cs" : "en";
}

function lastLocale(): Locale {
  try {
    const locale = JSON.parse(localStorage.getItem(THEME_KEY) ?? "{}")?.locale;
    if (locale === "cs" || locale === "en") return locale;
  } catch {}
  return detectLocale();
}

const now = () => new Date().toISOString();
// Records dated inside a locked accounting period are read-only (see PeriodLock).
const locked = (day: DayKey | undefined): boolean => !!lockOn((useStore.getState() as Store).paperwork, day);
const lockedTx = (s: Store, id: ID, date?: DayKey) => !!lockOn(s.paperwork, date) || !!lockOn(s.paperwork, s.budget.transactions.find((t) => t.id === id)?.date);
const lockedInvoice = (s: Store, id: ID, issued?: DayKey) => !!lockOn(s.paperwork, issued) || !!lockOn(s.paperwork, s.invoices.find((i) => i.id === id)?.issued);
const matchedTx = (s: Store, id: ID) => s.invoices.some((invoice) => invoice.paymentTransactionId === id);
const patchById = <T extends { id: ID }>(list: T[], id: ID, patch: Partial<T>) => list.map((x) => (x.id === id ? { ...x, ...patch } : x));

export const useStore = create<Store>()((set_, get_) => ({
  saveCashflowPlan: (plan) => { if (validCashflowPlan(plan)) set_((s) => ({ cashflow: [...s.cashflow.filter((p) => p.id !== plan.id), plan] })); },
  saveTaxYear: (year) => { if (validTaxYear(year)) set_((s) => ({ taxYears: [...s.taxYears.filter((y) => y.id !== year.id), year] })); },
  saveVoice: (profile) => { if (validVoiceProfile(profile)) set_({ voice: [profile] }); },
  recordAiExample: (input) => set_((s) => ({ aiExamples: addAiExample(s.aiExamples, input) })),
  savePaperwork: (item) => { if (!validPaperwork(item)) return; set_((s) => { const rest = s.paperwork.filter((p) => !(p.id === item.id || (item.kind === "profile" && p.kind === "profile"))); if (rest.length >= MAX_PAPERWORK) return {}; return { paperwork: [...rest, item] }; }); },
  deletePaperwork: (id) => set_((s) => ({ paperwork: s.paperwork.filter((p) => p.id !== id) })),
  ...emptyData(),
  settings: { ...DEFAULT_SETTINGS, locale: lastLocale() },
  hydrated: false,
  needsWorkspaceChoice: false,
  saveStatus: "loading",

  hydrate: async () => {
    if (get_().hydrated) return;
    set_({ saveStatus: "loading" });
    // Before reading, so no other tab's save can land between the read and hydration.
    await loadLocale(lastLocale());
    let stored: unknown;
    try {
      stored = await readWorkspace();
      if (stored !== undefined && !isAppData(stored)) throw new Error("Invalid saved workspace");
    } catch {
      if (!get_().hydrated) set_((state) => ({
        saveStatus: "readError", needsWorkspaceChoice: false, settings: { ...state.settings, locale: lastLocale() },
      }));
      return;
    }
    if (get_().hydrated) return;
    let data: AppData | undefined;
    pending = false;
    ownedJournal = undefined;
    knownStamp = stampOf(stored);
    if (isAppData(stored)) {
      // Older workspaces predate newer side domains; missing keys get their empty defaults.
      data = { ...emptyData(), ...stored };
    }
    const { journal, raw } = readJournal() ?? {};
    const recovered = !!journal && (journal.base === knownStamp || journal.inFlight === knownStamp && knownStamp !== undefined);
    if (recovered) ownedJournal = raw;
    if (recovered) data = SIDE_DOMAINS.reduce<AppData>((d, { field }) => Object.hasOwn(d, field) ? d : { ...d, [field]: isAppData(stored) ? stored[field] ?? [] : [] }, journal.data);
    const migrateCalendar = !recovered && legacyCalendarSelected();
    if (!data) {
      set_({ needsWorkspaceChoice: true, settings: { ...DEFAULT_SETTINGS, locale: detectLocale() } });
      return;
    }
    const settings = { ...DEFAULT_SETTINGS, ...data.settings };
    if (migrateCalendar) settings.tasksView = "calendar";
    applySavedWorkspace({ ...data, settings }, { hydrated: true, needsWorkspaceChoice: false, saveStatus: "saved", recovery: recovered ? undefined : journal?.data });
    persisted = recovered || migrateCalendar ? {} : snapshot(get_());
    if (recovered || migrateCalendar) queueSave();
  },

  startWorkspace: (sample) => {
    const { needsWorkspaceChoice, hydrated, settings } = get_();
    if (!needsWorkspaceChoice || hydrated) return;
    const data = sample ? seedData(settings.locale) : emptyData(settings);
    applySavedWorkspace(data, { hydrated: true, needsWorkspaceChoice: false });
    persisted = {};
    queueSave();
  },


  addInboxItem: (input) => {
    const { inbox } = get_();
    if (inbox.length >= MAX_INBOX_ITEMS) return;
    const item = createInboxItem(input, uid(), now());
    if (!item) return;
    set_({ inbox: [item, ...inbox] });
    return item;
  },
  updateInboxItem: (id, patch) => {
    const { inbox } = get_();
    const current = inbox.find((item) => item.id === id);
    if (!current) return false;
    const next: InboxItem = { ...current, ...patch, text: patch.text?.trim() ?? current.text, updatedAt: now() };
    if (patch.url !== undefined) {
      const url = patch.url.trim();
      if (url) next.url = url;
      else delete next.url;
    }
    if (!validInboxItem(next)) return false;
    set_({ inbox: inbox.map((item) => (item.id === id ? next : item)) });
    return true;
  },
  deleteInboxItem: (id) => {
    const { inbox } = get_();
    if (!inbox.some((item) => item.id === id)) return false;
    set_({ inbox: inbox.filter((item) => item.id !== id) });
    return true;
  },
  fileInboxItem: (id, targetType, targetId) => {
    const { inbox } = get_();
    const current = inbox.find((item) => item.id === id);
    const filed = current && fileInboxRecord(current, targetType, targetId, now());
    if (!filed) return false;
    set_({ inbox: inbox.map((item) => (item.id === id ? filed : item)) });
    return true;
  },
  archiveInboxItem: (id) => {
    const { inbox } = get_();
    const current = inbox.find((item) => item.id === id);
    const archived = current && archiveInboxRecord(current, now());
    if (!archived) return false;
    set_({ inbox: inbox.map((item) => (item.id === id ? archived : item)) });
    return true;
  },
  reopenInboxItem: (id) => {
    const { inbox } = get_();
    const current = inbox.find((item) => item.id === id);
    const opened = current && reopenInboxRecord(current, now());
    if (!opened) return false;
    set_({ inbox: inbox.map((item) => (item.id === id ? opened : item)) });
    return true;
  },

  addTask: (input) => {
    const task = createTask(get_().tasks, input);
    set_((s) => ({ tasks: [...s.tasks, task] }));
    return task;
  },
  updateTask: (id, patch) => {
    const { title, ...rest } = patch;
    // A time only means something on a due day.
    if ("due" in patch && !patch.due) rest.time = undefined;
    set_((s) => {
      const current = s.tasks.find((task) => task.id === id);
      if (!current) return s;
      const next = { ...current, ...rest, ...(title?.trim() ? { title: title.trim() } : {}) };
      if (next.recurrence !== "monthly") {
        next.recurrenceDay = undefined;
      } else if ("due" in patch && patch.due) {
        next.recurrenceDay = Number(patch.due.slice(-2));
      } else if (patch.recurrence === "monthly" && !current.recurrenceDay && next.due) {
        next.recurrenceDay = Number(next.due.slice(-2));
      }
      return { tasks: s.tasks.map((task) => (task.id === id ? next : task)) };
    });
  },
  setStatus: (id, status) => {
    const { tasks, next } = changeStatus(get_().tasks, id, status);
    set_({ tasks });
    return next;
  },
  toggleTask: (id) => {
    const task = get_().tasks.find((t) => t.id === id);
    return task ? get_().setStatus(id, task.status === "done" ? "todo" : "done") : undefined;
  },
  moveTask: (id, status, index) => {
    const before = get_().tasks;
    const { tasks, next } = rollOver(moveTask(before, id, status, index), before.find((t) => t.id === id));
    set_({ tasks });
    return next;
  },
  undoCompletion: (previous, nextId) => set_((s) => ({ tasks: undoCompletion(s.tasks, previous, nextId) })),
  rollUnfinished: (today = dayKey()) => {
    const { tasks, moved } = rollToTomorrow(get_().tasks, today);
    if (moved.length > 0) set_({ tasks });
    return moved;
  },
  restoreDue: (moved) => set_((s) => ({ tasks: restoreDue(s.tasks, moved) })),
  addSubtask: (taskId, title) => set_((s) => ({ tasks: s.tasks.map((t) => (t.id === taskId ? addSubtask(t, title) : t)) })),
  updateSubtask: (taskId, subtaskId, patch) => set_((s) => ({ tasks: s.tasks.map((t) => (t.id === taskId ? patchSubtask(t, subtaskId, patch) : t)) })),
  deleteSubtask: (taskId, subtaskId) => set_((s) => ({ tasks: s.tasks.map((t) => (t.id === taskId ? removeSubtask(t, subtaskId) : t)) })),
  toggleFocus: (id) => {
    const next = toggleFocus(get_().tasks, id, dayKey());
    if (!next) return false;
    set_({ tasks: next });
    return true;
  },
  deleteTask: (id) => set_((s) => ({ tasks: s.tasks.filter((t) => t.id !== id) })),
  restoreTask: (task) => set_((s) => (s.tasks.some((t) => t.id === task.id) ? s : {
    tasks: [...s.tasks, { ...task, projectId: s.projects.some((p) => p.id === task.projectId) ? task.projectId : undefined, goalId: s.goals.some((g) => g.id === task.goalId) ? task.goalId : undefined }],
  })),

  addProject: (name, color) => {
    const project: Project = { id: uid(), name: name.trim(), color, createdAt: now() };
    set_((s) => ({ projects: [...s.projects, project] }));
    return project;
  },
  updateProject: (id, patch) => set_((s) => ({ projects: patchById(s.projects, id, patch) })),
  deleteProject: (id) =>
    set_((s) => ({
      projects: s.projects.filter((p) => p.id !== id),
      tasks: s.tasks.map((t) => (t.projectId === id ? { ...t, projectId: undefined } : t)),
    })),
  restoreProject: (project, taskIds, index) =>
    set_((s) => {
      if (s.projects.some((p) => p.id === project.id)) return s;
      const ids = new Set(taskIds);
      return {
        projects: s.projects.toSpliced(index ?? s.projects.length, 0, project),
        // Tasks the user re-filed elsewhere since the delete stay where they are.
        tasks: s.tasks.map((t) => (ids.has(t.id) && !t.projectId ? { ...t, projectId: project.id } : t)),
      };
    }),

  addNote: (input = {}) => {
    const note: Note = { id: uid(), title: input.title ?? "", body: input.body ?? "", tags: input.tags ?? [], url: input.url, createdAt: now(), updatedAt: now() };
    set_((s) => ({ notes: [note, ...s.notes] }));
    return note;
  },
  updateNote: (id, patch) => set_((s) => {
    const previous = s.notes.find((note) => note.id === id);
    const renamed = previous && normalizeTitle(previous.title) && patch.title !== undefined && previous.title !== patch.title;
    return { notes: s.notes.map((note) => {
      if (note.id === id) return { ...note, ...patch, updatedAt: now() };
      if (!renamed) return note;
      const body = mapWikiLinks(note.body, (title, original) => findNoteByTitle(s.notes, title)?.id === id ? `[[${patch.title}]]` : original);
      return body === note.body ? note : { ...note, body, updatedAt: now() };
    }) };
  }),
  deleteNote: (id) => set_((s) => ({ notes: s.notes.filter((n) => n.id !== id) })),
  restoreNote: (note) => set_((s) => (s.notes.some((n) => n.id === note.id) ? s : { notes: [note, ...s.notes] })),

  addHabit: (input) => {
    const habit: Habit = { id: uid(), ...input, log: [], createdAt: now() };
    set_((s) => ({ habits: [...s.habits, habit] }));
    return habit;
  },
  updateHabit: (id, patch) => set_((s) => ({ habits: patchById(s.habits, id, patch) })),
  toggleHabit: (id, day = dayKey()) => set_((s) => ({ habits: s.habits.map((h) => (h.id === id ? toggleHabitDay(h, day) : h)) })),
  deleteHabit: (id) => set_((s) => ({ habits: s.habits.filter((h) => h.id !== id) })),

  addGoal: (input) => {
    const goal: Goal = { current: 0, milestones: [], ...input, id: uid(), createdAt: now() };
    set_((s) => ({ goals: [...s.goals, goal] }));
    return goal;
  },
  updateGoal: (id, patch) => set_((s) => ({ goals: s.goals.map((g) => g.id === id ? patchGoal(g, patch) : g) })),
  deleteGoal: (id) => set_((s) => ({
    goals: s.goals.filter((g) => g.id !== id),
    tasks: s.tasks.map((task) => (task.goalId === id ? { ...task, goalId: undefined } : task)),
    habits: s.habits.map((habit) => (habit.goalId === id ? { ...habit, goalId: undefined } : habit)),
  })),

  pushChat: (message) => {
    const full: ChatMessage = { ...message, id: uid(), createdAt: now() };
    set_((s) => ({ chat: [...s.chat, full] }));
    return full;
  },
  updateChat: (id, patch) => set_((s) => ({ chat: patchById(s.chat, id, patch) })),
  clearChat: () => set_({ chat: [] }),

  setBudgetCurrency: (currency) => set_((s) => ({ budget: { ...s.budget, currency } })),
  saveCategory: ({ id, ...input }) => {
    const category: BudgetCategory = { ...input, id: id ?? uid(), name: input.name.trim() };
    if (!(category.limit && category.limit > 0)) delete category.limit;
    if (!category.income) delete category.income;
    set_((s) => {
      const exists = s.budget.categories.some((c) => c.id === category.id);
      const categories = exists ? s.budget.categories.map((c) => (c.id === category.id ? category : c)) : [...s.budget.categories, category];
      return { budget: { ...s.budget, categories } };
    });
    return category;
  },
  deleteCategory: (id) => set_((s) => ({
    budget: {
      ...s.budget,
      categories: s.budget.categories.filter((c) => c.id !== id),
      transactions: s.budget.transactions.map((t) => (t.categoryId === id ? { ...t, categoryId: undefined } : t)),
      subscriptions: s.budget.subscriptions.map((x) => (x.categoryId === id ? { ...x, categoryId: undefined } : x)),
      rules: (s.budget.rules ?? []).filter((r) => r.categoryId !== id),
      allocations: (s.budget.allocations ?? []).filter((a) => a.categoryId !== id),
    },
  })),
  addTransactions: (items) => {
    const added: Transaction[] = items.filter((item) => !locked(item.date)).map((item) => ({ ...item, id: uid() }));
    set_((s) => ({ budget: { ...s.budget, transactions: [...s.budget.transactions, ...added] } }));
    return added;
  },
  backfillBankReferences: (references) => {
    if (!references.size) return;
    set_((s) => ({ budget: { ...s.budget, transactions: s.budget.transactions.map((tx) => {
      const reference = references.get(tx.id);
      return reference && tx.fromBankCsv && !tx.bankVariableSymbol && !lockOn(s.paperwork, tx.date)
        ? { ...tx, ...reference }
        : tx;
    }) } }));
  },
  updateTransaction: (id, patch) => set_((s) => lockedTx(s, id, patch.date) || (matchedTx(s, id) && ("amount" in patch || "date" in patch || "bankCurrency" in patch || "bankVariableSymbol" in patch)) ? {} : ({
    budget: { ...s.budget, transactions: patchById<Transaction>(s.budget.transactions, id, "categoryId" in patch ? { ...patch, categorizedAt: new Date().toISOString() } : patch) },
  })),
  deleteTransaction: (id) => set_((s) => lockedTx(s, id) || matchedTx(s, id) ? {} : ({ budget: { ...s.budget, transactions: s.budget.transactions.filter((t) => t.id !== id) } })),
  saveSubscription: ({ id, ...input }) => {
    if (!Number.isFinite(input.amount)) throw new RangeError("Subscription amount must be finite");
    const existing = id ? get_().budget.subscriptions.find((s) => s.id === id) : undefined;
    const subscription: Subscription = { ...input, id: existing?.id ?? uid(), name: input.name.trim(), amount: Math.abs(input.amount), createdAt: existing?.createdAt ?? new Date().toISOString() };
    set_((s) => ({ budget: { ...s.budget, subscriptions: existing ? s.budget.subscriptions.map((x) => (x.id === subscription.id ? subscription : x)) : [...s.budget.subscriptions, subscription] } }));
    return subscription;
  },
  deleteSubscription: (id) => set_((s) => ({ budget: { ...s.budget, subscriptions: s.budget.subscriptions.filter((x) => x.id !== id) } })),
  restoreSubscription: (subscription) => set_((s) => ({ budget: { ...s.budget, subscriptions: [...s.budget.subscriptions.filter((x) => x.id !== subscription.id), subscription] } })),
  saveAccount: ({ id, ...input }) => {
    if (!Number.isFinite(input.balance)) throw new RangeError("Account balance must be finite");
    const accounts = get_().budget.accounts ?? [];
    const existing = id ? accounts.find((a) => a.id === id) : undefined;
    const account: BankAccount = { ...existing, ...input, id: existing?.id ?? uid(), name: input.name.trim(), createdAt: existing?.createdAt ?? now() };
    set_((s) => ({ budget: { ...s.budget, accounts: existing ? accounts.map((a) => (a.id === account.id ? account : a)) : [...accounts, account] } }));
    return account;
  },
  deleteAccount: (id) => set_((s) => ({
    budget: { ...s.budget, accounts: (s.budget.accounts ?? []).filter((a) => a.id !== id), transactions: s.budget.transactions.map(({ accountId, ...t }) => (accountId && accountId !== id ? { ...t, accountId } : t)) },
  })),
  importFio: (accountId, statement, at = now()) => {
    const { budget } = get_();
    const account = budget.accounts?.find((a) => a.id === accountId);
    if (!account) return [];
    const added = fioTransactions(statement, accountId, budget.transactions, budget.rules ?? [], at).filter((t) => !locked(t.date)).map((t) => ({ ...t, id: uid() }));
    const { number, iban, currency, balance, balanceOn } = statement.account;
    const updated: BankAccount = { ...account, number, ...(iban ? { iban } : {}), currency, balance, balanceOn, syncedAt: at };
    const refs = new Map(statement.transactions.filter((tx) => tx.bankRef && tx.bankVariableSymbol).map((tx) => [tx.bankRef, tx]));
    const existing = budget.transactions.map((tx) => {
      if (tx.accountId !== accountId || tx.bankVariableSymbol || !tx.bankRef) return tx;
      const bank = refs.get(tx.bankRef);
      return bank?.date === tx.date && bank.amount === tx.amount && !locked(tx.date)
        ? { ...tx, bankCurrency: currency, bankVariableSymbol: bank.bankVariableSymbol }
        : tx;
    });
    set_((s) => ({ budget: { ...s.budget, accounts: (s.budget.accounts ?? []).map((a) => (a.id === accountId ? updated : a)), transactions: [...existing, ...added] } }));
    return added;
  },
  saveRule: ({ id, ...input }) => {
    const rules = get_().budget.rules ?? [];
    const existing = id ? rules.find((r) => r.id === id) : undefined;
    const rule: CategoryRule = { ...input, id: existing?.id ?? uid(), match: input.match.trim(), createdAt: existing?.createdAt ?? now() };
    if (!rule.direction) delete rule.direction;
    const next = existing ? rules.map((r) => (r.id === rule.id ? rule : r)) : [...rules, rule];
    const hits = ruleMatches(get_().budget.transactions.filter((t) => !lockOn(get_().paperwork, t.date)), next);
    const at = now();
    set_((s) => ({ budget: { ...s.budget, rules: next, transactions: s.budget.transactions.map((t) => (hits.has(t.id) ? { ...t, categoryId: hits.get(t.id), categorizedAt: at } : t)) } }));
    return hits.size;
  },
  deleteRule: (id) => set_((s) => ({ budget: { ...s.budget, rules: (s.budget.rules ?? []).filter((r) => r.id !== id) } })),
  setAllocation: (month, categoryId, amount) => {
    if (!Number.isFinite(amount)) throw new RangeError("Allocation must be finite");
    const value = Math.round(amount * 100) / 100;
    set_((s) => {
      const rest = (s.budget.allocations ?? []).filter((a) => a.month !== month || a.categoryId !== categoryId);
      return { budget: { ...s.budget, allocations: value ? [...rest, { month, categoryId, amount: value }] : rest } };
    });
  },
  dismissRecurring: (key) => set_((s) => ({ budget: { ...s.budget, dismissedRecurring: [...new Set([...(s.budget.dismissedRecurring ?? []), key])] } })),
  saveDiaryEntry: ({ date, mood, text }) => {
    const now = new Date().toISOString();
    const existing = get_().diary.find((e) => e.date === date);
    const entry: DiaryEntry = { id: existing?.id ?? uid(), date, mood, text: text.trim(), createdAt: existing?.createdAt ?? now, updatedAt: now };
    set_((s) => ({ diary: [...s.diary.filter((e) => e.date !== date), entry].sort((a, b) => a.date.localeCompare(b.date)) }));
    return entry;
  },
  deleteDiaryEntry: (id) => set_((s) => ({ diary: s.diary.filter((e) => e.id !== id) })),
  // A page written for that day since the delete wins over the undo.
  restoreDiaryEntry: (entry) => set_((s) => (s.diary.some((e) => e.date === entry.date && e.id !== entry.id) ? {} : { diary: [...s.diary.filter((e) => e.id !== entry.id), entry].sort((a, b) => a.date.localeCompare(b.date)) })),
  logHealth: (date, patch) => set_((s) => ({ health: { ...s.health, days: editHealthDay(s.health.days, date, (d) => {
    const next = { ...d };
    for (const key of ["sleep", "weight"] as const) {
      if (patch[key] === null) delete next[key];
      else if (patch[key] !== undefined) next[key] = patch[key];
    }
    return next;
  }) } })),
  addWorkout: (date, input) => {
    if ((get_().health.days.find((d) => d.date === date)?.workouts.length ?? 0) >= MAX_WORKOUTS_PER_DAY) return undefined;
    const workout: Workout = { id: uid(), kind: input.kind, minutes: Math.min(1440, Math.max(1, Math.round(input.minutes))) };
    set_((s) => ({ health: { ...s.health, days: editHealthDay(s.health.days, date, (d) => ({ ...d, workouts: [...d.workouts, workout] })) } }));
    return workout;
  },
  removeWorkout: (date, id) => set_((s) => ({ health: { ...s.health, days: editHealthDay(s.health.days, date, (d) => ({ ...d, workouts: d.workouts.filter((w) => w.id !== id) })) } })),
  restoreWorkout: (date, workout) => set_((s) => ({ health: { ...s.health, days: editHealthDay(s.health.days, date, (d) => {
    const others = d.workouts.filter((w) => w.id !== workout.id);
    return others.length >= MAX_WORKOUTS_PER_DAY ? d : { ...d, workouts: [...others, workout] };
  }) } })),
  setHealthGoals: (patch) => set_((s) => {
    const goals = { ...s.health.goals, ...patch };
    goals.sleep = Math.min(24, Math.max(0.5, goals.sleep));
    goals.activeMinutes = Math.min(MAX_ACTIVE_MINUTES, Math.max(0, Math.round(goals.activeMinutes)));
    if (goals.weight !== undefined) goals.weight = Math.min(500, Math.max(20, goals.weight));
    return { health: { ...s.health, goals } };
  }),
  importHealth: (days, options) => {
    let summary: ImportSummary = { days: 0, measurements: 0, workouts: 0, skipped: 0 };
    set_((s) => {
      const merged = mergeHealthImport(s.health.days, days, options, now());
      summary = merged.summary;
      return summary.days ? { health: { ...s.health, days: merged.days } } : {};
    });
    return summary;
  },
  addBook: ({ title, author, pages, status }) => {
    const now = new Date().toISOString();
    const book = patchBook({ id: uid(), title: title.trim().slice(0, 300), ...(author?.trim() ? { author: author.trim().slice(0, 300) } : {}), ...(pages && pages >= 1 ? { pages: Math.min(100_000, Math.round(pages)) } : {}), status, page: 0, createdAt: now, updatedAt: now }, {}, dayKey());
    set_((s) => ({ learning: { ...s.learning, books: [...s.learning.books, book] } }));
    return book;
  },
  updateBook: (id, patch) => set_((s) => ({ learning: { ...s.learning, books: s.learning.books.map((b) => (b.id === id ? { ...patchBook(b, patch, dayKey()), updatedAt: new Date().toISOString() } : b)) } })),
  deleteBook: (id) => set_((s) => ({ learning: { ...s.learning, books: s.learning.books.filter((b) => b.id !== id) } })),
  restoreBook: (book) => set_((s) => ({ learning: { ...s.learning, books: [...s.learning.books.filter((b) => b.id !== book.id), book] } })),
  addArticle: ({ url, title }) => {
    const article: Article = { id: uid(), url: url.trim().slice(0, 2000), title: (title.trim() || url.trim()).slice(0, 500), createdAt: new Date().toISOString() };
    set_((s) => ({ learning: { ...s.learning, articles: [...s.learning.articles, article] } }));
    return article;
  },
  toggleArticleRead: (id) => set_((s) => ({ learning: { ...s.learning, articles: s.learning.articles.map(({ readOn, ...a }) => (a.id === id ? (readOn ? a : { ...a, readOn: dayKey() }) : { ...a, ...(readOn ? { readOn } : {}) })) } })),
  deleteArticle: (id) => set_((s) => ({ learning: { ...s.learning, articles: s.learning.articles.filter((a) => a.id !== id) } })),
  restoreArticle: (article) => set_((s) => ({ learning: { ...s.learning, articles: [...s.learning.articles.filter((a) => a.id !== article.id), article] } })),
  addCard: ({ deck, front, back }) => {
    const card: Flashcard = { id: uid(), deck: deck.trim().slice(0, 100), front: front.trim().slice(0, 2000), back: back.trim().slice(0, 2000), due: dayKey(), interval: 0, ease: START_EASE, reps: 0, lapses: 0, createdAt: new Date().toISOString() };
    set_((s) => ({ learning: { ...s.learning, cards: [...s.learning.cards, card] } }));
    return card;
  },
  updateCard: (id, patch) => set_((s) => ({ learning: { ...s.learning, cards: s.learning.cards.map((c) => (c.id === id ? { ...c, ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v?.trim()).map(([k, v]) => [k, v.trim().slice(0, k === "deck" ? 100 : 2000)])) } : c)) } })),
  reviewCard: (id, grade) => {
    const today = dayKey();
    set_((s) => ({ learning: { ...s.learning, cards: s.learning.cards.map((c) => (c.id === id ? schedule(c, grade, today) : c)), reviews: { ...s.learning.reviews, [today]: (s.learning.reviews[today] ?? 0) + 1 } } }));
  },
  deleteCard: (id) => set_((s) => ({ learning: { ...s.learning, cards: s.learning.cards.filter((c) => c.id !== id) } })),
  restoreCard: (card) => set_((s) => ({ learning: { ...s.learning, cards: [...s.learning.cards.filter((c) => c.id !== card.id), card] } })),
  setYearlyBooks: (n) => set_((s) => ({ learning: { ...s.learning, yearlyBooks: Math.min(1000, Math.max(1, Math.round(n))) } })),

  addContact: (input) => {
    const now = new Date().toISOString();
    const contact: Contact = { ...cleanContact({ ...input, name: input.name.trim().slice(0, 200) || "?" }), id: uid(), touches: [], createdAt: now, updatedAt: now } as Contact;
    set_((s) => ({ people: [...s.people, contact] }));
    return contact;
  },
  updateContact: (id, patch) => set_((s) => ({ people: s.people.map((c) => (c.id === id ? { ...cleanContact({ ...c, ...patch, name: patch.name?.trim() ? patch.name.trim().slice(0, 200) : c.name }), updatedAt: new Date().toISOString() } as Contact : c)) })),
  deleteContact: (id) => set_((s) => ({ people: s.people.filter((c) => c.id !== id) })),
  restoreContact: (contact) => set_((s) => ({ people: [...s.people.filter((c) => c.id !== contact.id), contact] })),
  logTouch: (id, { kind, on = dayKey(), note }) => {
    const text = note?.trim().slice(0, MAX_CONTACT_TEXT);
    const touch: Touch = { id: uid(), on, kind, ...(text ? { note: text } : {}) };
    set_((s) => ({ people: s.people.map((c) => (c.id === id && c.touches.length < MAX_TOUCHES ? { ...c, touches: [touch, ...c.touches].sort((a, b) => b.on.localeCompare(a.on)), updatedAt: new Date().toISOString() } : c)) }));
  },
  addDoc: (input) => {
    const now = new Date().toISOString();
    const doc = { ...cleanDoc({ notice: DEFAULT_NOTICE, ...input, title: input.title.trim().slice(0, 200) || "?" }), id: uid(), createdAt: now, updatedAt: now } as Doc;
    set_((s) => ({ documents: [...s.documents, doc] }));
    return doc;
  },
  updateDoc: (id, patch) => set_((s) => ({ documents: s.documents.map((d) => (d.id === id ? { ...cleanDoc({ ...d, ...patch, title: patch.title?.trim() ? patch.title.trim().slice(0, 200) : d.title }), updatedAt: new Date().toISOString() } as Doc : d)) })),
  renewDoc: (id, today, expires) => set_((s) => ({
    documents: s.documents.map((d) => {
      const next = expires ?? renewedExpiry(d, today);
      return d.id === id && next ? { ...d, expires: next, updatedAt: new Date().toISOString() } : d;
    }),
  })),
  addInvoice: (input) => {
    const now = new Date().toISOString();
    const number = input.number?.trim() || nextInvoiceNumber(get_().invoices, Number(input.issued.slice(0, 4)));
    const invoice = { ...cleanInvoice({ ...input, number }), id: uid(), createdAt: now, updatedAt: now } as Invoice;
    if (locked(invoice.issued)) return;
    set_((s) => ({ invoices: [...s.invoices, invoice] }));
    return invoice;
  },
  updateInvoice: (id, patch) => set_((s) => {
    if (lockedInvoice(s, id, patch.issued)) return {};
    const invoice = s.invoices.find((i) => i.id === id);
    if (!invoice || (invoice.paymentTransactionId && (["number", "amount", "currency", "issued", "items"] as const).some((key) => key in patch))) return {};
    const updated = cleanInvoice({ ...invoice, ...patch, number: patch.number?.trim() || invoice.number, client: patch.client?.trim() || invoice.client, updatedAt: now() });
    if (invoice.paymentTransactionId) updated.amount = invoice.amount;
    return { invoices: s.invoices.map((i) => i === invoice ? updated : i) };
  }),
  setInvoicePaid: (id, on) => set_((s) => {
    const invoice = s.invoices.find((i) => i.id === id);
    if (!invoice || invoice.paymentTransactionId || lockOn(s.paperwork, on) || lockOn(s.paperwork, invoice.paidOn)) return {};
    return { invoices: s.invoices.map((i) => i === invoice ? cleanInvoice({ ...i, paidOn: on, updatedAt: now() }) : i) };
  }),
  matchInvoicePayment: (invoiceId, transactionId) => {
    const s = get_();
    const tx = invoicePaymentSuggestions(s.invoices, s.budget.transactions).get(invoiceId);
    if (!tx || tx.id !== transactionId || lockedInvoice(s, invoiceId) || lockOn(s.paperwork, tx.date)) return false;
    set_({ invoices: patchById(s.invoices, invoiceId, { paidOn: tx.date, paymentTransactionId: tx.id, updatedAt: now() }) });
    return true;
  },
  unmatchInvoicePayment: (invoiceId, transactionId) => {
    const s = get_();
    const invoice = s.invoices.find((i) => i.id === invoiceId);
    if (!invoice || invoice.paymentTransactionId !== transactionId || lockedInvoice(s, invoiceId) || lockOn(s.paperwork, invoice.paidOn)) return false;
    set_({ invoices: s.invoices.map((i) => i === invoice ? cleanInvoice({ ...i, paidOn: undefined, updatedAt: now() }) : i) });
    return true;
  },
  // Deleting an invoice sends its timesheets back to sent; restoring it re-marks them invoiced.
  deleteInvoice: (id) => set_((s) => lockedInvoice(s, id) || s.invoices.some((i) => i.id === id && i.paymentTransactionId) ? {} : ({ invoices: s.invoices.filter((i) => i.id !== id), timesheets: s.timesheets.map((t) => t.invoiceId === id ? { ...t, status: "sent", updatedAt: now() } : t) })),
  restoreInvoice: (invoice) => set_((s) => {
    if (lockedInvoice(s, invoice.id, invoice.issued) || s.invoices.some((i) => i.id === invoice.id && i.paymentTransactionId)) return {};
    const tx = s.budget.transactions.find((t) => t.id === invoice.paymentTransactionId);
    if (invoice.paymentTransactionId && (!tx || tx.date !== invoice.paidOn || !validInvoicePayment(invoice, tx) || matchedTx(s, tx.id))) return {};
    return { invoices: [...s.invoices.filter((i) => i.id !== invoice.id), invoice], timesheets: s.timesheets.map((t) => t.invoiceId === invoice.id ? { ...t, status: "invoiced", updatedAt: now() } : t) };
  }),

  addJob: (input) => {
    const now = new Date().toISOString();
    const job: Job = { ...input, title: input.title.trim(), client: input.client.trim(), id: uid(), status: "active", baselineCostRateMinor: input.costRateMinor, baselineDirectCostMinor: input.directCostMinor ?? 0, directCostMinor: input.directCostMinor ?? 0, work: [], changes: [], createdAt: now, updatedAt: now };
    if (!validJob(job)) return;
    set_((s) => ({ jobs: [...s.jobs, job] }));
    return job;
  },
  updateJob: (id, patch) => set_((s) => ({ jobs: editJob(s.jobs, id, (job) => ({ ...job,
    ...Object.fromEntries((["status", "costRateMinor", "directCostMinor", "remainingMinutes"] as const).filter((key) => Object.hasOwn(patch, key)).map((key) => [key, patch[key]])),
    ...(Object.hasOwn(patch, "remainingMinutes") ? { estimateUpdatedAt: new Date().toISOString() } : {}) })) })),
  addJobWork: (id, entries) => set_((s) => ({ jobs: editJob(s.jobs, id, (job) => job.work.length + entries.length > MAX_JOB_WORK ? job : ({ ...job, work: [...job.work, ...entries.map((entry) => ({ ...entry, note: entry.note.trim(), id: uid(), costRateMinor: job.costRateMinor }))] })) })),
  deleteJobWork: (id, workId) => set_((s) => ({ jobs: editJob(s.jobs, id, (job) => ({ ...job, work: job.work.filter((w) => w.id !== workId) })) })),
  restoreJobWork: (id, work) => set_((s) => ({ jobs: editJob(s.jobs, id, (job) => ({ ...job, work: [...job.work.filter((w) => w.id !== work.id), work] })) })),
  addJobChange: (id, input) => set_((s) => ({ jobs: editJob(s.jobs, id, (job) => ({ ...job, changes: [...job.changes, { ...input, title: input.title.trim(), id: uid(), status: "proposed" }] })) })),
  decideJobChange: (id, changeId, status, decisionNote) => set_((s) => ({ jobs: editJob(s.jobs, id, (job) => ({ ...job, changes: job.changes.map((c) => c.id === changeId && c.status === "proposed" ? { ...c, status, decisionNote: decisionNote.trim(), decidedAt: new Date().toISOString() } : c) })) })),
  deleteJobChange: (id, changeId) => set_((s) => ({ jobs: editJob(s.jobs, id, (job) => ({ ...job, changes: job.changes.filter((c) => c.id !== changeId || c.status !== "proposed") })) })),
  deleteJob: (id) => set_((s) => ({ jobs: s.jobs.filter((j) => j.id !== id) })),
  restoreJob: (job) => { if (validJob(job)) set_((s) => ({ jobs: s.jobs.some((j) => j.id === job.id) ? s.jobs : [...s.jobs, job] })); },

  addOffer: (input) => {
    const now = new Date().toISOString();
    const offer: Offer = { ...input, title: input.title.trim(), client: input.client.trim(), inquiry: input.inquiry.trim(), ...(input.source?.trim() ? { source: input.source.trim() } : { source: undefined }),
      id: uid(), status: "open", scope: "", work: [], expenses: [], contingencyPercent: 0, discountPercent: 0, validUntil: addDays(dayKey(), 14), createdAt: now, updatedAt: now };
    if (!offer.source) delete offer.source;
    if (!validOffer(offer)) return;
    set_((s) => ({ offers: [...s.offers, offer] }));
    return offer;
  },
  // A sent or decided offer is evidence of what the client saw; revise it back to open before editing.
  updateOffer: (id, patch) => set_((s) => ({ offers: editOffer(s.offers, id, (q) => q.status !== "open" ? q : { ...q,
    ...Object.fromEntries((["title", "client", "inquiry", "source", "scope", "contingencyPercent", "discountPercent", "costRateMinor", "validUntil", "deliveryDays"] as const)
      .filter((key) => Object.hasOwn(patch, key)).map((key) => [key, typeof patch[key] === "string" ? (patch[key] as string).trim() : patch[key]])) }) })),
  addOfferWork: (id, input) => set_((s) => ({ offers: editOffer(s.offers, id, (q) => q.status !== "open" || q.work.length + q.expenses.length >= MAX_OFFER_ITEMS ? q : { ...q, work: [...q.work, { ...input, title: input.title.trim(), id: uid() }] }) })),
  addOfferExpense: (id, input) => set_((s) => ({ offers: editOffer(s.offers, id, (q) => q.status !== "open" || q.work.length + q.expenses.length >= MAX_OFFER_ITEMS ? q : { ...q, expenses: [...q.expenses, { ...input, title: input.title.trim(), id: uid() }] }) })),
  removeOfferItem: (id, itemId) => set_((s) => ({ offers: editOffer(s.offers, id, (q) => q.status !== "open" ? q : { ...q, work: q.work.filter((w) => w.id !== itemId), expenses: q.expenses.filter((e) => e.id !== itemId) }) })),
  sendOffer: (id) => set_((s) => ({ offers: editOffer(s.offers, id, (q) => canSendOffer(q) ? { ...q, status: "sent", sentAt: new Date().toISOString() } : q) })),
  reviseOffer: (id) => set_((s) => ({ offers: editOffer(s.offers, id, (q) => q.status !== "sent" ? q : { ...q, status: "open", sentAt: undefined }) })),
  decideOffer: (id, status, decisionNote) => set_((s) => ({ offers: editOffer(s.offers, id, (q) => q.status !== "sent" ? q : { ...q, status, decisionNote: decisionNote.trim(), decidedAt: new Date().toISOString() }) })),
  convertOffer: (id) => {
    const offer = get_().offers.find((q) => q.id === id);
    const input = offer && offerToJob(offer, dayKey());
    if (!offer || !input) return;
    const now = new Date().toISOString();
    const job: Job = { ...input, id: uid(), status: "active", baselineCostRateMinor: input.costRateMinor, baselineDirectCostMinor: input.directCostMinor ?? 0, directCostMinor: input.directCostMinor ?? 0, work: [], changes: [], createdAt: now, updatedAt: now };
    if (job.baselineCostRateMinor === undefined) delete job.baselineCostRateMinor;
    const linked = { ...offer, jobId: job.id, updatedAt: now };
    if (!validJob(job) || !validOffer(linked)) return;
    // Contracts drafted from this offer now cover the new job too.
    set_((s) => ({ jobs: [...s.jobs, job], offers: s.offers.map((q) => q.id === id ? linked : q),
      contracts: s.contracts.map((c) => c.offerIds.includes(id) && !c.jobIds.includes(job.id) ? { ...c, jobIds: [...c.jobIds, job.id], updatedAt: now } : c) }));
    return job;
  },
  deleteOffer: (id) => set_((s) => ({ offers: s.offers.filter((q) => q.id !== id) })),
  restoreOffer: (offer) => { if (validOffer(offer)) set_((s) => ({ offers: s.offers.some((q) => q.id === offer.id) ? s.offers : [...s.offers, offer] })); },
  savePackage: (input) => {
    const stamp = now();
    const pkg: ServicePackage = { ...input, name: input.name.trim(), description: input.description.trim(), scope: input.scope.trim(), createdAt: input.createdAt ?? stamp, updatedAt: input.updatedAt ?? stamp };
    if (!validServicePackage(pkg)) return;
    set_((s) => ({ packages: [...s.packages.filter((p) => p.id !== pkg.id), pkg] }));
    return pkg;
  },
  deletePackage: (id) => set_((s) => ({ packages: s.packages.filter((p) => p.id !== id) })),
  restorePackage: (pkg) => { if (validServicePackage(pkg)) set_((s) => ({ packages: s.packages.some((p) => p.id === pkg.id) ? s.packages : [...s.packages, pkg] })); },


  addTimeEntry: (input) => {
    const stamp = now();
    const entry: TimeEntry = { ...input, clientId: input.clientId?.trim() || (input.jobId ? get_().jobs.find((j) => j.id === input.jobId)?.client : undefined), note: input.note?.trim() || undefined, id: uid(), createdAt: stamp, updatedAt: stamp };
    if (entry.clientId === undefined) delete entry.clientId;
    if (!validTimeEntry(entry)) return;
    if (get_().timeEntries.length >= MAX_TIME_ENTRIES) return;
    set_((s) => ({ timeEntries: [...s.timeEntries, entry] }));
    return entry;
  },
  updateTimeEntry: (id, patch) => set_((s) => ({ timeEntries: s.timeEntries.map((e) => {
    if (e.id !== id || e.lockedBy) return e;
    const job = Object.hasOwn(patch, "jobId") ? s.jobs.find((j) => j.id === patch.jobId) : s.jobs.find((j) => j.id === e.jobId);
    const next: TimeEntry = { ...e, ...patch, clientId: (Object.hasOwn(patch, "jobId") ? job?.client : undefined) ?? e.clientId, note: Object.hasOwn(patch, "note") ? (patch.note?.trim() || undefined) : e.note, updatedAt: now() };
    return validTimeEntry(next) ? next : e;
  }) })),
  deleteTimeEntry: (id) => set_((s) => ({ timeEntries: s.timeEntries.filter((e) => e.id !== id || e.lockedBy) })),
  restoreTimeEntry: (entry) => { if (validTimeEntry(entry)) set_((s) => ({ timeEntries: s.timeEntries.some((e) => e.id === entry.id) || s.timeEntries.length >= MAX_TIME_ENTRIES ? s.timeEntries : [...s.timeEntries, entry] })); },
  startTimer: (input) => set_((s) => s.settings.runningTimer ? {} : { settings: { ...s.settings, runningTimer: { ...input, startedAt: now() } } }),
  stopTimer: (today = dayKey()) => {
    const timer = get_().settings.runningTimer;
    if (!timer) return;
    const elapsed = Math.max(1, Math.round((Date.now() - Date.parse(timer.startedAt)) / 60_000));
    const job = timer.jobId ? get_().jobs.find((j) => j.id === timer.jobId) : undefined;
    // A day caps an entry at 24 h; longer timers split into one entry per day. A frozen
    // remainder stays anchored on its original days; time tracked since belongs to today.
    const startMs = Date.parse(timer.startedAt);
    const chunks: { minutes: number; endDay: string; endMs: number; startMs: number }[] = [];
    if (timer.pendingMinutes) chunks.push({ minutes: timer.pendingMinutes, endDay: timer.logUntil ?? today, endMs: startMs + timer.pendingMinutes * 60_000, startMs });
    const tracked = elapsed - (timer.pendingMinutes ?? 0);
    if (tracked > 0) chunks.push({ minutes: tracked, endDay: today, endMs: Date.now(), startMs: startMs + (timer.pendingMinutes ?? 0) * 60_000 });
    let last: TimeEntry | undefined;
    let pendingMinutes = 0;
    let logUntil: string | undefined;
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      let cursor = chunk.endMs;
      let daysBack = 0;
      while (chunk.minutes > 0) {
        const minutes = Math.min(1440, chunk.minutes);
        // Minutes are rounded, so keep each interval inside the span it covers;
        // when the quantized interval can't fit, log the entry duration-only.
        const candidate = cursor - minutes * 60_000;
        cursor = Math.max(chunk.startMs, Math.min(chunk.endMs - minutes * 60_000, candidate));
        const entry = get_().addTimeEntry(entryFromTimer(timer, minutes, daysBack ? addDays(chunk.endDay, -daysBack) : chunk.endDay, job, undefined, cursor === candidate ? new Date(cursor).toISOString() : undefined));
        if (!entry) break;
        last = entry;
        chunk.minutes -= minutes;
        daysBack++;
      }
      if (chunk.minutes > 0) {
        pendingMinutes = chunks.slice(i).reduce((sum, c) => sum + c.minutes, 0);
        logUntil = addDays(chunk.endDay, -daysBack);
        break;
      }
    }
    // Keep the timer running when every entry is rejected, so the tracked time is not lost.
    if (!last) return;
    // When the log is full mid-split, keep the timer running for the unsaved remainder:
    // frozen in pendingMinutes and anchored on the next unsaved day, so a later retry
    // neither shifts the old dates nor bills the wait under them.
    set_((s) => ({ settings: { ...s.settings, runningTimer: pendingMinutes > 0 ? { ...timer, startedAt: new Date(Date.now() - pendingMinutes * 60_000).toISOString(), pendingMinutes, logUntil } : undefined } }));
    return last;
  },
  discardTimer: () => set_((s) => ({ settings: { ...s.settings, runningTimer: undefined } })),
  saveTimesheet: (input) => {
    const stamp = now();
    const period: TimesheetPeriod = { ...input, id: uid(), status: "draft", createdAt: stamp, updatedAt: stamp };
    const state = get_();
    if (!validTimesheet(period) || state.timesheets.length >= MAX_TIMESHEETS) return;
    const requested = new Set(input.entryIds);
    const eligible = new Set(state.timeEntries.filter((e) => requested.has(e.id) && e.billable && !e.lockedBy).map((e) => e.id));
    if (eligible.size !== input.entryIds.length) return;
    set_((s) => ({ timesheets: [...s.timesheets, period], timeEntries: s.timeEntries.map((e) => eligible.has(e.id) ? { ...e, lockedBy: period.id, updatedAt: stamp } : e) }));
    return period;
  },
  setTimesheetStatus: (id, status) => set_((s) => ({ timesheets: s.timesheets.map((t) => t.id === id && t.status === "draft" ? { ...t, status, updatedAt: now() } : t) })),
  markTimesheetInvoiced: (id, invoiceId) => set_((s) => ({ timesheets: s.timesheets.map((t) => t.id === id && t.status !== "invoiced" ? { ...t, status: "invoiced", invoiceId, updatedAt: now() } : t) })),
  deleteTimesheet: (id) => set_((s) => {
    const period = s.timesheets.find((t) => t.id === id);
    if (!period || period.status !== "draft") return {};
    return { timesheets: s.timesheets.filter((t) => t.id !== id), timeEntries: s.timeEntries.map((e) => e.lockedBy === id ? { ...e, lockedBy: undefined, updatedAt: now() } : e) };
  }),

  saveExpense: (input) => {
    const { id: wanted, ...body } = input;
    const stamp = now();
    const existing = wanted ? get_().expenses.find((e) => e.id === wanted) : undefined;
    const expense: Expense = { ...existing, ...body, id: wanted ?? uid(), createdAt: existing?.createdAt ?? stamp, updatedAt: stamp };
    if (!validExpense(expense) || locked(expense.date) || locked(existing?.date)) return;
    if (!existing && get_().expenses.length >= MAX_EXPENSES) return;
    set_((s) => {
      const linked = expense.transactionId ? s.budget.transactions.find((t) => t.id === expense.transactionId) : undefined;
      // A booked expense in a non-budget currency (after a Budget currency
      // switch or an expense currency edit) unlinks but never deletes the
      // existing budget transaction — it can be rebooked or removed by hand.
      const keep = linked && expense.currency === s.budget.currency;
      const next = { ...expense, transactionId: keep ? expense.transactionId : undefined };
      return {
        expenses: [...s.expenses.filter((e) => e.id !== next.id), next].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
        ...(keep ? { budget: { ...s.budget, transactions: s.budget.transactions.map((t) => t.id === linked.id ? { ...t, date: next.date, amount: -next.totalMinor / 100, description: next.vendor?.trim() || next.note?.trim() || "" } : t) } } : {}),
      };
    });
    return expense;
  },
  deleteExpense: (id) => set_((s) => lockOn(s.paperwork, s.expenses.find((e) => e.id === id)?.date) ? {} : ({ expenses: s.expenses.filter((e) => e.id !== id) })),
  restoreExpense: (expense) => { if (validExpense(expense) && !locked(expense.date)) set_((s) => ({ expenses: s.expenses.some((e) => e.id === expense.id) || s.expenses.length >= MAX_EXPENSES ? s.expenses : [...s.expenses, expense] })); },

  saveContract: (input) => {
    const { id: wanted, ...body } = input;
    const stamp = now();
    const existing = wanted ? get_().contracts.find((c) => c.id === wanted) : undefined;
    const contract: Contract = { ...existing, ...body, id: wanted ?? uid(), createdAt: existing?.createdAt ?? stamp, updatedAt: stamp };
    if (!validContract(contract)) return;
    if (!existing && get_().contracts.length >= MAX_CONTRACTS) return;
    set_((s) => ({ contracts: [...s.contracts.filter((c) => c.id !== contract.id), contract].sort((a, b) => b.createdAt.localeCompare(a.createdAt)) }));
    return contract;
  },
  deleteContract: (id) => set_((s) => ({ contracts: s.contracts.filter((c) => c.id !== id) })),
  restoreContract: (contract) => { if (validContract(contract)) set_((s) => ({ contracts: s.contracts.some((c) => c.id === contract.id) || s.contracts.length >= MAX_CONTRACTS ? s.contracts : [...s.contracts, contract] })); },

  saveVehicle: (input) => {
    const { id: wanted, ...body } = input;
    const vehicle: Vehicle = { ...body, id: wanted ?? uid() };
    if (!validVehicle(vehicle)) return;
    if (!wanted && get_().vehicles.length >= MAX_VEHICLES) return;
    set_((s) => ({ vehicles: [...s.vehicles.filter((v) => v.id !== vehicle.id), vehicle].sort((a, b) => a.name.localeCompare(b.name)) }));
    return vehicle;
  },
  deleteVehicle: (id) => set_((s) => ({ vehicles: s.vehicles.filter((v) => v.id !== id) })),
  saveTrip: (input) => {
    const { id: wanted, ...body } = input;
    const stamp = now();
    const existing = wanted ? get_().trips.find((t) => t.id === wanted) : undefined;
    const trip: Trip = { ...existing, ...body, id: wanted ?? uid(), createdAt: existing?.createdAt ?? stamp, updatedAt: stamp };
    if (!validTrip(trip)) return;
    if (!existing && get_().trips.length >= MAX_TRIPS) return;
    set_((s) => ({ trips: [...s.trips.filter((t) => t.id !== trip.id), trip].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)) }));
    return trip;
  },
  deleteTrip: (id) => set_((s) => ({ trips: s.trips.filter((t) => t.id !== id) })),
  restoreTrip: (trip) => { if (validTrip(trip) && get_().vehicles.some((v) => v.id === trip.vehicleId)) set_((s) => ({ trips: s.trips.some((t) => t.id === trip.id) || s.trips.length >= MAX_TRIPS ? s.trips : [...s.trips, trip] })); },

  saveMeeting: (input) => {
    const { id: wanted, ...body } = input;
    const stamp = now();
    const existing = wanted ? get_().meetings.find((m) => m.id === wanted) : undefined;
    const meeting: Meeting = { ...existing, ...body, id: wanted ?? uid(), createdAt: existing?.createdAt ?? stamp, updatedAt: stamp };
    if (!validMeeting(meeting)) return;
    if (!existing && get_().meetings.length >= MAX_MEETINGS) return;
    set_((s) => ({ meetings: [...s.meetings.filter((m) => m.id !== meeting.id), meeting].sort((a, b) => a.startsAt.localeCompare(b.startsAt)) }));
    return meeting;
  },
  deleteMeeting: (id) => set_((s) => ({ meetings: s.meetings.filter((m) => m.id !== id) })),
  restoreMeeting: (meeting) => { if (validMeeting(meeting)) set_((s) => ({ meetings: s.meetings.some((m) => m.id === meeting.id) || s.meetings.length >= MAX_MEETINGS ? s.meetings : [...s.meetings, meeting] })); },

  saveBookingRule: (input) => {
    const { id: wanted, ...body } = input;
    const rule: BookingRule = { ...body, id: wanted ?? uid() };
    if (!validBookingRule(rule)) return;
    if (!wanted && get_().bookingRules.length >= MAX_BOOKING_RULES) return;
    // Record the zone these slot windows are interpreted in.
    if (!get_().settings.timeZone) get_().setSettings({ timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
    set_((s) => ({ bookingRules: [...s.bookingRules.filter((r) => r.id !== rule.id), rule].sort((a, b) => a.slug.localeCompare(b.slug)) }));
    return rule;
  },
  deleteBookingRule: (id) => set_((s) => ({ bookingRules: s.bookingRules.filter((r) => r.id !== id) })),
  restoreBookingRule: (rule) => { if (validBookingRule(rule)) set_((s) => ({ bookingRules: s.bookingRules.some((r) => r.id === rule.id) || s.bookingRules.length >= MAX_BOOKING_RULES ? s.bookingRules : [...s.bookingRules, rule] })); },
  draftContractFromOffer: (offerId) => {
    const offer = get_().offers.find((o) => o.id === offerId);
    if (!offer) return;
    return get_().saveContract({
      clientId: get_().people.find((p) => p.name === offer.client)?.id,
      client: offer.client,
      title: offer.title,
      kind: "work", status: "draft",
      valueMinor: offerTotals(offer).priceMinor, currency: offer.currency, valueKind: "total",
      obligations: offer.work.slice(0, MAX_CONTRACT_OBLIGATIONS).map((w) => ({ id: uid(), title: w.title, every: "once" })),
      jobIds: offer.jobId ? [offer.jobId] : [], offerIds: [offer.id], docIds: [],
    });
  },
  bookExpense: (id) => {
    const expense = get_().expenses.find((e) => e.id === id);
    // Budget transactions are in budget.currency; a foreign amount has no rate to convert with.
    if (!expense || expense.currency !== get_().budget.currency) return;
    if (expense.transactionId) {
      if (get_().budget.transactions.some((t) => t.id === expense.transactionId)) return;
      set_((s) => ({ expenses: s.expenses.map((e) => e.id === id ? { ...e, transactionId: undefined, updatedAt: now() } : e) }));
    }
    // An unlinked-but-existing charge of this expense is reused, not duplicated.
    const orphan = get_().budget.transactions.find((t) => t.expenseId === expense.id);
    if (orphan) {
      const description = expense.vendor?.trim() || expense.note?.trim() || "";
      const tx = { ...orphan, date: expense.date, amount: -expense.totalMinor / 100, description };
      set_((s) => ({
        budget: { ...s.budget, transactions: s.budget.transactions.map((t) => t.id === orphan.id ? tx : t) },
        expenses: s.expenses.map((e) => e.id === id ? { ...e, transactionId: orphan.id, updatedAt: now() } : e),
      }));
      return tx;
    }
    const [tx] = get_().addTransactions([{ date: expense.date, amount: -expense.totalMinor / 100, description: expense.vendor?.trim() || expense.note?.trim() || "", expenseId: expense.id, createdAt: now() }]);
    if (!tx) return;
    set_((s) => ({ expenses: s.expenses.map((e) => e.id === id ? { ...e, transactionId: tx.id, updatedAt: now() } : e) }));
    return tx;
  },
  unbookExpense: (id) => {
    const expense = get_().expenses.find((e) => e.id === id);
    if (!expense?.transactionId || locked(expense.date)) return;
    get_().deleteTransaction(expense.transactionId);
    set_((s) => ({ expenses: s.expenses.map((e) => e.id === id ? { ...e, transactionId: undefined, updatedAt: now() } : e) }));
  },

  startDecision: (plan) => {
    const { decisions, tasks } = get_();
    if (decisions.length >= MAX_DECISIONS || plan.reviewOn < dayKey() || (plan.taskId && !tasks.some((task) => task.id === plan.taskId))) return;
    const decision = startDecision(plan, uid(), now());
    if (!decision) return;
    set_({ decisions: [...decisions, decision] });
    return decision;
  },
  reviewDecision: (id, input) => {
    const decisions = get_().decisions;
    const current = decisions.find((decision) => decision.id === id);
    const reviewed = current && finishDecision(current, input, now());
    if (!reviewed) return false;
    set_({ decisions: decisions.map((decision) => decision === current ? reviewed : decision) });
    return true;
  },
  deleteDecision: (id) => set_((s) => ({ decisions: s.decisions.filter((decision) => decision.id !== id) })),

  saveSnippet: (input) => {
    const { id: wanted, ...body } = input;
    const prev = wanted ? get_().snippets.find((s) => s.id === wanted) : undefined;
    if (!prev && get_().snippets.length >= MAX_SNIPPETS) return;
    const now = new Date().toISOString();
    const snippet: Snippet = { ...body, title: body.title.trim(), id: prev?.id ?? uid(), uses: prev?.uses ?? 0, ...(prev?.lastUsedAt ? { lastUsedAt: prev.lastUsedAt } : {}), createdAt: prev?.createdAt ?? now, updatedAt: now };
    if (!snippet.language) delete snippet.language;
    if (!validSnippet(snippet)) return;
    set_((s) => ({ snippets: [...s.snippets.filter((x) => x.id !== snippet.id), snippet] }));
    return snippet;
  },
  deleteSnippet: (id) => set_((s) => ({ snippets: s.snippets.filter((x) => x.id !== id) })),
  restoreSnippet: (snippet) => { if (validSnippet(snippet)) set_((s) => ({ snippets: s.snippets.some((x) => x.id === snippet.id) || s.snippets.length >= MAX_SNIPPETS ? s.snippets : [...s.snippets, snippet] })); },
  useSnippet: (id) => set_((s) => ({ snippets: s.snippets.map((x) => (x.id === id ? { ...x, uses: x.uses + 1, lastUsedAt: new Date().toISOString() } : x)) })),
  saveSite: (input) => {
    const { id: wanted, ...body } = input;
    const prev = wanted ? get_().sites.find((s) => s.id === wanted) : undefined;
    if (!prev && get_().sites.length >= MAX_SITES) return;
    const now = new Date().toISOString();
    const site: Site = { ...body, name: body.name.trim(), id: prev?.id ?? uid(), checks: prev && sameSite(prev.url, body.url) ? prev.checks : [], createdAt: prev?.createdAt ?? now, updatedAt: now };
    if (!site.repo) delete site.repo;
    if (!validSite(site)) return;
    set_((s) => ({ sites: [...s.sites.filter((x) => x.id !== site.id), site] }));
    return site;
  },
  deleteSite: (id) => set_((s) => ({ sites: s.sites.filter((x) => x.id !== id) })),
  restoreSite: (site) => { if (validSite(site)) set_((s) => ({ sites: s.sites.some((x) => x.id === site.id) || s.sites.length >= MAX_SITES ? s.sites : [...s.sites, site] })); },
  recordCheck: (id, check) => set_((s) => ({ sites: s.sites.map((x) => (x.id === id ? addCheck(x, check) : x)) })),
  saveAsset: (asset) => { if (validAsset(asset)) set_((s) => (s.assets.some((a) => a.id === asset.id) || s.assets.length < 500 ? { assets: [...s.assets.filter((a) => a.id !== asset.id), asset] } : {})); },
  deleteAsset: (id) => set_((s) => ({ assets: s.assets.filter((a) => a.id !== id) })),
  restoreAsset: (asset) => { if (validAsset(asset)) set_((s) => ({ assets: s.assets.some((a) => a.id === asset.id) || s.assets.length >= 500 ? s.assets : [...s.assets, asset] })); },
  bookAssetCharge: (id, chargeId) => {
    const state = get_();
    const asset = state.assets.find((a) => a.id === id);
    const charge = asset && assetCharges(asset).find((c) => c.id === chargeId);
    if (!asset || !charge || asset.currency !== state.budget.currency || isAssetChargeBooked(asset, charge, state.budget.transactions)) return;
    const transaction = { id: uid(), ...assetTransaction(asset, charge, new Date().toISOString()) };
    if (locked(transaction.date)) return;
    set_((s) => ({ budget: { ...s.budget, transactions: [...s.budget.transactions, transaction] } }));
    return transaction;
  },
  addLaunch: (input) => {
    const state = get_();
    if (state.launches.length >= MAX_LAUNCHES || (input.jobId && !state.jobs.some((j) => j.id === input.jobId))) return;
    const now = new Date().toISOString();
    const cs = state.settings.locale === "cs";
    const run: LaunchRun = { id: uid(), title: input.title.trim(), client: input.client.trim(),
      ...(input.jobId ? { jobId: input.jobId } : {}),
      template: { id: "website-launch", version: LAUNCH_TEMPLATE_VERSION, title: cs ? "Spuštění webu" : "Website launch" },
      checks: websiteLaunchChecks(state.settings.locale), createdAt: now, updatedAt: now };
    if (!validLaunch(run)) return;
    set_((s) => ({ launches: [...s.launches, run] }));
    return run;
  },
  assessLaunch: (id, checkId, input) => set_((s) => ({ launches: s.launches.map((run) => run.id === id ? assessLaunch(run, checkId, input, new Date().toISOString()) : run) })),
  launchExceptionTask: (id, checkId) => {
    const state = get_();
    const run = state.launches.find((r) => r.id === id);
    const check = run?.checks.find((c) => c.id === checkId);
    if (!run || run.handedOverAt || !check || (check.result !== "failed" && check.result !== "waived")) return;
    const existing = state.tasks.find((t) => t.id === check.taskId);
    if (existing) return existing;
    // Tasks may sync. Only the procedure/check label and a local deep link may leave this domain.
    const task = createTask(state.tasks, { title: `${run.template.title}: ${check.title}`,
      note: `/launches?run=${encodeURIComponent(id)}`, priority: check.result === "failed" ? 3 : 2 });
    set_((s) => ({ tasks: [...s.tasks, task], launches: s.launches.map((r) => r.id === id ? { ...r, updatedAt: new Date().toISOString(), checks: r.checks.map((c) => c.id === checkId ? { ...c, taskId: task.id } : c) } : r) }));
    return task;
  },
  handOverLaunch: (id) => set_((s) => ({ launches: s.launches.map((r) => {
    if (r.id !== id || r.handedOverAt || !validLaunch(r) || launchBlockers(r).length) return r;
    const now = new Date().toISOString();
    return { ...r, handedOverAt: now, updatedAt: now };
  }) })),
  deleteLaunch: (id) => set_((s) => ({ launches: s.launches.filter((r) => r.id !== id) })),
  restoreLaunch: (run) => { if (validLaunch(run)) set_((s) => ({ launches: s.launches.some((r) => r.id === run.id) || s.launches.length >= MAX_LAUNCHES ? s.launches : [...s.launches, run] })); },
  // The scans stay in the blob store: undo (`restoreDoc`) brings the document back, and deleting one file in the detail view is what removes its blob.
  deleteDoc: (id) => set_((s) => ({ documents: s.documents.filter((d) => d.id !== id) })),
  restoreDoc: (doc) => set_((s) => ({ documents: [...s.documents.filter((d) => d.id !== doc.id), doc] })),
  deleteTouch: (id, touchId) => set_((s) => ({ people: s.people.map((c) => (c.id === id ? { ...c, touches: c.touches.filter((t) => t.id !== touchId), updatedAt: new Date().toISOString() } : c)) })),
  restoreTransaction: (transaction) => set_((s) => lockedTx(s, transaction.id, transaction.date) || matchedTx(s, transaction.id) ? {} : ({ budget: { ...s.budget, transactions: [...s.budget.transactions.filter((t) => t.id !== transaction.id), transaction] } })),

  setSettings: (patch) => set_((s) => ({ settings: { ...s.settings, ...patch } })),
  replaceData: (data) => set_({ ...emptyData(), ...data, settings: { ...DEFAULT_SETTINGS, ...data.settings } }),
  resetToSample: () => set_((s) => ({ ...seedData(s.settings.locale), settings: s.settings })),
  clearAll: () => set_((s) => ({ ...emptyData(s.settings) })),
}));

export function snapshot(state: AppData): AppData {
  return Object.fromEntries(DATA_KEYS.map((k) => [k, state[k]])) as unknown as AppData;
}

export function resolveTheme(mode: Settings["theme"]): "light" | "dark" {
  if (mode !== "system") return mode;
  return typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyAppearance(settings: Pick<Settings, "theme" | "look" | "accent" | "locale">) {
  const root = document.documentElement;
  const theme = resolveTheme(settings.theme);
  root.dataset.theme = theme;
  root.dataset.look = settings.look ?? "ink";
  root.lang = settings.locale;
  const accent = ACCENTS[settings.accent] ?? ACCENTS.blue;
  root.style.setProperty("--accent-h", String(accent.h));
  root.style.setProperty("--accent-c", String(accent.c));
  const themeColor = theme === "dark"
    ? (settings.look === "glass" ? "#0b0c10" : settings.look === "skeuo" ? "#1c1e20" : "#0c0d10")
    : settings.look === "glass" ? "#e9ebef" : settings.look === "skeuo" ? "#eae8e2" : "#f5f5f7";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", themeColor);
  try {
    localStorage.setItem(THEME_KEY, JSON.stringify({ theme: settings.theme, look: settings.look ?? "ink", accent: settings.accent, locale: settings.locale }));
  } catch {}
}

interface Journal {
  base?: string;
  inFlight?: string;
  data: AppData;
}

function readJournal(): { journal: Journal; raw: string } | undefined {
  try {
    const raw = localStorage.getItem(JOURNAL_KEY);
    if (!raw) return undefined;
    const journal = JSON.parse(raw) as Journal;
    return isAppData(journal?.data) ? { journal, raw } : undefined;
  } catch {
    return undefined;
  }
}

let persistTimer: ReturnType<typeof setTimeout> | undefined;
let knownStamp: string | undefined;
/** The domain values last read from or written to storage; a save writes only the domains that differ. */
let persisted: Partial<AppData> = {};
let writingStamp: string | undefined;
let ownedJournal: string | undefined;
let pending = false;
let applyingSaved = false;
let replacing = false;
let inFlight: Promise<boolean> | undefined;
let announce: ((stamp: string) => void) | undefined;

class WorkspaceConflict extends Error {}

function stampOf(value: unknown) {
  return (value as { stamp?: string } | undefined)?.stamp;
}

function applySavedWorkspace(data: AppData, extra: Partial<Store> = {}) {
  applyingSaved = true;
  try {
    useStore.setState({ ...snapshotData(data), ...extra });
  } finally {
    applyingSaved = false;
  }
}

/** Trims the optional text fields and drops the empty ones, as backups restore them. */
function cleanContact<T extends Partial<Contact>>(c: T): T {
  const out: Partial<Contact> = { ...c };
  for (const key of ["birthday", "phone", "email", "notes"] as const) {
    const v = c[key]?.trim().slice(0, MAX_CONTACT_TEXT);
    if (v) out[key] = v;
    else delete out[key];
  }
  if (c.every && Number.isInteger(c.every) && c.every > 0) out.every = Math.min(3650, c.every);
  else delete out.every;
  return out as T;
}

/** Trims text, keeps the due date on or after the issue date and the amount in range. */
function cleanInvoice<T extends Partial<Invoice>>(i: T): T {
  const out: Partial<Invoice> = { ...i, number: i.number?.trim().slice(0, 50), client: i.client?.trim().slice(0, 200) || "?" };
  const description = i.description?.trim().slice(0, MAX_INVOICE_TEXT);
  if (description) out.description = description;
  else delete out.description;
  if (!i.paidOn) {
    delete out.paidOn;
    delete out.paymentTransactionId;
  }
  if (i.issued && i.due && i.due < i.issued) out.due = i.issued;
  const items = (i.items ?? []).map((item) => ({ ...item, title: item.title?.trim().slice(0, 300), unit: item.unit?.trim().slice(0, 20) || undefined })).filter(validInvoiceItem).slice(0, MAX_INVOICE_ITEMS);
  if (items.length) out.items = items.map(({ unit, ...item }) => (unit ? { ...item, unit } : item));
  else delete out.items;
  if (!i.recurring?.contractId || !i.recurring.period) delete out.recurring;
  out.amount = Math.min(1e9, Math.max(0.01, Math.round((items.length ? itemsTotal(items) : Number.isFinite(i.amount) ? i.amount! : 0) * 100) / 100));
  return out as T;
}

/** Trims text, drops empty optional fields and keeps numbers in range, as backups restore them. */
function cleanDoc<T extends Partial<Doc>>(d: T): T {
  const out: Partial<Doc> = { ...d };
  for (const key of ["provider", "number", "notes"] as const) {
    const v = d[key]?.trim().slice(0, MAX_DOC_TEXT);
    if (v) out[key] = v;
    else delete out[key];
  }
  if (!d.expires) delete out.expires;
  if (d.every && Number.isInteger(d.every) && d.every > 0) out.every = Math.min(1200, d.every);
  else delete out.every;
  out.notice = Number.isInteger(d.notice) && d.notice! >= 0 ? Math.min(365, d.notice!) : DEFAULT_NOTICE;
  const amount = Number.isFinite(d.amount) ? Math.min(1e9, Math.round(d.amount! * 100) / 100) : 0;
  if (amount > 0 && d.currency) out.amount = amount;
  else { delete out.amount; delete out.currency; }
  const files = cleanDocFiles(d.files);
  if (files.length) out.files = files;
  else delete out.files;
  return out as T;
}

/** Applies `change` to the log for `date`, creating it if needed and dropping it once it holds nothing. */
function editHealthDay(days: HealthDay[], date: DayKey, change: (day: HealthDay) => HealthDay): HealthDay[] {
  const current = days.find((d) => d.date === date) ?? { date, workouts: [], updatedAt: "" };
  const next = { ...change(current), updatedAt: new Date().toISOString() };
  const rest = days.filter((d) => d.date !== date);
  const empty = next.sleep === undefined && next.weight === undefined && next.workouts.length === 0;
  return (empty ? rest : [...rest, next]).sort((a, b) => a.date.localeCompare(b.date));
}

function editJob(jobs: Job[], id: ID, change: (job: Job) => Job): Job[] {
  return jobs.map((job) => {
    if (job.id !== id) return job;
    const next = { ...change(job), updatedAt: new Date().toISOString() };
    return validJob(next) ? next : job;
  });
}

function editOffer(offers: Offer[], id: ID, change: (offer: Offer) => Offer): Offer[] {
  return offers.map((offer) => {
    if (offer.id !== id) return offer;
    const changed = change(offer);
    if (changed === offer) return offer;
    const next = Object.fromEntries(Object.entries({ ...changed, updatedAt: new Date().toISOString() }).filter(([, v]) => v !== undefined)) as unknown as Offer;
    return validOffer(next) ? next : offer;
  });
}

function snapshotData(data: AppData): AppData {
  return { ...snapshot(data), inbox: data.inbox ?? [], budget: { ...emptyBudget(), ...data.budget }, diary: data.diary ?? [], health: { ...emptyHealth(), ...data.health }, learning: { ...emptyLearning(), ...data.learning }, people: data.people ?? [], documents: data.documents ?? [], invoices: data.invoices ?? [], jobs: data.jobs ?? [], offers: data.offers ?? [], cashflow: data.cashflow ?? [], taxYears: data.taxYears ?? [], paperwork: data.paperwork ?? [], launches: data.launches ?? [], voice: data.voice ?? [], aiExamples: data.aiExamples ?? [], assets: data.assets ?? [], timeEntries: data.timeEntries ?? [], timesheets: data.timesheets ?? [], expenses: data.expenses ?? [], contracts: data.contracts ?? [], vehicles: data.vehicles ?? [], trips: data.trips ?? [], meetings: data.meetings ?? [], bookingRules: data.bookingRules ?? [], snippets: data.snippets ?? [], decisions: data.decisions ?? [], sites: data.sites ?? [], settings: { ...DEFAULT_SETTINGS, ...data.settings, runningTimer: sanitizeRunningTimer(data.settings?.runningTimer) } };
}

function queueSave() {
  pending = true;
  if (useStore.getState().saveStatus === "conflict" || replacing) return;
  useStore.setState({ saveStatus: "saving" });
  clearTimeout(persistTimer);
  persistTimer = setTimeout(() => void saveWorkspace(), 250);
}

async function writeWorkspace(data: AppData) {
  const stamp = uid();
  const base = knownStamp;
  writingStamp = stamp;
  try {
    // Read and compare inside the same IndexedDB transaction as the write.
    await workspaceDB("readwrite", (objectStore) => new Promise<void>((resolve, reject) => {
      const read = objectStore.get(DB_KEY);
      read.onerror = () => reject(read.error);
      read.onsuccess = () => {
        const stored: unknown = read.result;
        const current = isDomainWorkspace(stored);
        if (stampOf(stored) !== base || (stored !== undefined && !current && !isAppData(stored))) return reject(new WorkspaceConflict());
        // A whole-workspace record (or none) is migrated by writing every domain in this transaction.
        for (const field of DATA_KEYS) if (!current || data[field] !== persisted[field]) objectStore.put(data[field], domainKey(field));
        objectStore.put({ format: WORKSPACE_FORMAT, stamp }, DB_KEY);
        resolve(promisifyRequest(objectStore.transaction));
      };
    }));
    persisted = data;
    knownStamp = stamp;
    try {
      localStorage.removeItem(LEGACY_TASKS_VIEW_KEY);
      if (!pending && ownedJournal && localStorage.getItem(JOURNAL_KEY) === ownedJournal) {
        localStorage.removeItem(JOURNAL_KEY);
        ownedJournal = undefined;
      }
    } catch {}
    try { announce?.(stamp); } catch {}
    return true;
  } catch (error) {
    useStore.setState({ saveStatus: error instanceof WorkspaceConflict ? "conflict" : "error" });
    return false;
  } finally {
    writingStamp = undefined;
  }
}

export async function saveWorkspace(): Promise<boolean> {
  clearTimeout(persistTimer);
  persistTimer = undefined;
  const state = useStore.getState();
  if (!state.hydrated || state.saveStatus === "conflict" || replacing) return false;
  if (inFlight) return (await inFlight) && (!pending || await saveWorkspace());
  if (!pending) {
    if (state.saveStatus === "error") useStore.setState({ saveStatus: "saved" });
    return true;
  }
  pending = false;
  useStore.setState({ saveStatus: "saving" });
  inFlight = writeWorkspace(snapshot(state));
  const saved = await inFlight;
  inFlight = undefined;
  if (!saved) pending = true;
  else if (!pending) useStore.setState({ saveStatus: "saved" });
  return saved && (!pending || await saveWorkspace());
}

export async function replaceSavedWorkspace(data: AppData, stageLocal?: () => () => void): Promise<boolean> {
  if (!await saveWorkspace() || replacing) return false;
  replacing = true;
  useStore.setState({ saveStatus: "saving" });
  try {
    const rollback = stageLocal?.();
    if (!await writeWorkspace(snapshotData(data))) {
      rollback?.();
      return false;
    }
    if (pending) {
      // The replacement is durable, but do not implicitly overwrite it with a pre-restore edit.
      useStore.setState({ saveStatus: "conflict" });
      return true;
    }
    applySavedWorkspace(data, { saveStatus: "saved" });
    persisted = snapshot(useStore.getState());
    return true;
  } catch {
    if (useStore.getState().saveStatus !== "conflict") useStore.setState({ saveStatus: "saved" });
    return false;
  } finally {
    replacing = false;
    if (pending) queueSave();
  }
}

async function pullFromStorage() {
  if (useStore.getState().needsWorkspaceChoice) {
    await useStore.getState().hydrate();
    return;
  }
  if (pending || inFlight || replacing || !useStore.getState().hydrated) return;
  const base = knownStamp;
  try {
    const stored = await readWorkspace();
    const stamp = stampOf(stored);
    if (!isAppData(stored) || stamp === knownStamp || knownStamp !== base || pending || inFlight || replacing) return;
    knownStamp = stamp;
    applySavedWorkspace(stored, { saveStatus: "saved" });
    persisted = snapshot(useStore.getState());
  } catch {
    // Keep the workspace in memory if reading fails.
  }
}

/** Saves this tab's edits and loads what another tab saved, so the workspace in memory is the one in storage. */
export async function catchUpWithStorage(): Promise<boolean> {
  if (!await saveWorkspace()) return false;
  await pullFromStorage();
  return !pending && !inFlight && !replacing && useStore.getState().saveStatus !== "conflict";
}

export function startPersistence(): () => void {
  const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(DB_KEY);
  announce = (stamp) => channel?.postMessage(stamp);
  const onPageHide = () => {
    if (!pending && !inFlight) return;
    void saveWorkspace();
    try {
      const raw = JSON.stringify({ base: knownStamp, inFlight: replacing ? undefined : writingStamp, data: snapshot(useStore.getState()) } satisfies Journal);
      localStorage.setItem(JOURNAL_KEY, raw);
      ownedJournal = raw;
    } catch {}
  };
  const unsubscribe = useStore.subscribe((state, prev) => {
    if (!state.hydrated) return;
    if (state.settings !== prev.settings || !prev.hydrated) applyAppearance(state.settings);
    if (!applyingSaved && DATA_KEYS.some((k) => state[k] !== prev[k])) queueSave();
  });
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const onScheme = () => {
    const s = useStore.getState();
    if (s.hydrated) applyAppearance(s.settings);
  };
  const onVisibility = () => {
    if (document.visibilityState === "hidden") onPageHide();
    else void pullFromStorage();
  };
  const onMessage = (event: MessageEvent) => {
    if (event.data !== knownStamp) void pullFromStorage();
  };
  media.addEventListener("change", onScheme);
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("focus", pullFromStorage);
  window.addEventListener("blur", onPageHide);
  window.addEventListener("pagehide", onPageHide);
  channel?.addEventListener("message", onMessage);
  return () => {
    onPageHide();
    unsubscribe();
    media.removeEventListener("change", onScheme);
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("focus", pullFromStorage);
    window.removeEventListener("blur", onPageHide);
    window.removeEventListener("pagehide", onPageHide);
    announce = undefined;
    channel?.close();
  };
}
