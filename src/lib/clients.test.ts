import { describe, expect, it } from "vitest";
import { clientDirectory, clientHref, clientHub, clientMonths, clientTimeline, clientTotals, mainCurrency, type ClientData } from "./clients";
import type { Contact, Invoice, Job, Note, Offer } from "./types";
import type { Contract } from "./contracts";
import type { Meeting } from "./meetings";
import type { TimeEntry } from "./time";

const at = "2026-03-01T10:00:00.000Z";
const nova: Contact = { id: "p1", name: "Studio Nova", circle: "work", touches: [{ id: "t1", on: "2026-03-10", kind: "call", note: "Kickoff" }], createdAt: at, updatedAt: at };
const job = { id: "j1", title: "Website", client: "studio nova ", currency: "CZK", status: "active", baselinePriceMinor: 6_000_000, baselineMinutes: 3000, baselineScope: "", changes: [{ status: "approved", priceMinor: 500_000, minutes: 60, delayDays: 0 }], work: [], directCostMinor: 0, createdAt: at, updatedAt: at } as unknown as Job;
const offer = { id: "o1", title: "Shop", client: "STUDIO NOVA", currency: "CZK", status: "sent", receivedOn: "2026-02-20", work: [{ minutes: 60, rateMinor: 100_000 }], expenses: [], contingencyPercent: 0, discountPercent: 0 } as unknown as Offer;
const inv = (id: string, amount: number, due: string, paidOn?: string, currency = "CZK"): Invoice => ({ id, number: id.toUpperCase(), client: "Studio Nova", issued: "2026-03-05", due, amount, currency, paidOn, createdAt: at, updatedAt: at });
const data: ClientData = {
  people: [nova, { ...nova, id: "p2", name: "Mum", circle: "family", touches: [] }],
  jobs: [job, { ...job, id: "j2", client: "Other Co" }],
  offers: [offer],
  invoices: [inv("a", 1000.5, "2026-03-20"), inv("b", 2000, "2026-04-30"), inv("c", 300, "2026-03-15", "2026-03-14"), inv("d", 50, "2026-03-01", undefined, "EUR")],
  contracts: [{ id: "c1", title: "MSA", clientId: "p1", status: "active", signedOn: "2026-01-15", createdAt: at, updatedAt: at } as unknown as Contract, { id: "c2", title: "NDA", client: "studio nova", status: "draft", createdAt: at, updatedAt: at } as unknown as Contract],
  timeEntries: [
    { id: "e1", date: "2026-03-12", minutes: 90, billable: true, jobId: "j1", rateMinorPerHour: 120_000, currency: "CZK", createdAt: at, updatedAt: at } as unknown as TimeEntry,
    { id: "e2", date: "2026-02-12", minutes: 30, billable: true, clientId: "Studio Nova", lockedBy: "ts1", createdAt: at, updatedAt: at } as unknown as TimeEntry,
    { id: "e3", date: "2026-03-12", minutes: 45, billable: false, clientId: "Other Co", createdAt: at, updatedAt: at } as unknown as TimeEntry,
  ],
  timesheets: [],
  meetings: [{ id: "m1", title: "Call", clientId: "p1", startsAt: "2026-03-25T09:00:00.000Z", minutes: 30, kind: "call", status: "confirmed", noteId: "n1", source: "manual", createdAt: at, updatedAt: at } as Meeting],
  notes: [
    { id: "n1", title: "Call notes", body: "", tags: [], createdAt: at, updatedAt: at },
    { id: "n2", title: "Ideas", body: "Pitch to [[Studio Nova]]", tags: [], createdAt: at, updatedAt: at },
    { id: "n3", title: "Unrelated", body: "[[Other Co]]", tags: [], createdAt: at, updatedAt: at },
  ] as Note[],
};
const today = "2026-03-18";

describe("client hub", () => {
  it("gathers records by name, contact id, job and note links", () => {
    const hub = clientHub(data, "  studio NOVA")!;
    expect(hub.name).toBe("Studio Nova");
    expect(hub.contact?.id).toBe("p1");
    expect(hub.jobs.map((x) => x.id)).toEqual(["j1"]);
    expect(hub.offers).toHaveLength(1);
    expect(hub.invoices).toHaveLength(4);
    expect(hub.contracts.map((x) => x.id)).toEqual(["c1", "c2"]);
    expect(hub.timeEntries.map((x) => x.id)).toEqual(["e1", "e2"]);
    expect(hub.meetings).toHaveLength(1);
    expect(hub.notes.map((x) => x.id)).toEqual(["n1", "n2"]);
    expect(clientHub(data, "Nobody")).toBeUndefined();
    expect(clientHub(data, "   ")).toBeUndefined();
  });

  it("totals money per currency without mixing them", () => {
    const t = clientTotals(clientHub(data, "Studio Nova")!, today);
    expect(t.invoiced).toEqual({ CZK: 330_050, EUR: 5000 });
    expect(t.paid).toEqual({ CZK: 30_000 });
    expect(t.outstanding).toEqual({ CZK: 300_050, EUR: 5000 });
    expect(t.overdue).toEqual({ EUR: 5000 });
    expect(t.overdueCount).toBe(1);
    expect(t.pipeline).toEqual({ CZK: 100_000 });
    expect(t.activeWork).toEqual({ CZK: 6_500_000 });
    expect(t).toMatchObject({ minutes: 120, unbilledMinutes: 90, unbilled: { CZK: 180_000 }, activeJobs: 1, openOffers: 1, activeContracts: 1, upcomingMeetings: 1 });
  });

  it("orders the timeline newest first with payments and touches", () => {
    const events = clientTimeline(clientHub(data, "Studio Nova")!);
    expect(events[0]).toMatchObject({ kind: "meeting", on: "2026-03-25" });
    expect(events.map((e) => e.on)).toEqual([...events.map((e) => e.on)].sort().reverse());
    expect(events.some((e) => e.kind === "payment" && e.on === "2026-03-14")).toBe(true);
    expect(events.find((e) => e.kind === "touch")).toMatchObject({ title: "Kickoff", href: "/people?id=p1" });
  });

  it("opens timeline notes by fragment without exposing local IDs in a query", () => {
    const hub = clientHub(data, "Studio Nova")!;
    const id = "call + ě&edit=1#notes";
    const [event] = clientTimeline({ ...hub, notes: [{ ...hub.notes[0], id }] }).filter((e) => e.kind === "note");
    const link = new URL(event.href, "https://example.test");
    expect(link.pathname).toBe("/notes");
    expect(link.search).toBe("");
    expect([...new URLSearchParams(link.hash.slice(1))]).toEqual([["note", id]]);
  });

  it("charts months in the main currency", () => {
    const hub = clientHub(data, "Studio Nova")!;
    expect(mainCurrency(hub)).toBe("CZK");
    expect(mainCurrency({ ...hub, invoices: [], jobs: [], offers: [], timeEntries: [{ id: "t", date: today, minutes: 60, billable: true, currency: "EUR", createdAt: "", updatedAt: "" }] })).toBe("EUR");
    const months = clientMonths(hub, today, 3, "CZK");
    expect(months.map((m) => m.month)).toEqual(["2026-01", "2026-02", "2026-03"]);
    expect(months[2]).toEqual({ month: "2026-03", invoiced: 330_050, minutes: 90 });
    expect(months[1].minutes).toBe(30);
  });

  it("lists every client once, skipping private contacts nobody bills", () => {
    const dir = clientDirectory(data, today);
    expect(dir.map((c) => c.name)).toEqual(["Studio Nova", "Other Co"]);
    expect(dir[0]).toMatchObject({ overdueCount: 1, last: "2026-03-14" });
    expect(clientHref("Studio Nova ")).toBe("/clients?c=Studio%20Nova");
  });
});
