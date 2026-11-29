import { describe, expect, it } from "vitest";
import { invoiceHtml, invoiceQr, qrPath } from "./invoice-print";
import type { Invoice } from "./types";

const inv: Invoice = { id: "a", number: "2026-007", client: "<script>x</script>", issued: "2026-11-01", due: "2026-11-15", amount: 1000, currency: "CZK", items: [{ id: "1", title: "Design", quantity: 2, unit: "h", unitPrice: 500 }], createdAt: "", updatedAt: "" };
const supplier = { name: "Jan Novák", profile: { businessId: "12345678", addresses: [], bankAccount: "19-2000145399/0800" } };

describe("invoice print", () => {
  it("draws a square QR path", () => {
    const { size, d } = qrPath("SPD*1.0*ACC:CZ6508000000192000145399*AM:1.00*CC:CZK");
    expect(size).toBeGreaterThanOrEqual(21);
    expect(d).toMatch(/^M\d+ \d+h1v1h-1z/);
  });

  it("only offers QR Platba for unpaid invoices with a valid account", () => {
    expect(invoiceQr(inv, supplier, true)).toContain("PT:IP");
    expect(invoiceQr({ ...inv, paidOn: "2026-11-02" }, supplier, true)).toBeUndefined();
    expect(invoiceQr(inv, { name: "x", profile: { addresses: [], bankAccount: "1/1" } }, true)).toBeUndefined();
  });

  it("prints escaped items, VS, IBAN and the QR", () => {
    const html = invoiceHtml(inv, supplier, { locale: "cs", instant: true, accent: "red;}</style><script>" });
    expect(html).not.toContain("<script>");
    expect(html).toContain("&#60;script&#62;x");
    expect(html).toContain("2026007");
    expect(html).toContain("CZ6508000000192000145399");
    expect(html).toContain('<svg class="qr"');
    expect(html).toContain("okamžitá platba");
    expect(html).toContain("#5b5bd6");
  });
});
