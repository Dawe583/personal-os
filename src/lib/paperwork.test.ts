import { describe, expect, it } from "vitest";
import {
  bankAccountOk, dicOk, dueSubmissions, expiringProofs, icoOk, incomeConfirmation, incomeRows,
  newPacket, newProfile, newSubmission,
  packetStatus, profileOf, setSubmissionStatus, submissionDue, submissionsOf, validPaperwork,
  type PaperworkPacket, type PaperworkProfile,
} from "./paperwork";
import { templateItems } from "./paperwork-templates";
import type { Doc, Invoice } from "./types";

const doc = (over: Partial<Doc>): Doc => ({ id: "d1", title: "ID card", kind: "id", notice: 30, createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z", ...over });
const invoice = (over: Partial<Invoice>): Invoice => ({ id: "i1", number: "2026001", client: "Acme", issued: "2026-01-10", due: "2026-01-24", amount: 50000, currency: "CZK", createdAt: "2026-01-10T00:00:00Z", updatedAt: "2026-01-10T00:00:00Z", ...over });

describe("validPaperwork", () => {
  it("accepts each kind and rejects bad shapes", () => {
    expect(validPaperwork(newProfile())).toBe(true);
    expect(validPaperwork(newPacket("mortgage", "Hypotéka", templateItems("mortgage", "2026-11-23", "cs")))).toBe(true);
    expect(validPaperwork(newSubmission("Žádost", "Finanční úřad"))).toBe(true);
    expect(validPaperwork({ kind: "profile", id: "other", addresses: [], household: [], updatedAt: "2026-01-01T00:00:00Z" })).toBe(false);
    expect(validPaperwork({ kind: "packet", id: "p1", purpose: "unknown", title: "x", items: [], createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z" })).toBe(false);
    expect(validPaperwork({ kind: "submission", id: "s1", title: "", authority: "Úřad", status: "draft", history: [], createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z" })).toBe(false);
    expect(validPaperwork(null)).toBe(false);
  });
});

describe("profileOf / packetsOf / submissionsOf", () => {
  it("splits the domain by kind and keeps one profile", () => {
    const items = [newSubmission("A", "Úřad"), newPacket("rental", "Nájem", [])];
    expect(profileOf(items).id).toBe("profile");
    expect(submissionsOf(items)).toHaveLength(1);
  });
});

describe("packetStatus", () => {
  const items = [
    { label: "ID", source: { type: "document", docId: "d1" } as const },
    { label: "Potvrzení", source: { type: "manual" } as const },
  ];
  const packet: PaperworkPacket = { ...newPacket("mortgage", "Hypo", items, "2026-12-31"), items: items.map((i, n) => ({ ...i, id: `it${n}` })) };

  it("reports missing, expiring and ready items", () => {
    const docs = [doc({ expires: "2027-06-01" })];
    const st = packetStatus(packet, docs, "2026-11-23");
    expect(st.missing).toHaveLength(2);
    expect(st.ready).toHaveLength(0);
    expect(st.complete).toBe(false);
  });

  it("flags a proof expiring before the target date", () => {
    const docs = [doc({ expires: "2026-12-01" })];
    const done = { ...packet, items: packet.items.map((i, n) => (n === 0 ? { ...i, doneAt: "2026-11-20T00:00:00Z" } : i)) };
    const st = packetStatus(done, docs, "2026-11-23");
    expect(st.expiring).toHaveLength(1);
    expect(st.expiring[0].item.label).toBe("ID");
  });

  it("marks expired documents as expiring even when done", () => {
    const docs = [doc({ expires: "2026-11-01" })];
    const done = { ...packet, items: packet.items.map((i, n) => (n === 0 ? { ...i, doneAt: "2026-10-01T00:00:00Z" } : i)) };
    const st = packetStatus(done, docs, "2026-11-23");
    expect(st.expiring.map((s) => s.state)).toEqual(["expired"]);
  });
});

describe("submissionDue / setSubmissionStatus", () => {
  it("counts down only for open submissions", () => {
    const s = { ...newSubmission("Žádost", "Úřad"), status: "waiting" as const, responseDue: "2026-12-01" };
    expect(submissionDue(s, "2026-11-23")).toBe(8);
    expect(submissionDue({ ...s, responseDue: "2026-11-20" }, "2026-11-23")).toBe(-3);
    expect(submissionDue({ ...s, status: "answered" as const }, "2026-11-23")).toBeUndefined();
    expect(submissionDue({ ...s, responseDue: undefined }, "2026-11-23")).toBeUndefined();
  });

  it("appends history and never rewrites it", () => {
    let s = newSubmission("Žádost", "Úřad");
    s = setSubmissionStatus(s, "filed");
    s = setSubmissionStatus(s, "waiting", "podáno přes portál");
    expect(s.status).toBe("waiting");
    expect(s.history.map((h) => h.status)).toEqual(["filed", "waiting"]);
    expect(s.history[1].note).toBe("podáno přes portál");
    const same = setSubmissionStatus(s, "waiting");
    expect(same).toBe(s);
  });

  it("orders overdue submissions first", () => {
    const late = { ...newSubmission("A", "Úřad"), status: "waiting" as const, responseDue: "2026-11-20" };
    const soon = { ...newSubmission("B", "Úřad"), status: "waiting" as const, responseDue: "2026-12-01" };
    expect(dueSubmissions([soon, late], "2026-11-23").map((s) => s.title)).toEqual(["A", "B"]);
  });
});

describe("expiringProofs", () => {
  it("finds proofs dying before the packet's target date", () => {
    const packet = { ...newPacket("mortgage", "Hypo", [{ label: "ID", source: { type: "document", docId: "d1" } }], "2026-12-31"), items: [{ id: "x", label: "ID", source: { type: "document" as const, docId: "d1" }, doneAt: "2026-11-01T00:00:00Z" }] };
    const out = expiringProofs([packet], [doc({ expires: "2026-12-01" })], "2026-11-23");
    expect(out).toHaveLength(1);
    expect(out[0].packet.id).toBe(packet.id);
  });
});

describe("incomeConfirmation", () => {
  it("lists paid invoices in the period and totals per currency", () => {
    const invoices = [invoice({ paidOn: "2026-02-01" }), invoice({ id: "i2", number: "2026002", paidOn: "2026-03-05", amount: 100000 }), invoice({ id: "i3", number: "2026003", paidOn: undefined }), invoice({ id: "i4", number: "2025010", paidOn: "2025-06-01" })];
    const { rows, totals } = incomeRows(invoices, "2026-01-01", "2026-12-31");
    expect(rows.map((r) => r.number)).toEqual(["2026001", "2026002"]);
    expect(totals).toEqual({ CZK: 150000 });
    const profile: PaperworkProfile = { ...newProfile(), businessId: "12345678" };
    const html = incomeConfirmation(invoices, profile, "2026-01-01", "2026-12-31", "cs");
    expect(html).toContain("Potvrzení o příjmech");
    expect(html).toContain("12345678");
    expect(html).toContain("2026002");
    expect(html).not.toContain("2026003");
  });
});

describe("Czech identifier validators", () => {
  it("validates IČO with the mod-11 checksum", () => {
    expect(icoOk("25596641")).toBe(true);   // real valid checksum
    expect(icoOk("70994234")).toBe(true);   // check digit 4
    expect(icoOk("25596642")).toBe(false);  // bad check digit
    expect(icoOk("1234567")).toBe(false);   // too short
    expect(icoOk("123456789")).toBe(false); // too long
    expect(icoOk("12a45678")).toBe(false);
  });

  it("validates DIČ (CZ + IČO or birth number)", () => {
    expect(dicOk("CZ25596641")).toBe(true);
    expect(dicOk("cz70994234")).toBe(true);   // case-insensitive prefix
    expect(dicOk("CZ800101123")).toBe(true);  // 9-digit birth number
    expect(dicOk("CZ8001011234")).toBe(true); // 10-digit birth number
    expect(dicOk("CZ25596642")).toBe(false);  // bad IČO checksum
    expect(dicOk("25596641")).toBe(false);    // missing CZ prefix
    expect(dicOk("CZ123")).toBe(false);
    expect(dicOk("CZ0013991234")).toBe(false); // birth number: month 13 impossible
    expect(dicOk("CZ805101123")).toBe(true);   // women's month +50
    expect(dicOk("CZ8021011234")).toBe(true);  // post-2004 scheme +20
    expect(dicOk("CZ8071011234")).toBe(true);  // post-2004 scheme +70
  });

  it("validates Czech bank accounts with mod-11", () => {
    expect(bankAccountOk("19-2000145399/0800")).toBe(true);
    expect(bankAccountOk("2000145399/0800")).toBe(true);
    expect(bankAccountOk("2000145400/0800")).toBe(false); // bad main part
    expect(bankAccountOk("20-2000145399/0800")).toBe(false); // bad prefix
    expect(bankAccountOk("CZ6508000000192000145399")).toBe(false); // IBAN rejected (not this field)
    expect(bankAccountOk("123/0800")).toBe(true); // short account is legal if mod-11 passes
    expect(bankAccountOk("0000000000/0800")).toBe(false); // all-zero is not a real account
    expect(bankAccountOk("00-2000145399/0800")).toBe(false); // all-zero prefix
  });
});
