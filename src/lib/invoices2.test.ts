import { describe, expect, it } from "vitest";
import type { Contract } from "./contracts";
import { offerTotals } from "./offers";
import { dueRetainers, isdocXml, itemsFromOffer, itemsFromTime, itemsTotal, spayd, toIban, validInvoiceItem, variableSymbol } from "./invoices";
import type { Invoice, Offer } from "./types";

let n = 0;
const id = () => `i${++n}`;
const inv: Invoice = { id: "a", number: "2026-007", client: "Acme & Co", issued: "2026-11-01", due: "2026-11-15", amount: 1500.5, currency: "CZK", items: [{ id: "1", title: "Web <design>", quantity: 2, unit: "h", unitPrice: 750.25 }], createdAt: "2026-11-01T00:00:00Z", updatedAt: "2026-11-01T00:00:00Z" };

describe("invoices 2.0", () => {
  it("uses the invoice number digits as variable symbol", () => {
    expect(variableSymbol("2026-007")).toBe("2026007");
    expect(variableSymbol("FV-123456789012")).toBe("3456789012");
  });

  it("turns Czech accounts into checked IBANs", () => {
    expect(toIban("19-2000145399/0800")).toBe("CZ6508000000192000145399");
    expect(toIban("CZ65 0800 0000 1920 0014 5399")).toBe("CZ6508000000192000145399");
    expect(toIban("CZ6608000000192000145399")).toBeUndefined();
    expect(toIban("nonsense")).toBeUndefined();
    expect(toIban("19-2000145398/0800")).toBeUndefined();
  });

  it("builds a QR Platba payload with VS and the instant-payment flag", () => {
    const iban = "CZ6508000000192000145399";
    expect(spayd(inv, iban, { instant: true, payee: "Jan*Novák" })).toBe("SPD*1.0*ACC:CZ6508000000192000145399*AM:1500.50*CC:CZK*DT:20261115*MSG:2026-007*PT:IP*RN:Jan%2ANovák*X-VS:2026007");
    expect(spayd(inv, iban)).not.toContain("PT:IP");
  });

  it("sums items to the cent and validates them", () => {
    expect(itemsTotal([{ quantity: 1.5, unitPrice: 0.1 }, { quantity: 3, unitPrice: 0.1 }])).toBe(0.45);
    expect(validInvoiceItem({ id: "x", title: "Sleva", quantity: 1, unitPrice: -100 })).toBe(true);
    expect(validInvoiceItem({ id: "x", title: " ", quantity: 1, unitPrice: 1 })).toBe(false);
    expect(validInvoiceItem({ id: "x", title: "a", quantity: 0, unitPrice: 1 })).toBe(false);
  });

  it("fills items from time lines, hourly when the rate explains the amount", () => {
    const items = itemsFromTime([
      { title: "Design", minutes: 90, rateMinorPerHour: 100000, amountMinor: 150000, currency: "CZK" },
      { title: "Mixed", minutes: 60, rateMinorPerHour: 100000, amountMinor: 120000, currency: "CZK" },
      { title: " ", minutes: 30, amountMinor: 50000, currency: "CZK" },
    ], id, "No job");
    expect(items[2].title).toBe("No job");
    expect(items.slice(0, 2).map(({ quantity, unit, unitPrice }) => ({ quantity, unit, unitPrice }))).toEqual([{ quantity: 1.5, unit: "h", unitPrice: 1000 }, { quantity: 1, unit: undefined, unitPrice: 1200 }]);
  });

  it("fills items from an offer with contingency and discount but never internal cost", () => {
    const offer = { work: [{ id: "w", title: "Build", minutes: 600, rateMinor: 100000 }], expenses: [{ id: "e", title: "Hosting", costMinor: 50000, priceMinor: 80000 }], contingencyPercent: 10, discountPercent: 5 } as Offer;
    const items = itemsFromOffer(offer, id, "Sleva");
    expect(items.map((i) => [i.title, i.quantity, i.unitPrice])).toEqual([["Build", 11, 1000], ["Hosting", 1, 800], ["Sleva 5 %", 1, -590]]);
    expect(itemsTotal(items)).toBe(11210);
    const odd = { ...offer, work: [{ id: "a", title: "A", minutes: 100, rateMinor: 100000 }, { id: "b", title: "B", minutes: 7, rateMinor: 99900 }], discountPercent: 3 } as Offer;
    expect(Math.round(itemsTotal(itemsFromOffer(odd, id, "Sleva")) * 100)).toBe(offerTotals(odd).priceMinor);
    const free = { ...odd, work: [...odd.work, { id: "c", title: "Free", minutes: 30, rateMinor: 0 }] } as Offer;
    expect(itemsFromOffer(free, id, "Sleva").find((i) => i.title === "Free")?.unitPrice).toBe(0);
  });

  it("lists unbilled retainer periods per cadence until the contract ends", () => {
    const base = { id: "c", title: "Care", kind: "retainer", status: "active", obligations: [], jobIds: [], offerIds: [], docIds: [], createdAt: "", updatedAt: "" } as unknown as Contract;
    const weekly = { ...base, retainer: { every: "weekly", amountMinor: 100, startsOn: "2026-11-01" } } as Contract;
    const biweekly = { ...base, id: "b", retainer: { every: "biweekly", amountMinor: 100, startsOn: "2026-11-01" } } as Contract;
    const monthly = { ...base, id: "m", endsOn: "2027-02-15", retainer: { every: "monthly", amountMinor: 100, startsOn: "2026-01-31" } } as Contract;
    const due = dueRetainers([weekly, biweekly, monthly, { ...weekly, id: "d", status: "draft" } as Contract], [{ recurring: { contractId: "c", period: "2026-11-08" } }], "2026-11-29");
    expect(due.filter((d) => d.contract.id === "c").map((d) => d.period)).toEqual(["2026-11-01", "2026-11-15", "2026-11-22", "2026-11-29"]);
    expect(due.filter((d) => d.contract.id === "b").map((d) => d.period)).toEqual(["2026-11-01", "2026-11-15", "2026-11-29"]);
    expect(due.filter((d) => d.contract.id === "m").map((d) => d.period).slice(0, 3)).toEqual(["2026-01-31", "2026-02-28", "2026-03-31"]);
    expect(dueRetainers([monthly], [], "2027-06-01").map((d) => d.period).at(-1)).toBe("2027-01-31");
    expect(due.some((d) => d.contract.id === "d")).toBe(false);
    const moved = { ...weekly, retainer: { ...weekly.retainer!, startsOn: "2026-11-03" } } as Contract;
    expect(dueRetainers([moved], [{ recurring: { contractId: "c", period: "2026-11-01" } }], "2026-11-12").map((d) => d.period)).toEqual(["2026-11-10"]);
    expect(dueRetainers([{ ...monthly, autoRenew: true }], [], "2027-06-01").map((d) => d.period).at(-1)).toBe("2027-05-31");
  });

  it("writes escaped ISDOC with VS, bank details and lines", () => {
    const out = isdocXml(inv, { name: "Jan Novák", profile: { businessId: "12345678", addresses: [{ label: "", street: "Ulice 1", city: "Praha", zip: "11000" }], bankAccount: "19-2000145399/0800" } }, inv.client);
    expect(out).toContain('<Invoice xmlns="http://isdoc.cz/namespace/2013" version="6.0.2">');
    expect(out).toContain("<VariableSymbol>2026007</VariableSymbol>");
    expect(out).toContain("<ID>19-2000145399</ID><BankCode>0800</BankCode>");
    expect(out).toContain("<Description>Web &#60;design&#62;</Description>");
    expect(out).toContain("<Name>Acme &#38; Co</Name>");
    expect(out).toContain("<PayableAmount>1500.50</PayableAmount>");
    expect(out).toMatch(/<UUID>[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-8[0-9A-F]{3}-[0-9A-F]{12}<\/UUID>/);
    expect(isdocXml(inv, { name: "x" }, "y").match(/<UUID>.*<\/UUID>/)?.[0]).toBe(isdocXml(inv, { name: "z" }, "w").match(/<UUID>.*<\/UUID>/)?.[0]);
  });
});
