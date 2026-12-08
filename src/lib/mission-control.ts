import { contractClient, obligationsDue, uncontractedJobs } from "./contracts";
import { addDays, diffDays } from "./dates";
import { extractLinks, fold, suggestNext } from "./domain";
import { invoiceStatus } from "./invoices";
import { jobBudget } from "./jobs";
import { offerStage, offerTotals } from "./offers";
import { entryAmount, unbilled, type TimeEntry } from "./time";
import type { AppData, DayKey, Invoice, Job, Note, Offer, Project, Task } from "./types";
import type { Contract } from "./contracts";
import type { Expense } from "./expenses";

/** Pure project/portfolio composition for Mission Control. It never mutates or writes back to the source modules. */

export type MissionKind = "project" | "client";
export type MissionSeverity = "high" | "medium" | "low";

export interface MissionAttention {
  id: string;
  kind:
    | "overdueTask"
    | "taskDue"
    | "jobDue"
    | "jobRisk"
    | "pendingChange"
    | "offerExpiry"
    | "invoiceOverdue"
    | "invoiceDue"
    | "staleUnbilled"
    | "contractObligation"
    | "uncontractedJob";
  severity: MissionSeverity;
  title: string;
  detail?: string;
  date?: DayKey;
  /** Structured value for aggregate items, so the UI can localize units. */
  value?: number;
  unit?: "minutes";
  href: string;
}

export interface MissionMoney {
  currency: string;
  pipelineMinor: number;
  outstandingMinor: number;
  unbilledMinor: number;
}

export interface MissionMetrics {
  taskTotal: number;
  taskOpen: number;
  taskDone: number;
  taskDoing: number;
  trackedMinutes: number;
  plannedJobMinutes: number;
  actualJobMinutes: number;
  billableMinutes: number;
  unbilledMinutes: number;
  unpricedUnbilledMinutes: number;
  /** 0–1 when a meaningful progress denominator exists. */
  progress?: number;
}

export interface MissionSnapshot {
  key: string;
  kind: MissionKind;
  title: string;
  subtitle?: string;
  color?: string;
  href: string;
  project?: Project;
  client?: string;
  tasks: Task[];
  notes: Note[];
  jobs: Job[];
  offers: Offer[];
  invoices: Invoice[];
  timeEntries: TimeEntry[];
  expenses: Expense[];
  contracts: Contract[];
  metrics: MissionMetrics;
  money: MissionMoney[];
  attention: MissionAttention[];
  nextTask?: Task;
  updatedAt: string;
}

export type MissionControlData = Pick<AppData, "projects" | "tasks" | "notes" | "jobs" | "offers" | "invoices" | "timeEntries" | "expenses" | "contracts" | "people">;

const invoiceMinor = (invoice: Invoice) => Math.round(invoice.amount * 100);
const activeOffer = (offer: Offer, today: DayKey) => ["inquiry", "draft", "sent", "expired"].includes(offerStage(offer, today));
const pipelineOffer = (offer: Offer, today: DayKey) => ["inquiry", "draft", "sent"].includes(offerStage(offer, today));
const maxInstant = (values: (string | undefined)[]) => values.filter((v): v is string => !!v).sort().at(-1) ?? "";

function pushMoney(rows: Map<string, MissionMoney>, currency: string | undefined, patch: Partial<Pick<MissionMoney, "pipelineMinor" | "outstandingMinor" | "unbilledMinor">>) {
  if (!currency) return;
  const row = rows.get(currency) ?? { currency, pipelineMinor: 0, outstandingMinor: 0, unbilledMinor: 0 };
  row.pipelineMinor += patch.pipelineMinor ?? 0;
  row.outstandingMinor += patch.outstandingMinor ?? 0;
  row.unbilledMinor += patch.unbilledMinor ?? 0;
  rows.set(currency, row);
}

function noteBelongsToProject(note: Note, project: Project): boolean {
  const key = fold(project.name.trim());
  if (!key) return false;
  const projectish = (title: string) => {
    const value = fold(title);
    return value === key || value.startsWith(`${key} -`) || value.startsWith(`${key} –`) || value.startsWith(`${key}:`);
  };
  return extractLinks(note.body).some(projectish)
    || note.tags.some((tag) => fold(tag) === key)
    || projectish(note.title);
}

function taskAttention(tasks: Task[], today: DayKey): MissionAttention[] {
  const soon = addDays(today, 2);
  return tasks.flatMap((task) => {
    if (task.status === "done" || !task.due || task.due > soon) return [];
    const overdue = task.due < today;
    return [{
      id: `${overdue ? "overdueTask" : "taskDue"}:${task.id}`,
      kind: overdue ? "overdueTask" as const : "taskDue" as const,
      severity: overdue ? "high" as const : task.due === today ? "medium" as const : "low" as const,
      title: task.title,
      date: task.due,
      href: `/tasks?task=${encodeURIComponent(task.id)}`,
    }];
  });
}

function appendClientAttention(attention: MissionAttention[], input: {
  jobs: Job[];
  offers: Offer[];
  invoices: Invoice[];
  entries: TimeEntry[];
  contracts: Contract[];
  data: MissionControlData;
  today: DayKey;
  fallbackTitle: string;
}) {
  const { jobs, offers, invoices, entries, contracts, data, today } = input;
  const soon = addDays(today, 7);
  const uncovered = new Set(uncontractedJobs(data));
  for (const job of jobs) {
    const budget = jobBudget(job);
    if (job.status === "active" && budget.due && budget.due <= soon) {
      attention.push({ id: `jobDue:${job.id}`, kind: "jobDue", severity: budget.due < today ? "high" : "medium", title: job.title, detail: job.client, date: budget.due, href: `/jobs?job=${encodeURIComponent(job.id)}` });
    }
    if (job.status === "active" && budget.atRisk) {
      attention.push({ id: `jobRisk:${job.id}`, kind: "jobRisk", severity: "high", title: job.title, detail: job.client, href: `/jobs?job=${encodeURIComponent(job.id)}` });
    }
    if (budget.pending) {
      attention.push({ id: `pendingChange:${job.id}`, kind: "pendingChange", severity: "medium", title: job.title, detail: job.client, href: `/jobs?job=${encodeURIComponent(job.id)}` });
    }
    if (uncovered.has(job.id)) {
      attention.push({ id: `uncontractedJob:${job.id}`, kind: "uncontractedJob", severity: "low", title: job.title, detail: job.client, href: "/contracts" });
    }
  }
  for (const offer of offers) {
    const stage = offerStage(offer, today);
    if ((stage === "sent" || stage === "expired" || stage === "draft") && offer.validUntil && offer.validUntil <= soon) {
      attention.push({ id: `offerExpiry:${offer.id}`, kind: "offerExpiry", severity: stage === "expired" || offer.validUntil < today ? "high" : "medium", title: offer.title, detail: offer.client, date: offer.validUntil, href: `/offers?offer=${encodeURIComponent(offer.id)}` });
    }
  }
  for (const invoice of invoices) {
    const status = invoiceStatus(invoice, today);
    if (status === "overdue" || (status === "open" && invoice.due <= soon)) {
      attention.push({
        id: `${status === "overdue" ? "invoiceOverdue" : "invoiceDue"}:${invoice.id}`,
        kind: status === "overdue" ? "invoiceOverdue" : "invoiceDue",
        severity: status === "overdue" ? "high" : "medium",
        title: `${invoice.number} · ${invoice.client}`,
        date: invoice.due,
        href: `/invoices?invoice=${encodeURIComponent(invoice.id)}#inv-detail`,
      });
    }
  }
  const stale = unbilled(entries).filter((entry) => diffDays(today, entry.date) >= 14);
  if (stale.length) {
    attention.push({ id: "staleUnbilled", kind: "staleUnbilled", severity: "medium", title: input.fallbackTitle, date: stale[0]?.date, value: stale.reduce((sum, entry) => sum + entry.minutes, 0), unit: "minutes", href: "/time" });
  }
  for (const row of obligationsDue({ contracts, people: data.people }, today, 14)) {
    attention.push({ id: `contractObligation:${row.contract.id}:${row.obligation.id}`, kind: "contractObligation", severity: row.dueOn < today ? "high" : "medium", title: row.obligation.title, detail: row.contract.title, date: row.dueOn, href: `/contracts?contract=${encodeURIComponent(row.contract.id)}` });
  }
}

function finishMission(base: Omit<MissionSnapshot, "metrics" | "money" | "attention" | "nextTask" | "updatedAt">, today: DayKey, data: MissionControlData): MissionSnapshot {
  const open = base.tasks.filter((task) => task.status !== "done");
  const done = base.tasks.length - open.length;
  const trackedMinutes = base.timeEntries.reduce((sum, entry) => sum + entry.minutes, 0);
  const billable = base.timeEntries.filter((entry) => entry.billable);
  const openUnbilled = unbilled(base.timeEntries);
  const jobMinutes = base.jobs.map((job) => jobBudget(job));
  const plannedMinutes = jobMinutes.reduce((sum, budget) => sum + budget.plannedMinutes, 0);
  const actualJobMinutes = jobMinutes.reduce((sum, budget) => sum + budget.actualMinutes, 0);
  const money = new Map<string, MissionMoney>();
  for (const offer of base.offers) {
    if (pipelineOffer(offer, today)) pushMoney(money, offer.currency, { pipelineMinor: offerTotals(offer).priceMinor });
  }
  for (const invoice of base.invoices) {
    if (!invoice.paidOn) pushMoney(money, invoice.currency, { outstandingMinor: invoiceMinor(invoice) });
  }
  let unpricedUnbilledMinutes = 0;
  for (const entry of openUnbilled) {
    const amount = entryAmount(entry);
    if (amount === undefined) unpricedUnbilledMinutes += entry.minutes;
    else pushMoney(money, entry.currency, { unbilledMinor: amount });
  }
  const attention: MissionAttention[] = taskAttention(base.tasks, today);
  appendClientAttention(attention, { jobs: base.jobs, offers: base.offers, invoices: base.invoices, entries: base.timeEntries, contracts: base.contracts, data, today, fallbackTitle: base.title });
  attention.sort((a, b) => ({ high: 0, medium: 1, low: 2 })[a.severity] - ({ high: 0, medium: 1, low: 2 })[b.severity] || (a.date ?? "~").localeCompare(b.date ?? "~") || a.title.localeCompare(b.title));
  const progress = base.tasks.length ? done / base.tasks.length : plannedMinutes ? Math.min(1, actualJobMinutes / plannedMinutes) : undefined;
  return {
    ...base,
    metrics: {
      taskTotal: base.tasks.length,
      taskOpen: open.length,
      taskDone: done,
      taskDoing: base.tasks.filter((task) => task.status === "doing").length,
      trackedMinutes,
      plannedJobMinutes: plannedMinutes,
      actualJobMinutes,
      billableMinutes: billable.reduce((sum, entry) => sum + entry.minutes, 0),
      unbilledMinutes: openUnbilled.reduce((sum, entry) => sum + entry.minutes, 0),
      unpricedUnbilledMinutes,
      ...(progress === undefined ? {} : { progress }),
    },
    money: [...money.values()].sort((a, b) => a.currency.localeCompare(b.currency)),
    attention,
    nextTask: suggestNext(base.tasks, today, 1)[0],
    updatedAt: maxInstant([
      base.project?.createdAt,
      ...base.tasks.map((x) => x.completedAt ?? x.createdAt),
      ...base.notes.map((x) => x.updatedAt),
      ...base.jobs.map((x) => x.updatedAt),
      ...base.offers.map((x) => x.updatedAt),
      ...base.invoices.map((x) => x.updatedAt),
      ...base.timeEntries.map((x) => x.updatedAt),
      ...base.contracts.map((x) => x.updatedAt),
    ]),
  };
}

function projectMission(project: Project, data: MissionControlData, today: DayKey): MissionSnapshot {
  const tasks = data.tasks.filter((task) => task.projectId === project.id);
  const taskIds = new Set(tasks.map((task) => task.id));
  const notes = data.notes.filter((note) => noteBelongsToProject(note, project));
  const timeEntries = data.timeEntries.filter((entry) => entry.taskId && taskIds.has(entry.taskId));
  return finishMission({
    key: `project:${project.id}`,
    kind: "project",
    title: project.name,
    ...(project.note ? { subtitle: project.note } : {}),
    color: project.color,
    href: `/tasks?project=${project.id}`,
    project,
    tasks,
    notes,
    jobs: [],
    offers: [],
    invoices: [],
    timeEntries,
    expenses: [],
    contracts: [],
  }, today, data);
}

function clientMission(client: string, data: MissionControlData, today: DayKey): MissionSnapshot {
  const jobs = data.jobs.filter((job) => job.client === client);
  const jobIds = new Set(jobs.map((job) => job.id));
  const offers = data.offers.filter((offer) => offer.client === client || (offer.jobId && jobIds.has(offer.jobId)));
  const offerIds = new Set(offers.map((offer) => offer.id));
  const invoices = data.invoices.filter((invoice) => invoice.client === client);
  const timeEntries = data.timeEntries.filter((entry) => entry.clientId === client || (entry.jobId && jobIds.has(entry.jobId)));
  const taskIds = new Set(timeEntries.map((entry) => entry.taskId).filter((id): id is string => !!id));
  const tasks = data.tasks.filter((task) => taskIds.has(task.id));
  const expenses = data.expenses.filter((expense) => expense.jobId && jobIds.has(expense.jobId));
  const contracts = data.contracts.filter((contract) => contractClient(data, contract) === client || contract.jobIds.some((id) => jobIds.has(id)) || contract.offerIds.some((id) => offerIds.has(id)));
  return finishMission({
    key: `client:${client}`,
    kind: "client",
    title: client,
    subtitle: jobs.find((job) => job.status === "active")?.title ?? offers.find((offer) => activeOffer(offer, today))?.title,
    href: "/jobs",
    client,
    tasks,
    notes: [],
    jobs,
    offers,
    invoices,
    timeEntries,
    expenses,
    contracts,
  }, today, data);
}

/** Portfolio rows for Mission Control: personal projects plus live client engagements, most urgent first. */
export function missionControl(data: MissionControlData, today: DayKey): MissionSnapshot[] {
  const clients = new Set<string>();
  for (const job of data.jobs) {
    const paid = data.invoices.some((invoice) => invoice.client === job.client && !invoice.paidOn);
    const timeOpen = data.timeEntries.some((entry) => entry.jobId === job.id && entry.billable && !entry.lockedBy);
    const pendingDecision = job.changes.some((change) => change.status === "proposed");
    if (job.status === "active" || paid || timeOpen || pendingDecision) clients.add(job.client);
  }
  for (const offer of data.offers) if (activeOffer(offer, today)) clients.add(offer.client);
  for (const entry of unbilled(data.timeEntries)) if (entry.clientId) clients.add(entry.clientId);
  for (const invoice of data.invoices) if (!invoice.paidOn) clients.add(invoice.client);
  for (const contract of data.contracts) {
    if (contract.status === "signed" || contract.status === "active") {
      const client = contractClient(data, contract);
      if (client) clients.add(client);
    }
  }
  const missions = [
    ...data.projects.filter((project) => !project.archived).map((project) => projectMission(project, data, today)),
    ...[...clients].map((client) => clientMission(client, data, today)),
  ];
  const rank = (mission: MissionSnapshot) => mission.attention.some((item) => item.severity === "high") ? 0 : mission.attention.length ? 1 : 2;
  return missions.sort((a, b) => rank(a) - rank(b) || b.attention.length - a.attention.length || b.updatedAt.localeCompare(a.updatedAt) || a.title.localeCompare(b.title));
}
