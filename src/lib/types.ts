import type { LaunchRun } from "./launches";

export type ID = string;
/** Local calendar day, `YYYY-MM-DD`. Day-based data is stored this way so it never shifts with time zones. */
export type DayKey = string;

export type Locale = "cs" | "en";
export type ThemeMode = "system" | "light" | "dark";
export type LookMode = "ink" | "glass" | "skeuo";
export type AccentId = "blue" | "sage" | "lavender" | "amber" | "rose" | "graphite";

export type TaskStatus = "todo" | "doing" | "done";
export type Priority = 0 | 1 | 2 | 3; // none, low, medium, high

export type Recurrence = "none" | "daily" | "weekdays" | "weekly" | "monthly";

export interface Subtask {
  id: ID;
  title: string;
  done: boolean;
}

export interface Project {
  id: ID;
  name: string;
  color: string;
  note?: string;
  archived?: boolean;
  createdAt: string;
}

export interface Task {
  id: ID;
  title: string;
  note?: string;
  status: TaskStatus;
  priority: Priority;
  projectId?: ID;
  /** Goal this task materially advances. */
  goalId?: ID;
  due?: DayKey;
  /** Local time on the due day, `HH:MM`; only kept together with `due`. */
  time?: string;
  createdAt: string;
  completedAt?: string;
  /** Day this task was picked as one of the top three priorities. */
  focus?: DayKey;
  /** Manual order inside a board column; lower sorts first. */
  order: number;
  subtasks?: Subtask[];
  /** Completing a repeating task files its next occurrence. Missing means `"none"`. */
  recurrence?: Recurrence;
  /** Original day of month for a monthly series (1–31), retained when a month is shorter. */
  recurrenceDay?: number;
  /** Planned effort in minutes; sizes the task's block on the Day timeline. */
  estimateMin?: number;
  radarSource?: import("./radar-task").RadarTaskSource;
}

export interface Note {
  id: ID;
  title: string;
  body: string;
  tags: string[];
  /** Set for web bookmarks. */
  url?: string;
  pinned?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Habit {
  id: ID;
  name: string;
  emoji: string;
  color: string;
  /** Weekdays the habit is scheduled on, 0 = Sunday. */
  days: number[];
  /** Goal this habit materially advances. */
  goalId?: ID;
  /** Completed days. */
  log: DayKey[];
  archived?: boolean;
  createdAt: string;
}

export interface Milestone {
  id: ID;
  title: string;
  done: boolean;
}

export type GoalSourceKind = "netWorth" | "budgetCategory" | "account";

/** Where a money goal reads its live progress from instead of manual logging. */
export interface GoalSource {
  kind: GoalSourceKind;
  /** The category or account id; `netWorth` needs none. */
  refId?: ID;
}

export interface Goal {
  id: ID;
  title: string;
  why?: string;
  target: number;
  current: number;
  unit: string;
  due?: DayKey;
  color: string;
  milestones: Milestone[];
  /** Live progress source; `current` is ignored while it resolves. */
  source?: GoalSource;
  /** A yearly cost (insurance, car, taxes) saved toward monthly. */
  sinking?: boolean;
  createdAt: string;
}

export interface ChatAction {
  type: "add_task" | "add_note" | "add_expense" | "complete_task" | "check_habit";
  projectId?: ID;
  /** `add_expense` only; `title` is the vendor and `due` the expense date. */
  amountMinor?: number;
  currency?: string;
  category?: string;
  title?: string;
  body?: string;
  due?: DayKey;
  priority?: Priority;
  id?: ID;
  status?: "proposed" | "applied" | "dismissed";
}

export interface ChatMessage {
  id: ID;
  role: "user" | "assistant";
  content: string;
  actions?: ChatAction[];
  source?: "local" | "model";
  createdAt: string;
}

export interface BudgetCategory {
  id: ID;
  name: string;
  color: string;
  /** Monthly limit in the budget currency. */
  limit?: number;
  /** Counts money in, like salary, instead of spending. */
  income?: boolean;
}

export interface Transaction {
  id: ID;
  date: DayKey;
  /** Negative for money out. */
  amount: number;
  description: string;
  categoryId?: ID;
  createdAt: string;
  /** When the category was last set by hand; payee suggestions follow the latest. */
  categorizedAt?: string;
  /** The subscription this charge was booked from. */
  subscriptionId?: ID;
  /** The asset this purchase or instalment was booked from. */
  assetId?: ID;
  /** The expense this transaction was booked from; one expense books once. */
  expenseId?: ID;
  /** Which charge of the asset the transaction settles; one charge books once. */
  chargeId?: string;
  /** The bank account it was imported from or paid with. */
  accountId?: ID;
  /** The bank's own id for the movement (Fio `ID pohybu`), so a download is imported once. */
  bankRef?: string;
  /** This receipt came from a statement CSV, not manual entry. */
  fromBankCsv?: true;
  /** Currency and structured payment reference captured at import, not inferred from the memo. */
  bankCurrency?: string;
  bankVariableSymbol?: string;
}

/** A bank or cash account with its last known real balance. */
export interface BankAccount {
  id: ID;
  name: string;
  /** `fio` downloads through the Fio API with a token kept on this device only. */
  provider: "fio" | "manual";
  /** ISO 4217 code. */
  currency: string;
  /** Balance at the end of `balanceOn`, in major units. */
  balance: number;
  balanceOn: DayKey;
  /** Account number as the bank shows it, e.g. `2000000000/2010`. */
  number?: string;
  iban?: string;
  /** Last successful download, ISO time. */
  syncedAt?: string;
  createdAt: string;
}

/** Files every transaction whose description contains `match` under a category. */
export interface CategoryRule {
  id: ID;
  match: string;
  categoryId: ID;
  /** Only money in or only money out; both when unset. */
  direction?: "in" | "out";
  createdAt: string;
}

/** Money assigned to an expense category in one month (YNAB-style envelope). */
export interface Allocation {
  /** `YYYY-MM` */
  month: string;
  categoryId: ID;
  amount: number;
}

export type BillingCycle = "weekly" | "monthly" | "quarterly" | "yearly";

export interface Subscription {
  id: ID;
  name: string;
  /** Charged every cycle, always positive. */
  amount: number;
  /** ISO 4217 code; may differ from the budget currency. */
  currency: string;
  cycle: BillingCycle;
  /** A charge date; later charges follow it every cycle. */
  next: DayKey;
  categoryId?: ID;
  url?: string;
  cancelled?: boolean;
  createdAt: string;
}

export interface Budget {
  /** ISO 4217 code, like `CZK`. */
  currency: string;
  categories: BudgetCategory[];
  transactions: Transaction[];
  subscriptions: Subscription[];
  accounts?: BankAccount[];
  /** Checked in order; the first match wins. */
  rules?: CategoryRule[];
  allocations?: Allocation[];
  /** Payee keys whose recurring-payment suggestion was dismissed. */
  dismissedRecurring?: string[];
}

/** Column indices a watch/band CSV import is read with, remembered per header signature. */
export interface ColumnMap {
  /** Record date (`YYYY-MM-DD`, optionally with a time). Required. */
  date?: number;
  /** Sleep session start datetime. */
  sleepStart?: number;
  /** Sleep session end datetime. */
  sleepEnd?: number;
  /** Workout type text. */
  workout?: number;
  /** Workout duration in minutes. */
  minutes?: number;
  /** Body weight in kilograms. */
  weight?: number;
}

export interface Settings {
  theme: ThemeMode;
  /** Surface style: solid Ink & Paper, translucent Sklo (frosted glass) or tactile Skeuo (physical materials). */
  look: LookMode;
  accent: AccentId;
  locale: Locale;
  name: string;
  weekStartsOn: 0 | 1;
  openTerminalUrl: string;
  sidebarCollapsed: boolean;
  /** Layout last used in Tasks, so it survives a reload. */
  tasksView: "list" | "board" | "calendar";
  /** The one running work timer, per device; never a backup domain. */
  runningTimer?: import("./time").RunningTimer;
  /** IANA zone booking slots are interpreted in (recorded when a rule is saved). */
  timeZone?: string;
  /** Saved watch/band CSV column mappings, keyed by header signature. */
  healthImportMaps?: Record<string, ColumnMap>;
  /** GitHub login shown in the GitHub overview. */
  githubLogin?: string;
  /** Sidebar, More menu and phone dock layout; absent means the default. */
  nav?: import("./nav-prefs").NavPrefs;
  /** End of the workday, `HH:MM`, the Day timeline counts overload against. Absent means 17:00. */
  workdayEnd?: string;
  /** Last days the Morning plan and Evening shutdown rituals were finished. */
  plannedOn?: DayKey;
  shutdownOn?: DayKey;
}

export type Mood = 1 | 2 | 3 | 4 | 5;

/** One journal page per day. */
export interface DiaryEntry {
  id: ID;
  date: DayKey;
  mood: Mood;
  text: string;
  createdAt: string;
  updatedAt: string;
}

export const WORKOUT_KINDS = ["run", "walk", "ride", "swim", "strength", "yoga", "other"] as const;
export type WorkoutKind = (typeof WORKOUT_KINDS)[number];

export interface Workout {
  id: ID;
  kind: WorkoutKind;
  minutes: number;
}

/** One health log per day; each measure is optional. `sleep` is hours slept the night before, `weight` kilograms. */
export interface HealthDay {
  date: DayKey;
  sleep?: number;
  weight?: number;
  workouts: Workout[];
  updatedAt: string;
}

/** Most workouts one day can hold; backups with more are rejected. */
export const MAX_WORKOUTS_PER_DAY = 50;
/** Highest weekly active-minutes goal: every minute of the week. */
export const MAX_ACTIVE_MINUTES = 10_080;

export interface HealthGoals {
  /** Hours a night. */
  sleep: number;
  /** Active minutes over the last seven days. */
  activeMinutes: number;
  /** Target weight in kilograms. */
  weight?: number;
}

export interface Health {
  goals: HealthGoals;
  days: HealthDay[];
}

export const BOOK_STATUSES = ["want", "reading", "done"] as const;
export type BookStatus = (typeof BOOK_STATUSES)[number];

export interface Book {
  id: ID;
  title: string;
  author?: string;
  status: BookStatus;
  /** Page count, when known; progress is then shown as a share of it. */
  pages?: number;
  page: number;
  /** 1 to 5 stars. */
  rating?: number;
  startedOn?: DayKey;
  finishedOn?: DayKey;
  createdAt: string;
  updatedAt: string;
}

export interface Article {
  id: ID;
  url: string;
  title: string;
  readOn?: DayKey;
  createdAt: string;
}

export const GRADES = ["again", "hard", "good", "easy"] as const;
export type Grade = (typeof GRADES)[number];

export interface Flashcard {
  id: ID;
  deck: string;
  front: string;
  back: string;
  due: DayKey;
  /** Days between the last two reviews; 0 for a new or forgotten card. */
  interval: number;
  ease: number;
  reps: number;
  lapses: number;
  createdAt: string;
}

export interface Learning {
  books: Book[];
  articles: Article[];
  cards: Flashcard[];
  /** Books to finish per calendar year. */
  yearlyBooks: number;
  /** Cards reviewed per day, for the review activity chart. */
  reviews: Record<DayKey, number>;
}

export const CIRCLES = ["family", "friends", "work", "other"] as const;
export type Circle = (typeof CIRCLES)[number];
export const TOUCH_KINDS = ["call", "message", "meet", "other"] as const;
export type TouchKind = (typeof TOUCH_KINDS)[number];

/** One time you were in touch with someone. */
export interface Touch {
  id: ID;
  on: DayKey;
  kind: TouchKind;
  note?: string;
}

export interface Contact {
  id: ID;
  name: string;
  circle: Circle;
  /** Days between reach-outs; without it the contact is never due. */
  every?: number;
  /** `YYYY-MM-DD`, or `MM-DD` when the year is unknown. */
  birthday?: string;
  phone?: string;
  email?: string;
  notes?: string;
  /** Newest first. */
  touches: Touch[];
  createdAt: string;
  updatedAt: string;
}

export const DOC_KINDS = ["contract", "insurance", "vehicle", "tax", "id", "other"] as const;
export type DocKind = (typeof DOC_KINDS)[number];

/** A scan attached to a document; the bytes live in the attachments blob store under `blobKey`. */
export interface DocFile {
  blobKey: string;
  mime: string;
  name: string;
}

/** Something with a deadline: a contract, a policy, the car inspection, a tax return, an ID. */
export interface Doc {
  id: ID;
  title: string;
  kind: DocKind;
  /** Last valid day or the deadline. */
  expires?: DayKey;
  /** Renews every this many months. */
  every?: number;
  /** Days before `expires` it starts asking for attention. */
  notice: number;
  provider?: string;
  number?: string;
  /** Cost per renewal period. */
  amount?: number;
  currency?: string;
  notes?: string;
  /** Scans kept on this device only; backups carry the keys, never the bytes. */
  files?: DocFile[];
  createdAt: string;
  updatedAt: string;
}

/** An issued invoice; income counts on the day it was paid. */
export interface Invoice {
  id: ID;
  number: string;
  client: string;
  issued: DayKey;
  due: DayKey;
  amount: number;
  currency: string;
  paidOn?: DayKey;
  /** The bank movement used to confirm this full payment. */
  paymentTransactionId?: ID;
  description?: string;
  /** Structured lines; when present `amount` is their sum. */
  items?: InvoiceItem[];
  /** Set on invoices generated from a contract retainer, one per billing period. */
  recurring?: { contractId: ID; period: DayKey };
  createdAt: string;
  updatedAt: string;
}

/** One invoice line; money in major units like `Invoice.amount`, `unitPrice` may be negative for a discount. */
export interface InvoiceItem {
  id: ID;
  title: string;
  quantity: number;
  unit?: string;
  unitPrice: number;
}

/** A local fixed-price engagement. Money uses integer hundredths; time uses minutes. */
export interface JobWork {
  id: ID;
  date: DayKey;
  minutes: number;
  note: string;
  /** Snapshot at booking time. Missing is unknown, never free labour. */
  costRateMinor?: number;
}

export interface JobChange {
  id: ID;
  title: string;
  priceMinor: number;
  minutes: number;
  delayDays: number;
  status: "proposed" | "approved" | "rejected";
  decisionNote?: string;
  decidedAt?: string;
}

export interface Job {
  id: ID;
  title: string;
  client: string;
  currency: string;
  status: "active" | "completed";
  /** The agreed baseline is immutable; changes are separate, auditable records. */
  baselinePriceMinor: number;
  baselineMinutes: number;
  baselineScope: string;
  baselineDue?: DayKey;
  baselineCostRateMinor?: number;
  baselineDirectCostMinor: number;
  costRateMinor?: number;
  directCostMinor: number;
  remainingMinutes?: number;
  estimateUpdatedAt?: string;
  work: JobWork[];
  changes: JobChange[];
  createdAt: string;
  updatedAt: string;
}

/** A client inquiry and its calculation. Money uses integer hundredths; time uses minutes. */
export interface OfferWork {
  id: ID;
  title: string;
  minutes: number;
  /** Hourly price charged to the client. */
  rateMinor: number;
}

export interface OfferExpense {
  id: ID;
  title: string;
  /** Internal purchase cost; never part of client output. */
  costMinor: number;
  priceMinor: number;
}

export interface Offer {
  id: ID;
  title: string;
  client: string;
  currency: string;
  /** open covers both a fresh inquiry and a calculation in progress. */
  status: "open" | "sent" | "approved" | "declined";
  inquiry: string;
  source?: string;
  receivedOn: DayKey;
  scope: string;
  work: OfferWork[];
  expenses: OfferExpense[];
  contingencyPercent: number;
  discountPercent: number;
  costRateMinor?: number;
  validUntil?: DayKey;
  deliveryDays?: number;
  sentAt?: string;
  decidedAt?: string;
  decisionNote?: string;
  jobId?: ID;
  createdAt: string;
  updatedAt: string;
}

/** One local cashflow plan per currency; scenarios never alter source records. */
export interface CashflowPlan {
  id: string;
  currency: string;
  balanceMinor: number;
  reserveMinor: number;
  asOf: DayKey;
  months: 3 | 6 | 12;
  excludedJobIds: ID[];
  includedOfferIds: ID[];
  updatedAt: string;
}

export interface AppData {
  inbox: import("./inbox").InboxItem[];
  projects: Project[];
  tasks: Task[];
  notes: Note[];
  habits: Habit[];
  goals: Goal[];
  chat: ChatMessage[];
  budget: Budget;
  diary: DiaryEntry[];
  health: Health;
  learning: Learning;
  people: Contact[];
  documents: Doc[];
  invoices: Invoice[];
  jobs: Job[];
  offers: Offer[];
  packages: import("./service-packages").ServicePackage[];
  cashflow: CashflowPlan[];
  taxYears: import("./taxes/types").TaxYear[];
  paperwork: import("./paperwork").PaperworkItem[];
  launches: LaunchRun[];
  voice: import("./voice").VoiceProfile[];
  aiExamples: import("./ai/evals").AiExample[];
  assets: import("./assets").Asset[];
  timeEntries: import("./time").TimeEntry[];
  timesheets: import("./time").TimesheetPeriod[];
  expenses: import("./expenses").Expense[];
  contracts: import("./contracts").Contract[];
  vehicles: import("./trips").Vehicle[];
  trips: import("./trips").Trip[];
  meetings: import("./meetings").Meeting[];
  bookingRules: import("./meetings").BookingRule[];
  snippets: import("./snippets").Snippet[];
  decisions: import("./decisions").Decision[];
  sites: import("./sites").Site[];
  settings: Settings;
}
