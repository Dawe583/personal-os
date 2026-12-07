import { addDays, addMonthsClamped, dayKey, diffDays } from "./dates";
import { assetEvents } from "./assets";
import { jobBudget, realJobDay } from "./jobs";
import { offerStage, offerTotals } from "./offers";
import { contractCashEvents } from "./contracts";
import { chargeAt, nextCharge, monthlyCost, isBooked } from "@/features/subscriptions/subscriptions";
import type { AppData, CashflowPlan, Invoice, Offer, Subscription, Transaction } from "./types";

const clientKey = (s: string) => s.trim().toLocaleLowerCase();
const minor = (n: number) => Math.round(n * 100);
const monthStart = (day: string) => `${day.slice(0, 7)}-01`;
/** Identify imported renewals near their anchored schedule, including past cycles. */
function isSubscriptionDebit(sub: Subscription, transaction: Transaction) {
  const months = (Number(transaction.date.slice(0, 4)) - Number(sub.next.slice(0, 4))) * 12 + Number(transaction.date.slice(5, 7)) - Number(sub.next.slice(5, 7));
  const n = sub.cycle === "weekly" ? Math.floor(diffDays(transaction.date, sub.next) / 7) : Math.floor(months / ({ monthly: 1, quarterly: 3, yearly: 12 }[sub.cycle]));
  return [n - 1, n, n + 1].some((cycle) => isBooked(sub, chargeAt(sub.next, sub.cycle, cycle), [transaction]));
}
export const newCashflowPlan = (currency: string, today: string): CashflowPlan => ({ id: currency, currency, balanceMinor: 0, reserveMinor: 0, asOf: today, months: 6, excludedJobIds: [], includedOfferIds: [], updatedAt: new Date().toISOString() });

export function validCashflowPlan(v: unknown): v is CashflowPlan {
  if (!v || typeof v !== "object") return false;
  const p = v as CashflowPlan;
  const ids = (a: unknown) => Array.isArray(a) && a.length <= 10000 && a.every((s) => typeof s === "string" && s.length > 0 && s.length <= 100) && new Set(a).size === a.length;
  return /^[A-Z]{3}$/.test(p.currency) && p.id === p.currency && Number.isSafeInteger(p.balanceMinor) && Math.abs(p.balanceMinor) <= 1e13
    && Number.isSafeInteger(p.reserveMinor) && p.reserveMinor >= 0 && p.reserveMinor <= 1e13 && realJobDay(p.asOf)
    && [3, 6, 12].includes(p.months) && ids(p.excludedJobIds) && ids(p.includedOfferIds)
    && typeof p.updatedAt === "string" && Number.isFinite(Date.parse(p.updatedAt));
}

/** Smoothed local frequency, not an AI score. Expose sample size and fallback. */
export function latePaymentRisk(invoice: Invoice, invoices: Invoice[], today: string) {
  const all = invoices.filter((i) => i.paidOn && i.paidOn <= today);
  const own = all.filter((i) => clientKey(i.client) === clientKey(invoice.client));
  const sample = own.length ? own : all;
  const late = sample.filter((i) => i.paidOn! > i.due);
  const probability = invoice.due < today && !invoice.paidOn ? 1 : (late.length + 1) / (sample.length + 2);
  const delayDays = late.length ? Math.max(1, Math.round(late.reduce((n, i) => n + diffDays(i.paidOn!, i.due), 0) / late.length)) : 14;
  return { probability, delayDays: Math.min(365, delayDays), samples: sample.length, clientSamples: own.length };
}

export function offerAcceptance(offer: Offer, offers: Offer[], today: string) {
  const all = offers.filter((o) => (o.status === "approved" || o.status === "declined") && o.decidedAt!.slice(0, 10) <= today);
  const own = all.filter((o) => clientKey(o.client) === clientKey(offer.client));
  const sample = own.length ? own : all;
  const probability = offer.status === "approved" ? 1 : offer.status === "declined" || offerStage(offer, today) === "expired" ? 0
    : (sample.filter((o) => o.status === "approved").length + 1) / (sample.length + 2) * (offer.status === "open" ? 0.5 : 1);
  return { probability, samples: sample.length, clientSamples: own.length };
}

export interface CashEvent { date: string; amountMinor: number; source: "invoice" | "job" | "offer" | "budget" | "subscription" | "tax" | "asset" | "contract"; id: string }
export interface CashMonth { month: string; invoices: number; pipeline: number; expenses: number; net: number; balance: number }

export function cashflowByMonth(months: Pick<CashMonth, "month">[], events: CashEvent[], source?: CashEvent["source"]) {
  const rows = new Map(months.map(({ month }) => [month, { month, inflow: 0, outflow: 0, net: 0 }]));
  let matches = 0;
  for (const event of events) {
    if (source && event.source !== source) continue;
    const row = rows.get(event.date.slice(0, 7));
    if (!row) continue;
    if (event.amountMinor > 0) row.inflow += event.amountMinor;
    else row.outflow -= event.amountMinor;
    row.net += event.amountMinor;
    matches++;
  }
  return { rows: [...rows.values()], matches };
}

/** All amounts are integer hundredths. No FX, inferred income, or network requests. */
export function forecastCashflow(data: Pick<AppData, "invoices" | "jobs" | "offers" | "budget" | "contracts">, plan: CashflowPlan, scenario = false, extraEvents: CashEvent[] = []) {
  const { asOf: today, currency } = plan;
  const start = monthStart(today);
  const end = addDays(addMonthsClamped(start, plan.months), -1);
  const events: CashEvent[] = extraEvents.flatMap((event) => {
    const at = event.date < today ? today : event.date;
    return at <= end && event.amountMinor ? [{ ...event, date: at, amountMinor: Math.round(event.amountMinor) }] : [];
  });
  const push = (date: string, amountMinor: number, source: CashEvent["source"], id: string) => {
    const at = date < today ? today : date;
    if (at <= end && amountMinor) events.push({ date: at, amountMinor: Math.round(amountMinor), source, id });
  };
  const invoices = data.invoices.filter((i) => i.currency === currency);
  // The opening balance already includes receipts on/before its date, not later ones.
  for (const invoice of invoices.filter((i) => i.paidOn && i.paidOn > today)) push(invoice.paidOn!, minor(invoice.amount), "invoice", invoice.id);
  const invoiceRisks = invoices.filter((i) => !i.paidOn).map((invoice) => ({ invoice, ...latePaymentRisk(invoice, data.invoices, today) }));
  for (const { invoice, probability, delayDays } of invoiceRisks) {
    const amount = minor(invoice.amount);
    const delayed = Math.round(amount * probability);
    push(invoice.due, amount - delayed, "invoice", invoice.id);
    push(addDays(invoice.due < today ? today : invoice.due, delayDays), delayed, "invoice", invoice.id);
  }
  // Invoices have no job FK. Allocate each invoice once, oldest active job first,
  // only for the same client/currency and issued since that engagement began.
  const unallocated = new Map(invoices.map((i) => [i.id, minor(i.amount)]));
  const jobRows = data.jobs.filter((j) => j.status === "active" && j.currency === currency).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)).map((job) => {
    const budget = jobBudget(job);
    let remaining = budget.priceMinor;
    for (const invoice of invoices) {
      if (invoice.recurring || clientKey(invoice.client) !== clientKey(job.client) || invoice.issued < dayKey(new Date(job.createdAt))) continue;
      const used = Math.min(remaining, unallocated.get(invoice.id) ?? 0);
      remaining -= used;
      unallocated.set(invoice.id, (unallocated.get(invoice.id) ?? 0) - used);
    }
    if (!scenario || !plan.excludedJobIds.includes(job.id)) push(budget.due ?? addDays(today, 30), remaining, "job", job.id);
    return { job, remainingMinor: remaining, allocatedMinor: budget.priceMinor - remaining };
  });
  const offerRows = data.offers.filter((o) => o.currency === currency && !o.jobId && o.status !== "declined" && offerStage(o, today) !== "expired").map((offer) => {
    const risk = offerAcceptance(offer, data.offers, today);
    const chance = scenario && plan.includedOfferIds.includes(offer.id) ? 1 : risk.probability;
    push(addDays(today, 14 + (offer.deliveryDays ?? 30)), offerTotals(offer).priceMinor * chance, "offer", offer.id);
    return { offer, ...risk };
  });
  // Full prior months only. Linked subscription charges are excluded so recurring
  // bills are forecast exactly once. Current partial month is prorated below.
  const currencySubscriptions = data.budget.subscriptions.filter((s) => s.currency === currency);
  const transactions = data.budget.currency === currency ? data.budget.transactions.filter((t) => t.amount < 0 && !t.subscriptionId && t.date < start && !currencySubscriptions.some((s) => isSubscriptionDebit(s, t))) : [];
  const oldest = transactions.map((t) => t.date).sort()[0];
  const historyMonths = oldest ? Math.min(3, Math.max(1, (Number(start.slice(0, 4)) - Number(oldest.slice(0, 4))) * 12 + Number(start.slice(5, 7)) - Number(oldest.slice(5, 7)))) : 0;
  const historyStart = addMonthsClamped(start, -historyMonths);
  const averageMinor = historyMonths ? Math.round(-transactions.filter((t) => t.date >= historyStart).reduce((n, t) => n + minor(t.amount), 0) / historyMonths) : 0;
  for (let m = 0; m < plan.months; m++) {
    const first = addMonthsClamped(start, m);
    const next = addMonthsClamped(first, 1);
    const days = diffDays(next, first);
    const prior = addMonthsClamped(first, -12).slice(0, 7);
    const seasonal = transactions.filter((t) => t.date.startsWith(prior));
    const spending = seasonal.length && oldest! <= addMonthsClamped(start, -12) ? Math.round((averageMinor - seasonal.reduce((n, t) => n + minor(t.amount), 0)) / 2) : averageMinor;
    // Distribute integer rounding across the month, so totals stay exact.
    for (let d = 0; d < days; d++) {
      const date = addDays(first, d);
      if (date >= today) push(date, -(Math.round(spending * (d + 1) / days) - Math.round(spending * d / days)), "budget", first);
    }
  }
  const subscriptions = data.budget.subscriptions.filter((s) => !s.cancelled && s.currency === currency);
  const bookedTransactions = data.budget.transactions.filter((t) => t.date <= today);
  for (const sub of subscriptions) {
    for (let date = nextCharge(sub, today); date <= end; date = nextCharge(sub, addDays(date, 1))) {
      if (data.budget.currency === currency && isBooked(sub, date, bookedTransactions)) continue;
      push(date, -minor(sub.amount), "subscription", sub.id);
    }
  }
  for (const e of contractCashEvents(data.contracts, currency, today, end, invoices)) push(e.date, e.amountMinor, "contract", e.id);
  // Net same-day events before checking thresholds; order must not invent a breach.
  const daily = new Map<string, number>();
  for (const e of events) daily.set(e.date, (daily.get(e.date) ?? 0) + e.amountMinor);
  let balance = plan.balanceMinor;
  let reserveOn: string | undefined = balance < plan.reserveMinor ? today : undefined;
  let zeroOn: string | undefined = balance <= 0 ? today : undefined;
  const dailyBalances: { date: string; balance: number }[] = [];
  for (const [date, amount] of [...daily].sort(([a], [b]) => a.localeCompare(b))) {
    balance += amount;
    dailyBalances.push({ date, balance });
    if (balance < plan.reserveMinor && !reserveOn) reserveOn = date;
    if (balance <= 0 && !zeroOn) zeroOn = date;
  }
  let closing = plan.balanceMinor;
  const months: CashMonth[] = Array.from({ length: plan.months }, (_, m) => {
    const month = addMonthsClamped(start, m).slice(0, 7);
    const rows = events.filter((e) => e.date.startsWith(month));
    const sum = (sources: CashEvent["source"][]) => rows.filter((e) => sources.includes(e.source)).reduce((n, e) => n + e.amountMinor, 0);
    const invoices = sum(["invoice"]), pipeline = sum(["job", "offer", "contract"]), expenses = -sum(["budget", "subscription", "tax", "asset"]);
    const net = invoices + pipeline - expenses;
    closing += net;
    return { month, invoices, pipeline, expenses, net, balance: closing };
  });
  const ignoredCurrencies = [...new Set([...data.invoices.map((i) => i.currency), ...data.jobs.map((j) => j.currency), ...data.offers.map((o) => o.currency), ...data.budget.subscriptions.map((s) => s.currency), data.budget.currency])].filter((c) => c !== currency);
  return { months, events, dailyBalances, invoiceRisks, jobRows, offerRows, averageMinor, historyMonths, reserveOn, zeroOn, end, ignoredCurrencies,
    monthlyBurnMinor: averageMinor + subscriptions.reduce((n, s) => n + minor(monthlyCost(s)), 0) };
}

/** Ignore recovered historical breaches; warn about the current or next shortfall. */
export function upcomingReserveBreach(forecast: ReturnType<typeof forecastCashflow>, plan: CashflowPlan, today: string) {
  if (today > forecast.end) return undefined;
  // Past projected receipts are not cash received. Today's expected receipts
  // remain in the future outlook, but cannot hide an existing shortfall.
  const unpaid = new Set(forecast.invoiceRisks.map(({ invoice }) => invoice.id));
  const pending = forecast.events.filter((e) => e.date <= today && (e.source === "job" || e.source === "offer" || e.source === "contract" || (e.source === "invoice" && unpaid.has(e.id))));
  const missed = pending.filter((e) => e.date < today).reduce((sum, e) => sum + e.amountMinor, 0);
  const dueToday = pending.filter((e) => e.date === today).reduce((sum, e) => sum + e.amountMinor, 0);
  const balance = (forecast.dailyBalances.filter((d) => d.date <= today).at(-1)?.balance ?? plan.balanceMinor) - missed - dueToday;
  if (balance < plan.reserveMinor) return today;
  return forecast.dailyBalances.find((d) => d.date > today && d.balance - missed < plan.reserveMinor)?.date;
}

/** Reserve warnings for the Studio overview, one per plan that has a known breach day. */
export function cashflowSignals(data: Pick<AppData, "invoices" | "jobs" | "offers" | "budget" | "assets" | "contracts" | "cashflow">, today: string) {
  return data.cashflow.flatMap((plan) => {
    const forecast = forecastCashflow(data, plan, false, assetEvents(data.assets.filter((a) => a.currency === plan.currency), today));
    const date = upcomingReserveBreach(forecast, plan, today);
    return date ? [{ currency: plan.currency, date }] : [];
  });
}
