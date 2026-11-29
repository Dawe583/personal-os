"use client";

import { Copy, FileCode, FilePdf, Lightning, Minus, Plus, QrCode, Repeat } from "@/components/icons";
import { Card, CardHeader } from "@/components/ui/primitives";
import { Button } from "@heroui/react/button";
import { Checkbox } from "@heroui/react/checkbox";
import { Input } from "@heroui/react/input";
import { Label } from "@heroui/react/label";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { contractClient } from "@/lib/contracts";
import { addDays } from "@/lib/dates";
import { formatNumber, formatShortDay } from "@/lib/format";
import { invoiceHtml, invoiceQr, qrPath } from "@/lib/invoice-print";
import { dueRetainers, isdocXml, itemsFromOffer, itemsTotal, itemTotal, toIban, variableSymbol, DEFAULT_TERMS, type InvoiceSupplier } from "@/lib/invoices";
import { useLocale, useT } from "@/lib/i18n";
import { profileOf } from "@/lib/paperwork";
import { useStore } from "@/lib/store";
import type { DayKey, Invoice, InvoiceItem, Offer } from "@/lib/types";
import { cn, uid } from "@/lib/utils";
import { InvoiceSelect } from "./controls";

const INSTANT_KEY = "personal-os:invoice-instant";
const instantListeners = new Set<() => void>();

/** Device preference: ask payers' banks for an instant payment (SPAYD `PT:IP`). */
export function useInstantPayment(): [boolean, (v: boolean) => void] {
  const on = useSyncExternalStore(
    (cb) => { instantListeners.add(cb); return () => instantListeners.delete(cb); },
    () => localStorage.getItem(INSTANT_KEY) !== "0",
    () => true,
  );
  return [on, (v) => { localStorage.setItem(INSTANT_KEY, v ? "1" : "0"); instantListeners.forEach((cb) => cb()); }];
}

export function useSupplier(): InvoiceSupplier {
  const name = useStore((s) => s.settings.name);
  const paperwork = useStore((s) => s.paperwork);
  return useMemo(() => ({ name, profile: profileOf(paperwork) }), [name, paperwork]);
}

const parse = (v: string) => Number(v.replace(/\s/g, "").replace(",", "."));
type Row = { id: string; title: string; quantity: string; unit: string; unitPrice: string };
const toRow = (i: InvoiceItem): Row => ({ id: i.id, title: i.title, quantity: String(i.quantity), unit: i.unit ?? "", unitPrice: String(i.unitPrice) });
const rowOk = (r: Row) => Boolean(r.title.trim()) && parse(r.quantity) > 0 && Number.isFinite(parse(r.unitPrice));
const toItems = (rows: Row[]): InvoiceItem[] => rows.filter(rowOk).map((r) => ({ id: r.id, title: r.title.trim(), quantity: parse(r.quantity), ...(r.unit.trim() ? { unit: r.unit.trim() } : {}), unitPrice: parse(r.unitPrice) }));

/** Line editor; commits parsed lines on blur so half-typed numbers never reach the store. */
export function LineItems({ items, currency, onChange }: { items: InvoiceItem[]; currency: string; onChange: (items: InvoiceItem[]) => void }) {
  const t = useT();
  const locale = useLocale();
  const reduce = useReducedMotion();
  const key = JSON.stringify(items);
  const [rows, setRows] = useState(() => items.map(toRow));
  const [seen, setSeen] = useState(key);
  if (seen !== key) { setSeen(key); setRows(items.map(toRow)); }
  const money = (n: number) => formatNumber(locale, n, { style: "currency", currency, maximumFractionDigits: 2, minimumFractionDigits: n % 1 ? 2 : 0 });
  // Hold back while a saved line is invalid or the total is not positive, so a typo never deletes a line or zeroes the invoice.
  const commit = (next = rows) => {
    const out = toItems(next);
    if (next.some((r) => !rowOk(r) && (r.title.trim() || items.some((i) => i.id === r.id))) || (out.length && itemsTotal(out) <= 0)) return false;
    if (JSON.stringify(out) !== key) onChange(out);
    return true;
  };
  const edit = (id: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const total = itemsTotal(toItems(rows));
  return (
    <div className="inv-lines space-y-2" data-testid="inv-lines">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-fg-muted">{t("inv.items")}</p>
        {rows.length > 0 && <p className={cn("tabular text-sm font-semibold", total <= 0 && "text-danger")} data-testid="inv-lines-total">{money(total)}</p>}
      </div>
      <ul className="space-y-2" onKeyDown={(e) => { if (e.key === "Enter" && e.target instanceof HTMLInputElement) { e.preventDefault(); commit(); } }}>
        <AnimatePresence initial={false}>
          {rows.map((r, i) => {
            const q = parse(r.quantity), p = parse(r.unitPrice);
            return (
              <motion.li key={r.id} layout={!reduce} initial={reduce ? false : { opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={reduce ? { opacity: 0 } : { opacity: 0, x: 24, transition: { duration: 0.16 } }} transition={{ type: "spring", stiffness: 420, damping: 34 }}
                className="inv-line grid grid-cols-[minmax(0,1fr)_auto] gap-2 rounded-2xl bg-fill/60 p-2 sm:grid-cols-[minmax(0,1fr)_4.5rem_3.5rem_6.5rem_auto] sm:items-center"
                onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) commit(); }}>
                <Input aria-label={`${t("inv.item.title")} ${i + 1}`} value={r.title} onChange={(e) => edit(r.id, { title: e.target.value })} placeholder={t("inv.item.title")} maxLength={300} className="col-span-2 sm:col-span-1" />
                <div className="col-span-2 grid grid-cols-[4.5rem_3.5rem_minmax(0,1fr)] gap-2 sm:contents">
                  <Input aria-label={`${t("inv.item.qty")} ${i + 1}`} inputMode="decimal" value={r.quantity} onChange={(e) => edit(r.id, { quantity: e.target.value })} className="tabular text-right" />
                  <Input aria-label={`${t("inv.item.unit")} ${i + 1}`} value={r.unit} onChange={(e) => edit(r.id, { unit: e.target.value })} placeholder={t("inv.item.unit")} maxLength={20} />
                  <Input aria-label={`${t("inv.item.price")} ${i + 1}`} inputMode="decimal" value={r.unitPrice} onChange={(e) => edit(r.id, { unitPrice: e.target.value })} className="tabular text-right" />
                </div>
                <div className="col-span-2 flex items-center justify-between gap-2 sm:col-span-1 sm:justify-end">
                  <span className="tabular text-xs text-fg-muted sm:hidden">{q > 0 && Number.isFinite(p) ? money(itemTotal({ quantity: q, unitPrice: p })) : "—"}</span>
                  <Button isIconOnly size="sm" variant="ghost" aria-label={`${t("inv.item.remove")} ${i + 1}`} onPress={() => { const next = rows.filter((x) => x.id !== r.id); if (commit(next) || !items.some((x) => x.id === r.id)) setRows(next); else toast.error(t("inv.items.positive")); }} className="size-8 min-w-0 rounded-full text-fg-subtle"><Minus /></Button>
                </div>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>
      <Button size="sm" variant="ghost" onPress={() => setRows((rs) => [...rs, { id: uid(), title: "", quantity: "1", unit: "", unitPrice: "" }])}><Plus />{t("inv.item.add")}</Button>
    </div>
  );
}

/** Fills a new invoice from a quote; internal costs stay out. */
export function OfferFill({ onFill }: { onFill: (offer: Offer, items: InvoiceItem[]) => void }) {
  const t = useT();
  const offers = useStore((s) => s.offers);
  const order = { approved: 0, sent: 1, open: 2, declined: 3 } as const;
  const usable = [...offers].filter((o) => o.status !== "declined" && (o.work.length || o.expenses.length)).sort((a, b) => order[a.status] - order[b.status] || b.updatedAt.localeCompare(a.updatedAt));
  if (!usable.length) return null;
  return (
    <InvoiceSelect label={t("inv.fromOffer")} placeholder={t("inv.fromOffer.ph")} value="" onChange={(id) => { const offer = usable.find((o) => o.id === id); if (offer) onFill(offer, itemsFromOffer(offer, uid, t("inv.discount"))); }} options={usable.map((o) => ({ id: o.id, label: `${o.title} · ${o.client}` }))} />
  );
}

function download(name: string, type: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  URL.revokeObjectURL(url);
}

/** Prints through a hidden frame so the page stays put; the print dialog saves a PDF. */
function printHtml(html: string) {
  document.getElementById("inv-print-frame")?.remove();
  const frame = Object.assign(document.createElement("iframe"), { id: "inv-print-frame", title: "invoice", srcdoc: html });
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  frame.onload = () => frame.contentWindow?.print();
  document.body.append(frame);
}

export function PaymentPanel({ invoice }: { invoice: Invoice }) {
  const t = useT();
  const locale = useLocale();
  const reduce = useReducedMotion();
  const supplier = useSupplier();
  const [instant, setInstant] = useInstantPayment();
  const iban = toIban(supplier.profile?.bankAccount);
  const qr = invoiceQr(invoice, supplier, instant);
  const code = useMemo(() => (qr ? qrPath(qr) : undefined), [qr]);
  const vs = variableSymbol(invoice.number);
  const exportPdf = () => printHtml(invoiceHtml(invoice, supplier, { locale, instant, accent: getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() }));
  const exportIsdoc = () => { download(`${invoice.number.replace(/[^\w.-]+/g, "_")}.isdoc`, "application/xml", isdocXml(invoice, supplier, invoice.client)); toast.success(t("inv.isdoc.done")); };
  return (
    <section className="inv-pay grid gap-4 rounded-3xl p-4 sm:grid-cols-[auto_minmax(0,1fr)]" data-testid="inv-pay">
      <AnimatePresence mode="popLayout" initial={false}>
        {code ? (
          <motion.div key="qr" className="inv-qr relative mx-auto size-40 overflow-hidden rounded-2xl bg-white p-2.5 shadow-sm sm:mx-0" initial={reduce ? false : { opacity: 0, scale: 0.92, filter: "blur(6px)" }} animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }} exit={{ opacity: 0, scale: 0.96 }} transition={{ type: "spring", stiffness: 260, damping: 26 }}>
            <svg role="img" aria-label={t("inv.qr")} data-testid="inv-qr" data-spayd={qr} viewBox={`0 0 ${code.size} ${code.size}`} shapeRendering="crispEdges" className="size-full"><path d={code.d} fill="#14141f" /></svg>
            {!reduce && <motion.span aria-hidden className="inv-qr-scan" initial={{ y: "-30%" }} animate={{ y: "130%" }} transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }} />}
          </motion.div>
        ) : (
          <div className="mx-auto grid size-40 place-items-center rounded-2xl border border-dashed border-hairline-strong p-4 text-center text-xs text-fg-subtle sm:mx-0">
            <span><QrCode className="mx-auto mb-1 size-6" />{invoice.paidOn ? t("inv.qr.paid") : <>{t("inv.qr.noAccount")} <Link href="/records" className="font-medium text-accent-text underline">{t("inv.qr.addAccount")}</Link></>}</span>
          </div>
        )}
      </AnimatePresence>
      <div className="min-w-0 space-y-3">
        <dl className="grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-2xl bg-fill/60 px-3 py-2">
            <dt className="text-[10px] uppercase tracking-widest text-fg-subtle">{t("inv.vs")}</dt>
            <dd className="flex items-center gap-1"><span className="tabular font-semibold" data-testid="inv-vs">{vs || "—"}</span>{vs && <Button isIconOnly size="sm" variant="ghost" aria-label={t("inv.vs.copy")} className="size-6 min-w-0" onPress={() => void navigator.clipboard?.writeText(vs).then(() => toast.success(t("inv.vs.copied")))}><Copy /></Button>}</dd>
          </div>
          <div className="col-span-2 min-w-0 rounded-2xl bg-fill/60 px-3 py-2">
            <dt className="text-[10px] uppercase tracking-widest text-fg-subtle">IBAN</dt>
            <dd className="tabular break-all text-xs font-medium">{iban?.replace(/(.{4})(?=.)/g, "$1 ") ?? "—"}</dd>
          </div>
        </dl>
        <Checkbox isSelected={instant} onChange={setInstant}><Checkbox.Content><Checkbox.Control><Checkbox.Indicator /></Checkbox.Control><Label className="flex items-center gap-1.5 text-sm"><Lightning weight="fill" className="size-4 shrink-0 text-warning" />{t("inv.instant")}</Label></Checkbox.Content></Checkbox>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onPress={exportPdf}><FilePdf />{t("inv.pdf")}</Button>
          <Button size="sm" variant="secondary" onPress={exportIsdoc} isDisabled={invoice.currency !== "CZK"} aria-describedby={invoice.currency !== "CZK" ? "inv-isdoc-czk" : undefined}><FileCode />ISDOC</Button>
          {invoice.currency !== "CZK" && <p id="inv-isdoc-czk" className="basis-full text-xs text-fg-subtle">{t("inv.isdoc.czk")}</p>}
        </div>
      </div>
    </section>
  );
}

/** Retainer periods without an invoice; generating is a deliberate tap, never a background job. */
export function RecurringCard({ today, onCreated }: { today: DayKey; onCreated: (id: string) => void }) {
  const t = useT();
  const locale = useLocale();
  const contracts = useStore((s) => s.contracts);
  const invoices = useStore((s) => s.invoices);
  const people = useStore((s) => s.people);
  const due = useMemo(() => dueRetainers(contracts, invoices, today), [contracts, invoices, today]);
  if (!due.length) return null;
  const money = (minor: number, currency: string) => formatNumber(locale, minor / 100, { style: "currency", currency, maximumFractionDigits: minor % 100 ? 2 : 0 });
  const generate = () => {
    const { addInvoice } = useStore.getState();
    let last = "";
    for (const { contract, period, next } of due) {
      const r = contract.retainer!;
      const inv = addInvoice({
        client: contractClient({ people }, contract) || contract.title, issued: period, due: addDays(period, r.terms ?? DEFAULT_TERMS),
        amount: r.amountMinor / 100, currency: contract.currency ?? "CZK",
        items: [{ id: uid(), title: `${contract.title} · ${formatShortDay(locale, period)} – ${formatShortDay(locale, addDays(next, -1))}`, quantity: 1, unitPrice: r.amountMinor / 100 }],
        recurring: { contractId: contract.id, period },
      });
      if (inv) last = inv.id;
    }
    toast.success(t("inv.recurring.done", { count: String(due.length) }));
    if (last) onCreated(last);
  };
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", stiffness: 260, damping: 28 }} className="mb-4">
      <Card data-testid="inv-recurring" className="inv-recurring">
        <CardHeader title={t("inv.recurring", { count: String(due.length) })} icon={<Repeat />} action={<Button size="sm" variant="primary" onPress={generate}><Plus />{t("inv.recurring.generate")}</Button>} />
        <ul className="flex flex-wrap gap-2">
          {due.slice(0, 6).map(({ contract, period }) => (
            <li key={`${contract.id}${period}`} className="rounded-full bg-fill px-3 py-1 text-xs"><span className="font-medium">{contract.title}</span> · {formatShortDay(locale, period)} · <span className="tabular">{money(contract.retainer!.amountMinor, contract.currency ?? "CZK")}</span> · {t(`ctr.retainer.${contract.retainer!.every}`)}</li>
          ))}
          {due.length > 6 && <li className="px-2 py-1 text-xs text-fg-subtle">+{due.length - 6}</li>}
        </ul>
      </Card>
    </motion.div>
  );
}

