import QRCode from "qrcode";
import { invoiceItems, itemTotal, spayd, toIban, variableSymbol, type InvoiceSupplier } from "./invoices";
import type { Invoice } from "./types";

/** QR modules as one SVG path (1 unit per module), for screen and print alike. */
export function qrPath(text: string): { size: number; d: string } {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: "M" });
  let d = "";
  for (let y = 0; y < modules.size; y++)
    for (let x = 0; x < modules.size; x++) if (modules.get(x, y)) d += `M${x} ${y}h1v1h-1z`;
  return { size: modules.size, d };
}

const esc = (v: string) => v.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Payment QR (QR Platba) for an invoice, or undefined without a valid account or for paid invoices. */
export function invoiceQr(inv: Invoice, supplier: InvoiceSupplier, instant: boolean): string | undefined {
  const iban = toIban(supplier.profile?.bankAccount);
  return iban && !inv.paidOn ? spayd(inv, iban, { instant, payee: supplier.name }) : undefined;
}

/** Self-contained printable invoice in the Sklo look; the browser's print dialog saves it as PDF. */
export function invoiceHtml(inv: Invoice, supplier: InvoiceSupplier, opts: { locale: "cs" | "en"; instant: boolean; accent?: string }): string {
  const cs = opts.locale === "cs";
  const L = (c: string, e: string) => esc(cs ? c : e);
  const nf = new Intl.NumberFormat(cs ? "cs-CZ" : "en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const qf = new Intl.NumberFormat(cs ? "cs-CZ" : "en-GB", { maximumFractionDigits: 4 });
  const paid = Boolean(inv.paidOn);
  const money = (n: number) => esc(`${nf.format(n)} ${inv.currency}`);
  const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(cs ? "cs-CZ" : "en-GB");
  const accent = /^[#a-z0-9(),.%\s-]+$/i.test(opts.accent ?? "") ? opts.accent! : "#5b5bd6";
  const p = supplier.profile;
  const address = p?.addresses?.[0];
  const iban = toIban(p?.bankAccount);
  const qr = invoiceQr(inv, supplier, opts.instant);
  const code = qr ? qrPath(qr) : undefined;
  const rows = invoiceItems(inv).map((item) => `<tr><td>${esc(item.title)}</td><td class="n">${esc(qf.format(item.quantity))}${item.unit ? ` ${esc(item.unit)}` : ""}</td><td class="n">${money(item.unitPrice)}</td><td class="n">${money(itemTotal(item))}</td></tr>`).join("");
  const line = (label: string, value?: string) => (value ? `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>` : "");
  return `<!doctype html><html lang="${opts.locale}"><head><meta charset="utf-8"><title>${L("Faktura", "Invoice")} ${esc(inv.number)}</title><style>
@page{size:A4;margin:0}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;font:13px/1.5 -apple-system,'Segoe UI',Inter,sans-serif;color:#14141f;background:#eef0f7}
.sheet{position:relative;overflow:hidden;width:210mm;min-height:297mm;margin:0 auto;padding:16mm;background:linear-gradient(160deg,#f7f8fc,#eceef8)}
.orb{position:absolute;border-radius:50%;filter:blur(60px);opacity:.55}.o1{width:120mm;height:120mm;top:-40mm;right:-30mm;background:${accent}}.o2{width:90mm;height:90mm;bottom:-30mm;left:-20mm;background:#7dd3fc}
.glass{position:relative;background:rgba(255,255,255,.72);border:1px solid rgba(255,255,255,.9);border-radius:22px;box-shadow:0 10px 40px rgba(20,20,40,.08),inset 0 1px 0 #fff;padding:9mm}
header{display:flex;justify-content:space-between;align-items:flex-start;gap:8mm}h1{margin:0;font-size:30px;letter-spacing:-.02em}.no{color:${accent};font-weight:600;letter-spacing:.08em;text-transform:uppercase;font-size:11px}
.total{text-align:right}.total b{display:block;font-size:28px;letter-spacing:-.02em}.muted{color:#5d6075;font-size:11px;text-transform:uppercase;letter-spacing:.08em}
.parties{display:grid;grid-template-columns:1fr 1fr;gap:8mm;margin:9mm 0}.parties p{margin:2px 0}dl{margin:6px 0 0;display:grid;gap:2px}dl div{display:flex;gap:6px}dt{color:#5d6075}dd{margin:0;font-weight:500}
table{width:100%;border-collapse:collapse}th{font-size:10px;text-transform:uppercase;letter-spacing:.08em;color:#5d6075;text-align:left;padding:0 8px 8px;border-bottom:1px solid rgba(20,20,40,.12)}td{padding:10px 8px;border-bottom:1px solid rgba(20,20,40,.06)}.n{text-align:right;white-space:nowrap}
tfoot td{border:0;font-size:16px;font-weight:700;padding-top:14px}.pay{display:flex;gap:8mm;align-items:center;margin-top:9mm}.qr{width:38mm;height:38mm;padding:3mm;background:#fff;border-radius:14px}
.note{margin-top:8mm;color:#5d6075;white-space:pre-line}@media screen{body{padding:20px 0}}
</style></head><body><div class="sheet"><div class="orb o1"></div><div class="orb o2"></div><div class="glass">
<header><div><div class="no">${L("Faktura", "Invoice")} · ${esc(inv.number)}</div><h1>${esc(supplier.name || "—")}</h1></div><div class="total"><span class="muted">${paid ? L("Uhrazeno", "Paid") : L("K úhradě", "Amount due")}</span><b>${money(inv.amount)}</b><span class="muted">${L("Splatnost", "Due")} ${esc(day(inv.due))}</span></div></header>
<section class="parties"><div><span class="muted">${L("Dodavatel", "Supplier")}</span><p><b>${esc(supplier.name || "—")}</b></p>${address ? `<p>${esc(address.street)}</p><p>${esc(`${address.zip} ${address.city}`)}</p>` : ""}<dl>${line(L("IČO", "Business ID"), p?.businessId)}${line(L("DIČ", "VAT ID"), p?.vatId)}</dl>${p?.vatId ? "" : `<p class="muted">${L("Neplátce DPH", "Not VAT registered")}</p>`}</div>
<div><span class="muted">${L("Odběratel", "Customer")}</span><p><b>${esc(inv.client)}</b></p><dl>${line(L("Vystaveno", "Issued"), day(inv.issued))}${line(L("Splatnost", "Due"), day(inv.due))}${line(L("Variabilní symbol", "Variable symbol"), variableSymbol(inv.number))}</dl></div></section>
<table><thead><tr><th>${L("Položka", "Item")}</th><th class="n">${L("Množství", "Qty")}</th><th class="n">${L("Cena", "Price")}</th><th class="n">${L("Celkem", "Total")}</th></tr></thead><tbody>${rows}</tbody><tfoot><tr><td colspan="3">${paid ? L("Celkem uhrazeno", "Total paid") : L("Celkem k úhradě", "Total due")}</td><td class="n">${money(inv.amount)}</td></tr></tfoot></table>
<section class="pay">${code ? `<svg class="qr" viewBox="-2 -2 ${code.size + 4} ${code.size + 4}" shape-rendering="crispEdges"><path d="${code.d}" fill="#14141f"/></svg>` : ""}<dl>${line(L("Účet", "Account"), p?.bankAccount)}${line("IBAN", iban)}${line(L("Variabilní symbol", "Variable symbol"), variableSymbol(inv.number))}${code ? `<div><dt>QR Platba</dt><dd>${opts.instant ? L("okamžitá platba", "instant payment") : L("standardní platba", "standard payment")}</dd></div>` : ""}${inv.paidOn ? line(L("Uhrazeno", "Paid"), day(inv.paidOn)) : ""}</dl></section>
${inv.description ? `<p class="note">${esc(inv.description)}</p>` : ""}
</div></div></body></html>`;
}
