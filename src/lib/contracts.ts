import { addDays, addMonthsClamped, diffDays } from "./dates";
import type { AppData, DayKey, ID, Invoice } from "./types";

export const CONTRACT_KINDS = ["work", "nda", "framework", "maintenance", "other"] as const;
export const CONTRACT_STATUSES = ["draft", "sent", "signed", "active", "ended", "terminated"] as const;
export const OBLIGATION_EVERY = ["once", "monthly", "quarterly"] as const;

export type ContractKind = (typeof CONTRACT_KINDS)[number];
export type ContractStatus = (typeof CONTRACT_STATUSES)[number];
export type ObligationEvery = (typeof OBLIGATION_EVERY)[number];

export const RETAINER_EVERY = ["weekly", "biweekly", "monthly"] as const;
export type RetainerEvery = (typeof RETAINER_EVERY)[number];
export interface Retainer {
  every: RetainerEvery;
  amountMinor: number;
  startsOn?: DayKey;
  /** Payment terms in days; default 14. */
  terms?: number;
}

export interface ContractFile {
  blobKey: string;
  mime: string;
  name: string;
}

export interface ContractObligation {
  id: ID;
  title: string;
  every?: ObligationEvery;
  dueOn?: DayKey;
  doneOn?: DayKey[];
}

/** The signed-paper layer between offers and records — obligations, not legal text. */
export interface Contract {
  id: ID;
  clientId?: ID;
  /** Display name when the client is not a contact (e.g. drafted from an offer). */
  client?: string;
  title: string;
  kind: ContractKind;
  status: ContractStatus;
  signedOn?: DayKey;
  startsOn?: DayKey;
  endsOn?: DayKey;
  autoRenew?: boolean;
  /** Notice deadline = endsOn - noticeDays. */
  noticeDays?: number;
  valueMinor?: number;
  currency?: string;
  /** Whether `valueMinor` is the whole term or a monthly rate. */
  valueKind?: "total" | "monthly";
  /** Recurring invoice: `amountMinor` billed every period from `startsOn` (or the contract start). */
  retainer?: Retainer;
  file?: ContractFile;
  obligations: ContractObligation[];
  jobIds: ID[];
  offerIds: ID[];
  docIds: ID[];
  createdAt: string;
  updatedAt: string;
}

export const MAX_CONTRACTS = 10_000;
export const MAX_CONTRACT_OBLIGATIONS = 200;
const MAX_MONEY = 100_000_000_000;
/** How far ahead deadlines and obligations surface in reminders and the calendar. */
export const CONTRACT_NOTICE_HORIZON = 30;
/** Studio hint: an active job priced above this with no contract covering it. */
export const UNCONTRACTED_JOB_MINOR = 2_000_000;

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, max = 2000): v is string => typeof v === "string" && v.length <= max && !v.includes("\0");
const id = (v: unknown): v is string => text(v, 100) && !!v.trim();
const optional = (v: unknown, check: (v: unknown) => boolean) => v === undefined || check(v);
const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !v.startsWith("0000") && Number.isFinite(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
const isInstant = (v: unknown): v is string => typeof v === "string" && Number.isFinite(Date.parse(v));
const isMinor = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= MAX_MONEY;
const isCurrency = (v: unknown): v is string => typeof v === "string" && /^[A-Z]{3}$/.test(v);
const isIdList = (v: unknown, max = 100): v is ID[] => Array.isArray(v) && v.length <= max && v.every((s) => id(s)) && new Set(v).size === v.length;
const isDayList = (v: unknown, max = 500): v is DayKey[] => Array.isArray(v) && v.length <= max && v.every(isDay) && new Set(v).size === v.length;

const validFile = (v: unknown): v is ContractFile => obj(v) && text(v.blobKey, 100) && !!v.blobKey.trim() && text(v.mime, 100) && text(v.name, 300);

const validObligation = (v: unknown): v is ContractObligation =>
  obj(v) && id(v.id) && text(v.title, 500) && !!v.title.trim()
    && optional(v.every, (e: unknown) => (OBLIGATION_EVERY as readonly string[]).includes(e as string))
    && optional(v.dueOn, isDay) && optional(v.doneOn, (d: unknown) => isDayList(d));

const validRetainer = (v: unknown): v is Retainer => obj(v) && (RETAINER_EVERY as readonly string[]).includes(v.every as string)
  && isMinor(v.amountMinor) && (v.amountMinor as number) > 0 && optional(v.startsOn, isDay)
  && optional(v.terms, (n: unknown) => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 365);

/** Shared boundary for backups and store actions. */
export function validContract(v: unknown): v is Contract {
  return obj(v) && id(v.id) && text(v.title, 200) && !!v.title.trim()
    && (CONTRACT_KINDS as readonly string[]).includes(v.kind as string)
    && (CONTRACT_STATUSES as readonly string[]).includes(v.status as string)
    && optional(v.clientId, id) && optional(v.client, (s: unknown) => text(s, 200))
    && optional(v.signedOn, isDay) && optional(v.startsOn, isDay) && optional(v.endsOn, isDay)
    && optional(v.autoRenew, (b: unknown) => typeof b === "boolean")
    && optional(v.noticeDays, (n: unknown) => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 3650)
    && optional(v.valueMinor, isMinor) && optional(v.currency, isCurrency)
    && optional(v.valueKind, (k: unknown) => k === "total" || k === "monthly")
    && optional(v.retainer, validRetainer)
    && optional(v.file, validFile)
    && isIdList(v.jobIds) && isIdList(v.offerIds) && isIdList(v.docIds, 500)
    && Array.isArray(v.obligations) && v.obligations.length <= MAX_CONTRACT_OBLIGATIONS && v.obligations.every(validObligation)
    && isInstant(v.createdAt) && isInstant(v.updatedAt);
}

/** Contracts in force — signed or running, never drafts or closed paper. */
export function activeContracts(data: Pick<AppData, "contracts">, clientId?: ID): Contract[] {
  return data.contracts.filter((c) => (c.status === "signed" || c.status === "active") && (!clientId || c.clientId === clientId));
}

export const contractClient = (data: Pick<AppData, "people">, contract: Contract): string =>
  (contract.clientId && data.people.find((p) => p.id === contract.clientId)?.name) || contract.client || "";

/** Monthly-equivalent minor units for sorting the list; `undefined` when it cannot be told. */
export function contractValue(contract: Contract): number | undefined {
  if (contract.valueMinor === undefined) return undefined;
  if (contract.valueKind !== "total") return contract.valueMinor;
  if (!contract.startsOn || !contract.endsOn) return undefined;
  const months = Math.max(1, Math.round(diffDays(contract.endsOn, contract.startsOn) / 30.4));
  return Math.round(contract.valueMinor / months);
}

/** This period's due date: a dated recurring obligation repeats every month or quarter, so its first occurrence on or before today wins — otherwise the next one. Undated means the period start. */
function nextRecurringDate(obligation: ContractObligation, today: DayKey): DayKey | undefined {
  if (obligation.every === "monthly" || obligation.every === "quarterly") {
    const step = obligation.every === "monthly" ? 1 : 3;
    if (obligation.dueOn) {
      let date = obligation.dueOn;
      while (addMonthsClamped(date, step) <= today) date = addMonthsClamped(date, step);
      return date;
    }
    if (obligation.every === "monthly") return `${today.slice(0, 7)}-01`;
    const month = Number(today.slice(5, 7));
    const quarterMonth = String(Math.floor((month - 1) / 3) * 3 + 1).padStart(2, "0");
    return `${today.slice(0, 4)}-${quarterMonth}-01`;
  }
  return obligation.dueOn;
}

const obligationDoneAt = (obligation: ContractObligation, dueOn: DayKey): boolean =>
  !!obligation.doneOn?.length && obligation.doneOn.some((d) => (obligation.every && obligation.every !== "once") ? d >= dueOn : true);

/** Whether the current period of an obligation is marked done — card checkbox state. */
export function obligationDone(obligation: ContractObligation, today: DayKey): boolean {
  return obligationDoneAt(obligation, nextRecurringDate(obligation, today) ?? today);
}

/** Obligations whose due date passed or approaches, still open — the "what do I owe" answer. */
export function obligationsDue(data: Pick<AppData, "contracts" | "people">, today: DayKey, horizon = CONTRACT_NOTICE_HORIZON): { contract: Contract; obligation: ContractObligation; dueOn: DayKey }[] {
  const end = addDays(today, horizon);
  const rows: { contract: Contract; obligation: ContractObligation; dueOn: DayKey }[] = [];
  for (const contract of data.contracts) {
    if (contract.status === "ended" || contract.status === "terminated") continue;
    for (const obligation of contract.obligations) {
      const dueOn = nextRecurringDate(obligation, today);
      if (!dueOn || dueOn > end || obligationDoneAt(obligation, dueOn)) continue;
      rows.push({ contract, obligation, dueOn });
    }
  }
  return rows.sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.contract.title.localeCompare(b.contract.title));
}

export interface ContractDeadline {
  date: DayKey;
  kind: "notice" | "end" | "obligation";
  title: string;
}

/** Renewal, notice and deliverable dates of one contract — what reminders announce. */
export function contractDeadlines(contract: Contract, today: DayKey, horizon = CONTRACT_NOTICE_HORIZON): ContractDeadline[] {
  const end = addDays(today, horizon);
  const rows: ContractDeadline[] = [];
  const client = contract.client ?? contract.title;
  if (contract.status !== "ended" && contract.status !== "terminated" && contract.endsOn) {
    const notice = contract.autoRenew && contract.noticeDays ? addDays(contract.endsOn, -contract.noticeDays) : undefined;
    if (notice && notice <= end) rows.push({ date: notice, kind: "notice", title: client });
    if (contract.endsOn <= end) rows.push({ date: contract.endsOn, kind: "end", title: client });
  }
  for (const { obligation, dueOn } of obligationsDue({ contracts: [contract], people: [] }, today, horizon)) {
    rows.push({ date: dueOn, kind: "obligation", title: obligation.title });
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date));
}

/** Jobs priced over the threshold with no live contract covering them — a Studio hint, not a block. */
export function uncontractedJobs(data: Pick<AppData, "contracts" | "jobs">, thresholdMinor = UNCONTRACTED_JOB_MINOR): ID[] {
  const covered = new Set(activeContracts(data).flatMap((c) => c.jobIds));
  return data.jobs.filter((j) => j.status === "active" && !covered.has(j.id) && j.baselinePriceMinor >= thresholdMinor).map((j) => j.id);
}

/** Recurring income events a monthly contract adds to the cashflow outlook, minus retainer invoices already issued for that month (those are receivables). */
export function contractCashEvents(contracts: Contract[], currency: string, today: DayKey, end: DayKey, invoices: Pick<Invoice, "recurring" | "amount" | "currency">[] = []): { date: DayKey; amountMinor: number; id: ID }[] {
  const events: { date: DayKey; amountMinor: number; id: ID }[] = [];
  for (const contract of contracts) {
    if ((contract.status !== "active" && contract.status !== "signed") || contract.valueKind !== "monthly" || !contract.valueMinor || contract.currency !== currency) continue;
    if (contract.endsOn && contract.endsOn < today && !contract.autoRenew) continue;
    for (let date = contract.startsOn && contract.startsOn > today ? contract.startsOn : monthStart(today); date <= end; date = addMonthsClamped(date, 1)) {
      if (contract.endsOn && !contract.autoRenew && date > contract.endsOn) break;
      const next = addMonthsClamped(date, 1);
      const billed = invoices.reduce((n, i) => i.recurring?.contractId === contract.id && i.currency === currency && i.recurring.period >= date && i.recurring.period < next ? n + Math.round(i.amount * 100) : n, 0);
      if (contract.valueMinor > billed) events.push({ date, amountMinor: contract.valueMinor - billed, id: contract.id });
    }
  }
  return events;
}

const monthStart = (day: DayKey) => `${day.slice(0, 7)}-01`;
