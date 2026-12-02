import { RENEWAL_NOTICE_DAYS, upcomingCharges } from "@/features/subscriptions/subscriptions";
import { needsFollowUp } from "@/features/offers/followUp";
import { assetExpiries } from "./assets";
import { cashflowSignals } from "./cashflow";
import { contractDeadlines } from "./contracts";
import { addDays, diffDays } from "./dates";
import { needsAttention } from "./documents";
import { invoiceStatus } from "./invoices";
import type { MessageKey } from "./locales/en";
import { dueSubmissions, submissionsOf } from "./paperwork";
import { dueToReachOut, upcomingBirthdays } from "./people";
import { MAX_CHECKS, SLOW_MS, siteState, type SiteCheck } from "./sites";
import { insightUrgency, moneyInsights } from "./money-insights";
import { obligations } from "./taxes/calc";
import { vehicleReminders } from "./trips";
import { ruleFor } from "./taxes/rules";
import type { AppData, DayKey } from "./types";

/** Smart Today: one cross-module list of what is due, expiring or broken, most urgent first. */

export type RadarModule = "invoices" | "subscriptions" | "documents" | "taxes" | "records" | "assets" | "people" | "contracts" | "offers" | "sites" | "budget" | "cashflow";
export type RadarKind = "invoice" | "charge" | "document" | "tax" | "submission" | "warranty" | "insurance" | "birthday" | "followUp" | "notice" | "contractEnd" | "obligation" | "quote" | "siteDown" | "siteSlow" | "insight" | "reserve";
/** `now`: overdue, due today or broken; `soon`: within a week; `later`: within the horizon. */
export type RadarUrgency = "now" | "soon" | "later";
/** What "done" does besides hiding the item: mark the invoice paid or log a touch with the person. */
export type RadarAction = "paid" | "touch";

export interface RadarItem {
  /** Stable per occurrence: the next birthday or the next due date is a new item. */
  id: string;
  module: RadarModule;
  kind: RadarKind;
  title: string;
  /** Localized title instead of `title` (tax obligations). */
  titleKey?: MessageKey;
  date?: DayKey;
  urgency: RadarUrgency;
  href: string;
  /** Record the action applies to. */
  ref?: string;
  action?: RadarAction;
}

export const RADAR_HORIZON = 30;
export const RADAR_SOON = 7;
const URGENCY_ORDER: Record<RadarUrgency, number> = { now: 0, soon: 1, later: 2 };

export function radarUrgency(date: DayKey, today: DayKey): RadarUrgency {
  const days = diffDays(date, today);
  return days <= 0 ? "now" : days <= RADAR_SOON ? "soon" : "later";
}

type RadarData = Pick<AppData, "invoices" | "jobs" | "budget" | "expenses" | "documents" | "taxYears" | "paperwork" | "assets" | "people" | "contracts" | "offers" | "sites" | "cashflow">;

const q = (key: string, value: string) => `?${key}=${encodeURIComponent(value)}`;

export function radarItems(data: RadarData, today: DayKey, horizon = RADAR_HORIZON): RadarItem[] {
  const end = addDays(today, horizon);
  const items: RadarItem[] = [];
  const dated = (item: Omit<RadarItem, "urgency"> & { date: DayKey }) => { if (item.date <= end) items.push({ ...item, urgency: radarUrgency(item.date, today) }); };

  for (const inv of data.invoices) {
    if (invoiceStatus(inv, today) === "paid") continue;
    dated({ id: `invoice:${inv.id}@${inv.due}`, module: "invoices", kind: "invoice", title: `${inv.number} · ${inv.client}`, date: inv.due, href: `/invoices${q("invoice", inv.id)}`, ref: inv.id, action: "paid" });
  }
  for (const { sub, date } of upcomingCharges(data.budget.subscriptions, today, Math.max(RENEWAL_NOTICE_DAYS, RADAR_SOON))) {
    dated({ id: `charge:${sub.id}@${date}`, module: "subscriptions", kind: "charge", title: sub.name, date, href: "/subscriptions", ref: sub.id });
  }
  // Vehicle papers (STK, insurance) show for the whole horizon, as the old Today reminder did, whatever their notice.
  const docs = new Map(needsAttention(data.documents, today).map((doc) => [doc.id, doc]));
  for (const { doc } of vehicleReminders(data.documents, [], today, horizon)) docs.set(doc.id, doc);
  for (const doc of docs.values()) {
    dated({ id: `document:${doc.id}@${doc.expires}`, module: "documents", kind: "document", title: doc.title, date: doc.expires!, href: `/documents${q("id", doc.id)}`, ref: doc.id });
  }
  for (const year of data.taxYears) {
    const rules = ruleFor(year.year);
    if (!rules) continue;
    for (const o of obligations(rules, year, today)) {
      if (o.filed || o.monthly) continue;
      dated({ id: `tax:${year.year}:${o.filingId}@${o.date}`, module: "taxes", kind: "tax", title: o.labelKey, titleKey: o.labelKey, date: o.date, href: "/taxes" });
    }
  }
  // January of a year with verified rules: advance amounts changed, so standing
  // orders need updating — shown when the user tracks taxes at all.
  const currentYear = Number(today.slice(0, 4));
  if (today.slice(5, 7) === "01" && ruleFor(currentYear) && data.taxYears.some((y) => y.year === currentYear || y.year === currentYear - 1)) {
    items.push({ id: `tax:standing-orders:${currentYear}`, module: "taxes", kind: "notice", title: "tax.radar.standingOrders", titleKey: "tax.radar.standingOrders", date: today, urgency: "now", href: "/taxes" });
  }
  for (const s of dueSubmissions(submissionsOf(data.paperwork), today)) {
    dated({ id: `submission:${s.id}@${s.responseDue}`, module: "records", kind: "submission", title: s.title, date: s.responseDue!, href: "/records", ref: s.id });
  }
  for (const e of assetExpiries(data.assets, today, horizon)) {
    dated({ id: `${e.kind}:${e.asset.id}@${e.until}`, module: "assets", kind: e.kind, title: e.asset.name, date: e.until, href: "/assets", ref: e.asset.id });
  }
  for (const b of upcomingBirthdays(data.people, today, horizon)) {
    dated({ id: `birthday:${b.contact.id}@${b.on}`, module: "people", kind: "birthday", title: b.contact.name, date: b.on, href: `/people${q("id", b.contact.id)}`, ref: b.contact.id });
  }
  for (const r of dueToReachOut(data.people, today)) {
    dated({ id: `followUp:${r.contact.id}@${r.due}`, module: "people", kind: "followUp", title: r.contact.name, date: r.due, href: `/people${q("id", r.contact.id)}`, ref: r.contact.id, action: "touch" });
  }
  // Currencies never mix, so each plan's breach is its own item, keyed by the day it happens.
  for (const s of cashflowSignals(data, today)) {
    dated({ id: `reserve:${s.currency}@${s.date}`, module: "cashflow", kind: "reserve", title: `Cashflow · ${s.currency}`, date: s.date, href: `/cashflow${q("currency", s.currency)}`, ref: s.currency });
  }
  for (const c of data.contracts) {
    for (const d of contractDeadlines(c, today, horizon)) {
      const kind = d.kind === "notice" ? "notice" : d.kind === "end" ? "contractEnd" : "obligation";
      dated({ id: `${kind}:${c.id}:${d.title}@${d.date}`, module: "contracts", kind, title: kind === "obligation" ? `${d.title} · ${c.title}` : c.title, date: d.date, href: "/contracts", ref: c.id });
    }
  }
  for (const o of data.offers) {
    if (!needsFollowUp(o, today)) continue;
    items.push({ id: `quote:${o.id}@${o.sentAt}`, module: "offers", kind: "quote", title: o.title, date: o.sentAt!.slice(0, 10), urgency: "now", href: `/offers${q("offer", o.id)}`, ref: o.id });
  }
  for (const insight of moneyInsights({ budget: data.budget, expenses: data.expenses }, today)) {
    items.push({ id: `insight:${insight.id}`, module: "budget", kind: "insight", title: insight.name, date: today, urgency: insightUrgency(insight.severity), href: insight.href });
  }
  for (const site of data.sites) {
    const state = siteState(site);
    if (state !== "down" && state !== "slow") continue;
    // Keyed by the check that started the problem, so a dismissed outage comes back when it happens again;
    // a streak that fills the capped history may have started before it and keeps an empty, stable key.
    const bad = (c: SiteCheck) => state === "down" ? !c.ok : c.ok && c.ms > SLOW_MS;
    const since = site.checks.findLast((c, i, all) => bad(c) && (i > 0 ? !bad(all[i - 1]) : all.length < MAX_CHECKS))?.at ?? "";
    items.push({ id: `site:${site.id}:${state}@${since}`, module: "sites", kind: state === "down" ? "siteDown" : "siteSlow", title: site.name, urgency: state === "down" ? "now" : "soon", href: "/status", ref: site.id });
  }
  return items.sort((a, b) => URGENCY_ORDER[a.urgency] - URGENCY_ORDER[b.urgency] || (a.date ?? "").localeCompare(b.date ?? "") || a.title.localeCompare(b.title));
}

/** Dismissed or snoozed items, by `RadarItem.id`, until (and including) the day before the stored day. */
export type RadarHidden = Record<string, DayKey>;
export const RADAR_DONE: DayKey = "9999-12-31";

export const isHidden = (hidden: RadarHidden, id: string, today: DayKey) => !!hidden[id] && hidden[id] > today;

/** Drops snoozes that ran out and done marks for items that no longer exist. */
export function pruneHidden(hidden: RadarHidden, today: DayKey, live?: Set<string>): RadarHidden {
  return Object.fromEntries(Object.entries(hidden).filter(([id, until]) => until > today && (!live || until !== RADAR_DONE || live.has(id))));
}

export function radarCounts(items: RadarItem[]): Record<RadarUrgency | "all", number> {
  const counts = { all: items.length, now: 0, soon: 0, later: 0 };
  for (const item of items) counts[item.urgency] += 1;
  return counts;
}
