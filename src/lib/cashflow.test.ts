import { describe, expect, it, vi } from "vitest";
import { cashflowByMonth, forecastCashflow, latePaymentRisk, newCashflowPlan, offerAcceptance, upcomingReserveBreach, validCashflowPlan } from "./cashflow";
import { createBackup, parseBackup, summarizeBackup } from "./backup";
import { emptyData, seedData } from "./seed";
import type { Invoice, Job, Offer, Subscription } from "./types";

const today = "2026-02-01";
const plan = () => ({ ...newCashflowPlan("CZK", today), balanceMinor: 100000, reserveMinor: 50000, months: 3 as const });
const invoice = (patch: Partial<Invoice> = {}): Invoice => ({ id: "i", number: "1", client: "Studio", amount: 1000, currency: "CZK", issued: today, due: "2026-02-10", createdAt: today, updatedAt: today, ...patch });
const job = (patch: Partial<Job> = {}): Job => ({ id: "j", title: "Website", client: "Studio", currency: "CZK", status: "active", baselinePriceMinor: 200000, baselineMinutes: 600, baselineScope: "Web", baselineDue: "2026-03-01", baselineDirectCostMinor: 0, directCostMinor: 0, work: [], changes: [], createdAt: today, updatedAt: today, ...patch });
const offer = (patch: Partial<Offer> = {}): Offer => ({ id: "o", title: "Campaign", client: "Studio", currency: "CZK", status: "sent", inquiry: "", receivedOn: today, scope: "Campaign", work: [{ id: "w", title: "Work", minutes: 60, rateMinor: 100000 }], expenses: [], contingencyPercent: 0, discountPercent: 0, sentAt: today, createdAt: today, updatedAt: today, ...patch });
const sub = (patch: Partial<Subscription> = {}): Subscription => ({ id: "s", name: "Hosting", amount: 100, currency: "CZK", cycle: "monthly", next: "2026-01-31", createdAt: today, ...patch });

describe("local cashflow", () => {
  it("breaks down source contributions without changing the forecast", () => {
    const data = emptyData();
    data.invoices = [invoice()];
    data.budget.subscriptions = [sub()];
    const f = forecastCashflow(data, plan());
    const combined = cashflowByMonth(f.months, f.events);
    expect(combined.rows.map((row) => row.net)).toEqual(f.months.map((row) => row.net));
    expect(cashflowByMonth(f.months, f.events, "invoice").rows[0]).toEqual({ month: "2026-02", inflow: 100000, outflow: 0, net: 100000 });
    expect(cashflowByMonth(f.months, f.events, "subscription").rows[0]).toEqual({ month: "2026-02", inflow: 0, outflow: 10000, net: -10000 });
    expect(cashflowByMonth(f.months, f.events, "asset").matches).toBe(0);
    expect(f.months[0].balance).toBe(190000);
  });

  it("splits invoices into on-time and delayed portions without creating money", () => {
    const data = { ...emptyData(), invoices: [invoice()] };
    const f = forecastCashflow(data, plan());
    expect(f.events.filter((e) => e.source === "invoice")).toEqual([
      { date: "2026-02-10", amountMinor: 50000, source: "invoice", id: "i" },
      { date: "2026-02-24", amountMinor: 50000, source: "invoice", id: "i" },
    ]);
    expect(f.months.at(-1)?.balance).toBe(200000);
    expect(latePaymentRisk(invoice({ due: "2026-01-31" }), [], today).probability).toBe(1);
  });

  it("uses client history with sample sizes, global fallback and honest priors", () => {
    const paid = [invoice({ id: "p", due: "2026-01-01", paidOn: "2026-01-21" })];
    expect(latePaymentRisk(invoice(), paid, today)).toMatchObject({ probability: 2 / 3, delayDays: 20, samples: 1, clientSamples: 1 });
    expect(latePaymentRisk(invoice({ client: "New" }), paid, today).clientSamples).toBe(0);
    expect(offerAcceptance(offer(), [], today).probability).toBe(0.5);
    expect(offerAcceptance(offer({ status: "open" }), [], today).probability).toBe(0.25);
    expect(offerAcceptance(offer({ validUntil: "2026-01-31" }), [], today).probability).toBe(0);
    expect(offerAcceptance(offer(), [offer({ status: "approved", decidedAt: "2026-01-20" })], today).probability).toBe(2 / 3);
  });

  it("allocates paid and unpaid invoices once across same-client jobs and removes converted offers", () => {
    const data = { ...emptyData(), jobs: [job(), job({ id: "j2", baselinePriceMinor: 100000 })], invoices: [invoice({ amount: 2500, paidOn: today })], offers: [offer({ status: "approved", jobId: "j" })] };
    const f = forecastCashflow(data, plan());
    expect(f.jobRows.map((r) => r.remainingMinor)).toEqual([0, 50000]);
    expect(f.offerRows).toEqual([]);
    expect(f.months.at(-1)?.balance).toBe(150000);
    expect(forecastCashflow({ ...data, invoices: [invoice({ amount: 9999, issued: "2025-01-01" })] }, plan()).jobRows[0].remainingMinor).toBe(200000);
    expect(forecastCashflow({ ...data, invoices: [invoice({ amount: 2500, recurring: { contractId: "c", period: today } })] }, plan()).jobRows[0].remainingMinor).toBe(200000);
  });

  it("keeps the original month-end subscription anchor and separates currencies", () => {
    const data = emptyData();
    data.budget.subscriptions = [sub(), sub({ id: "fx", currency: "EUR" }), sub({ id: "off", cancelled: true })];
    const f = forecastCashflow(data, plan());
    expect(f.events.map((e) => e.date)).toEqual(["2026-02-28", "2026-03-31", "2026-04-30"]);
    expect(f.months.at(-1)?.balance).toBe(70000);
    expect(f.ignoredCurrencies).toContain("EUR");
  });

  it("uses full prior months, prorates expenses, and does not count linked subscription spend twice", () => {
    const data = emptyData();
    data.budget.transactions = [
      { id: "t", date: "2026-01-10", amount: -280, description: "Food", createdAt: today },
      { id: "s", date: "2026-01-31", amount: -100, description: "Hosting", subscriptionId: "s", createdAt: today },
      { id: "income", date: "2026-01-31", amount: 99999, description: "Income", createdAt: today },
    ];
    data.budget.subscriptions = [sub()];
    const f = forecastCashflow(data, { ...plan(), asOf: "2026-02-15" });
    expect(f.averageMinor).toBe(28000);
    expect(f.months[0].expenses).toBe(24000);
    expect(f.months[1].expenses).toBe(38000);
    expect(f.reserveOn).toBeDefined();
  });

  it("compares persisted what-if choices without mutating source records", () => {
    const data = { ...emptyData(), jobs: [job()], offers: [offer()] };
    const copy = structuredClone(data);
    const p = { ...plan(), excludedJobIds: ["j"], includedOfferIds: ["o"] };
    expect(forecastCashflow(data, p).months.at(-1)?.balance).toBe(350000);
    expect(forecastCashflow(data, p, true).months.at(-1)?.balance).toBe(200000);
    expect(data).toEqual(copy);
  });

  it("nets same-day cash before checking reserve and keeps out-of-horizon money out", () => {
    const data = emptyData();
    data.budget.subscriptions = [sub({ next: today, amount: 2000 })];
    data.invoices = [invoice({ due: today, amount: 4000 })];
    const f = forecastCashflow(data, plan());
    expect(f.reserveOn).toBe("2026-04-01");
    expect(f.months[0].balance).toBe(300000);
    expect(f.dailyBalances.filter((d) => d.date === today)).toEqual([{ date: today, balance: 100000 }]);
    expect(forecastCashflow({ ...emptyData(), invoices: [invoice({ due: "2027-01-01" })] }, plan()).months.at(-1)?.balance).toBe(100000);
  });

  it("roundtrips plans in backups, defaults older versions, and rejects corrupt plans", () => {
    const data = { ...seedData("en"), cashflow: [plan()] };
    const backup = createBackup(data);
    expect(parseBackup(JSON.stringify(backup)).data.cashflow).toEqual(data.cashflow);
    expect(summarizeBackup(data).cashflow).toBe(1);
    expect(validCashflowPlan({ ...plan(), reserveMinor: -1 })).toBe(false);
    expect(validCashflowPlan({ ...plan(), excludedJobIds: ["a", "a"] })).toBe(false);
    expect(() => parseBackup(JSON.stringify({ ...backup, data: { ...data, cashflow: [{ ...plan(), months: 99 }] } }))).toThrow();
    const legacy = { ...data } as Partial<typeof data>;
    delete legacy.cashflow;
    for (const version of [14, 15]) expect(parseBackup(JSON.stringify({ ...backup, version, data: legacy })).data.cashflow).toEqual([]);
  });

  it("records later actual receipts once, excluding payments already in the opening balance", () => {
    const data = { ...emptyData(), invoices: [invoice({ paidOn: "2026-02-15" }), invoice({ id: "old", paidOn: today })] };
    const f = forecastCashflow(data, plan());
    expect(f.events).toEqual([{ date: "2026-02-15", amountMinor: 100000, source: "invoice", id: "i" }]);
    expect(f.invoiceRisks).toEqual([]);
    expect(f.months.at(-1)?.balance).toBe(200000);
  });

  it("uses approved deadline extensions, but not proposed changes", () => {
    const change = { id: "c", title: "Extension", priceMinor: 0, minutes: 0, delayDays: 14, status: "approved" as const, decidedAt: today };
    const data = { ...emptyData(), jobs: [job({ changes: [change, { ...change, id: "pending", status: "proposed" }] })] };
    expect(forecastCashflow(data, plan()).events[0].date).toBe("2026-03-15");
  });

  it("allocates invoices by the local job creation day across a UTC day boundary", () => {
    vi.stubEnv("TZ", "America/Los_Angeles");
    try {
      const data = { ...emptyData(), jobs: [job({ createdAt: "2026-02-02T01:00:00Z" })], invoices: [invoice()] };
      expect(forecastCashflow(data, plan()).jobRows[0].remainingMinor).toBe(100000);
    } finally { vi.unstubAllEnvs(); }
  });

  it("recognizes imported historical renewals and skips early charges already in the opening balance", () => {
    const data = emptyData();
    data.budget.subscriptions = [sub({ next: "2026-03-31" }), sub({ id: "early", name: "Music", next: "2026-02-28" })];
    data.budget.transactions = [
      { id: "old", date: "2026-01-30", amount: -100, description: "Hosting monthly", createdAt: today },
      { id: "food", date: "2026-01-10", amount: -280, description: "Food", createdAt: today },
      { id: "early", date: "2026-02-26", amount: -100, description: "Music", createdAt: today },
    ];
    const f = forecastCashflow(data, { ...plan(), asOf: "2026-02-27" });
    expect(f.averageMinor).toBe(28000);
    expect(f.events.filter((e) => e.source === "subscription" && e.id === "early").map((e) => e.date)).toEqual(["2026-03-28", "2026-04-28"]);
    expect(f.events.filter((e) => e.source === "subscription" && e.id === "s").map((e) => e.date)).toEqual(["2026-03-31", "2026-04-30"]);
  });

  it("clips extra events to the saved forecast horizon", () => {
    const beyond = [{ date: "2026-06-01", amountMinor: -200000, source: "asset" as const, id: "beyond" }];
    const within = [{ date: "2026-02-20", amountMinor: -40000, source: "asset" as const, id: "within" }];
    const f = forecastCashflow(emptyData(), plan(), false, [...beyond, ...within]);
    expect(f.events.filter((e) => e.source === "asset")).toEqual([within[0]]);
    expect(f.dailyBalances.at(-1)?.date).toBe("2026-02-20");
    expect(f.zeroOn).toBeUndefined();
  });

  it("treats exactly zero cash as depletion", () => {
    const data = { ...emptyData(), budget: { ...emptyData().budget, subscriptions: [sub({ amount: 1000, next: "2026-02-10" })] } };
    expect(forecastCashflow(data, plan()).zeroOn).toBe("2026-02-10");
    expect(forecastCashflow(emptyData(), { ...plan(), balanceMinor: 0 }).zeroOn).toBe(today);
  });

  it("warns for the next breach after recovery, not a past breach or stale horizon", () => {
    const data = { ...emptyData(), invoices: [invoice({ amount: 1500, paidOn: "2026-02-10" })], budget: { ...emptyData().budget, subscriptions: [sub({ amount: 1000, next: "2026-02-02" })] } };
    const p = plan(), f = forecastCashflow(data, p);
    expect(f.reserveOn).toBe("2026-02-02");
    expect(upcomingReserveBreach(f, p, "2026-02-05")).toBe("2026-02-05");
    expect(upcomingReserveBreach(f, p, "2026-02-15")).toBe("2026-04-02");
    expect(upcomingReserveBreach(f, p, "2026-05-01")).toBeUndefined();
  });

  it("does not treat projected unpaid receipts as cash already received in Today warnings", () => {
    const data = { ...emptyData(), invoices: [invoice({ amount: 1500, due: today })], budget: { ...emptyData().budget, subscriptions: [sub({ amount: 1000, next: "2026-02-02" })] } };
    const p = plan();
    expect(upcomingReserveBreach(forecastCashflow(data, p), p, "2026-02-16")).toBe("2026-02-16");
    const funded = { ...p, balanceMinor: 300000 };
    expect(upcomingReserveBreach(forecastCashflow(data, funded), funded, "2026-02-16")).toBe("2026-04-02");
  });

  it("keeps today's expected receipt in future balances without hiding an existing shortfall", () => {
    const data = { ...emptyData(), invoices: [invoice({ amount: 1500, due: today })], budget: { ...emptyData().budget, subscriptions: [sub({ amount: 1000, next: "2026-02-02" })] } };
    const p = plan();
    expect(upcomingReserveBreach(forecastCashflow(data, p), p, today)).toBe("2026-04-02");
    const short = { ...p, balanceMinor: 10000 };
    expect(upcomingReserveBreach(forecastCashflow(data, short), short, today)).toBe(today);
  });

  it("carries only the same-day part of mixed missed and due receipts into future balances", () => {
    const data = { ...emptyData(), invoices: [invoice({ amount: 1500, due: today })], budget: { ...emptyData().budget, subscriptions: [sub({ amount: 1000, next: "2026-02-02" })] } };
    const p = { ...plan(), balanceMinor: 300000, reserveMinor: 120000 };
    // 750 was expected Feb 1 and missed; 750 is still expected Feb 15.
    // Keeping both avoids any breach; dropping both incorrectly breaches Mar 2.
    expect(upcomingReserveBreach(forecastCashflow(data, p), p, "2026-02-15")).toBe("2026-04-02");
  });
});
