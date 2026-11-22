"use client";

import { ChartLine, CheckCircle, DownloadSimple, MagnifyingGlass, Plus, ReceiptText, Trash, UsersThree } from "@/components/icons";
import { AnimatePresence, motion } from "motion/react";
import { useMemo, useState, useSyncExternalStore, type FormEvent } from "react";
import { toast } from "sonner";
import { Page } from "@/components/shell/Page";
import { AnimatedNumber, Button, Card, CardHeader, EmptyState, Field, Input, ProgressRing, Segmented, Select, Stagger, Textarea } from "@/components/ui/primitives";
import { addDays, diffDays } from "@/lib/dates";
import { DEFAULT_TERMS, FLAT_RATES, incomeByClient, incomeByMonth, invoiceStatus, invoiceYears, invoicesCsv, nextInvoiceNumber, outstanding, overdueInvoices, taxBase, type InvoiceStatus } from "@/lib/invoices";
import { formatMonthShort, formatNumber, formatShortDay } from "@/lib/format";
import { useToday } from "@/lib/hooks";
import { useLocale, useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import type { DayKey, ID, Invoice } from "@/lib/types";
import { cn } from "@/lib/utils";

const CURRENCIES = ["CZK", "EUR", "USD", "GBP", "PLN", "CHF"];
const STATUS_COLOR: Record<InvoiceStatus, string> = { paid: "var(--success)", open: "var(--accent)", overdue: "var(--danger)" };
const RATE_KEY = "personal-os:invoice-flat-rate";
const FILTERS = ["all", "open", "overdue", "paid"] as const;
type Filter = (typeof FILTERS)[number];

const rateListeners = new Set<() => void>();
function useFlatRate(): [number, (n: number) => void] {
  const rate = useSyncExternalStore(
    (cb) => { rateListeners.add(cb); return () => rateListeners.delete(cb); },
    () => Number(localStorage.getItem(RATE_KEY)) || 60,
    () => 60,
  );
  return [rate, (n) => { localStorage.setItem(RATE_KEY, String(n)); rateListeners.forEach((cb) => cb()); }];
}

function useMoney() {
  const locale = useLocale();
  return (n: number, currency: string, digits = 0) => formatNumber(locale, n, { style: "currency", currency, maximumFractionDigits: digits, minimumFractionDigits: digits });
}

function useDraft(value: string) {
  const [draft, setDraft] = useState(value);
  const [saved, setSaved] = useState(value);
  if (saved !== value) {
    setSaved(value);
    setDraft(value);
  }
  return [draft, setDraft] as const;
}

function StatusPill({ status }: { status: InvoiceStatus }) {
  const t = useT();
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium" style={{ color: STATUS_COLOR[status], background: `color-mix(in oklab, ${STATUS_COLOR[status]} 14%, transparent)` }}>
      <span className={cn("size-1.5 rounded-full", status === "overdue" && "animate-pulse")} style={{ background: STATUS_COLOR[status] }} />
      {t(`inv.status.${status}`)}
    </span>
  );
}

function useDueLabel() {
  const t = useT();
  const locale = useLocale();
  return (inv: Invoice, today: DayKey) => {
    if (inv.paidOn) return t("inv.paidAt", { date: formatShortDay(locale, inv.paidOn) });
    const left = diffDays(inv.due, today);
    return left < 0 ? t("inv.overdueBy", { count: String(-left) }) : left === 0 ? t("inv.dueToday") : t("inv.dueIn", { count: String(left) });
  };
}

function useTogglePaid() {
  const t = useT();
  return (inv: Invoice, today: DayKey) => {
    const { setInvoicePaid } = useStore.getState();
    if (inv.paidOn) return setInvoicePaid(inv.id);
    setInvoicePaid(inv.id, today);
    toast.success(t("inv.paid", { number: inv.number }), { action: { label: t("common.undo"), onClick: () => setInvoicePaid(inv.id) } });
  };
}

function Overview({ year, currency, today }: { year: number; currency: string; today: DayKey }) {
  const t = useT();
  const money = useMoney();
  const invoices = useStore((s) => s.invoices);
  const [rate, setRate] = useFlatRate();
  const months = incomeByMonth(invoices, year, currency);
  const income = months.reduce((a, b) => a + b, 0);
  const paidCount = invoices.filter((i) => i.paidOn?.startsWith(`${year}-`) && i.currency === currency).length;
  const open = outstanding(invoices)[currency] ?? 0;
  const late = overdueInvoices(invoices, today).filter((x) => x.invoice.currency === currency);
  const billed = income + open;
  return (
    <Stagger className="grid gap-4 md:grid-cols-3" data-testid="inv-overview">
      <Card className="relative overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute -right-10 -top-12 size-40 rounded-full bg-accent/15 blur-2xl" />
        <p className="text-xs font-medium text-fg-muted">{t("inv.income", { year: String(year) })}</p>
        <p className="tabular mt-1 text-3xl font-semibold tracking-tight"><AnimatedNumber value={income} format={(n) => money(n, currency)} /></p>
        <p className="text-xs text-fg-subtle">{t("inv.paidCount", { count: String(paidCount) })}</p>
      </Card>
      <Card className="flex items-center gap-4">
        <ProgressRing value={billed ? income / billed : 1} size={76} stroke={7} color={late.length ? "var(--danger)" : "var(--success)"} label={t("inv.unpaid")}>
          <span className="tabular text-sm font-semibold">{billed ? Math.round((income / billed) * 100) : 100}%</span>
        </ProgressRing>
        <div className="min-w-0">
          <p className="text-xs font-medium text-fg-muted">{t("inv.unpaid")}</p>
          <p className="tabular text-2xl font-semibold tracking-tight"><AnimatedNumber value={open} format={(n) => money(n, currency)} /></p>
          {late.length > 0 ? (
            <p className="truncate text-xs text-danger">{t("inv.overdueCount", { count: String(late.length) })}</p>
          ) : open === 0 && <p className="truncate text-xs">{t("inv.nothingDue")}</p>}
        </div>
      </Card>
      <Card>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-fg-muted">{t("inv.taxBase")}</p>
            <p className="tabular mt-1 text-2xl font-semibold tracking-tight"><AnimatedNumber value={taxBase(income, rate)} format={(n) => money(n, currency)} /></p>
          </div>
        </div>
        <p className="mb-2 text-xs text-fg-subtle">{t("inv.taxHint", { rate: String(rate) })}</p>
        <Segmented value={String(rate)} onChange={(v) => setRate(Number(v))} label={t("inv.flatRate")} options={FLAT_RATES.map((r) => ({ value: String(r), label: `${r} %` }))} />
      </Card>
    </Stagger>
  );
}

function Charts({ year, currency, today }: { year: number; currency: string; today: DayKey }) {
  const t = useT();
  const locale = useLocale();
  const money = useMoney();
  const invoices = useStore((s) => s.invoices);
  const months = incomeByMonth(invoices, year, currency);
  const max = Math.max(1, ...months);
  const clients = incomeByClient(invoices, year, currency).slice(0, 5);
  const top = clients[0]?.total ?? 1;
  const [hover, setHover] = useState<number>();
  const current = today.startsWith(`${year}-`) ? Number(today.slice(5, 7)) - 1 : -1;
  return (
    <div className="mt-4 grid gap-4 lg:grid-cols-[1.6fr_1fr]">
      <Card data-testid="inv-chart">
        <CardHeader title={t("inv.byMonth")} icon={<ChartLine />} action={hover !== undefined ? <span className="tabular text-xs text-fg-muted">{formatMonthShort(locale, `${year}-${String(hover + 1).padStart(2, "0")}`)} · {money(months[hover], currency)}</span> : null} />
        <div className="flex h-44 items-end gap-1.5" onMouseLeave={() => setHover(undefined)}>
          {months.map((n, i) => (
            <button key={i} type="button" className="group flex h-full flex-1 flex-col items-center justify-end gap-1.5" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} aria-label={`${formatMonthShort(locale, `${year}-${String(i + 1).padStart(2, "0")}`)}: ${money(n, currency)}`}>
              <motion.span
                className={cn("w-full rounded-t-lg", hover === i ? "bg-accent" : i === current ? "bg-accent/80" : "bg-accent/45")}
                initial={{ height: 0 }}
                animate={{ height: `${Math.max(n ? 4 : 1.5, (n / max) * 100)}%` }}
                transition={{ type: "spring", stiffness: 120, damping: 18, delay: i * 0.03 }}
              />
              <span className={cn("text-[10px] capitalize", i === current ? "font-semibold text-accent-text" : "text-fg-subtle")}>{formatMonthShort(locale, `${year}-${String(i + 1).padStart(2, "0")}`).slice(0, 3)}</span>
            </button>
          ))}
        </div>
      </Card>
      <Card data-testid="inv-clients">
        <CardHeader title={t("inv.clients")} icon={<UsersThree />} />
        {clients.length === 0 ? (
          <EmptyState icon={<ReceiptText />} title={t("inv.noIncome")} />
        ) : (
          <ul className="space-y-3">
            {clients.map((c, i) => (
              <li key={c.client}>
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="truncate font-medium">{c.client}</span>
                  <span className="tabular shrink-0 text-fg-muted">{money(c.total, currency)}</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-fill">
                  <motion.div className="h-full rounded-full bg-gradient-to-r from-accent to-accent/60" initial={{ width: 0 }} animate={{ width: `${(c.total / top) * 100}%` }} transition={{ type: "spring", stiffness: 90, damping: 20, delay: i * 0.06 }} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function NewInvoice({ today, currency, onAdded }: { today: DayKey; currency: string; onAdded: (id: ID) => void }) {
  const t = useT();
  const invoices = useStore((s) => s.invoices);
  const addInvoice = useStore((s) => s.addInvoice);
  const clients = useMemo(() => [...new Set(invoices.map((i) => i.client))].sort(), [invoices]);
  const [client, setClient] = useState("");
  const [amount, setAmount] = useState("");
  const [cur, setCur] = useState(currency);
  const [issued, setIssued] = useState(today);
  const [due, setDue] = useState(addDays(today, DEFAULT_TERMS));
  const [description, setDescription] = useState("");
  const value = Number(amount.replace(",", "."));
  const ok = client.trim() && value > 0 && issued && due;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ok) return;
    const inv = addInvoice({ client, amount: value, currency: cur, issued, due, description });
    toast.success(t("inv.created", { number: inv.number }));
    setClient("");
    setAmount("");
    setDescription("");
    onAdded(inv.id);
  };
  return (
    <motion.form initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} onSubmit={submit} className="mb-3 space-y-2 overflow-hidden">
      <p className="text-xs text-fg-subtle">{t("inv.number")}: <span className="tabular font-medium text-fg">{nextInvoiceNumber(invoices, Number(issued.slice(0, 4)) || Number(today.slice(0, 4)))}</span></p>
      <div className="grid gap-2 sm:grid-cols-[1fr_9rem_6rem]">
        <Field label={t("inv.client")}><Input value={client} onChange={(e) => setClient(e.target.value)} list="inv-clients" maxLength={200} autoFocus /></Field>
        <Field label={t("inv.amount")}><Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label={t("inv.currency")}><Select value={cur} onChange={(e) => setCur(e.target.value)}>{[...new Set([...CURRENCIES, currency])].map((c) => <option key={c}>{c}</option>)}</Select></Field>
      </div>
      <datalist id="inv-clients">{clients.map((c) => <option key={c} value={c} />)}</datalist>
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label={t("inv.issued")}><Input type="date" value={issued} onChange={(e) => { setIssued(e.target.value); if (e.target.value) setDue(addDays(e.target.value, DEFAULT_TERMS)); }} /></Field>
        <Field label={t("inv.due")}><Input type="date" value={due} min={issued} onChange={(e) => setDue(e.target.value)} /></Field>
      </div>
      <Field label={t("inv.description")}><Input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} /></Field>
      <Button type="submit" variant="primary" className="w-full" disabled={!ok}><Plus />{t("inv.create")}</Button>
    </motion.form>
  );
}

function InvoiceList({ today, currency, selected, onSelect }: { today: DayKey; currency: string; selected?: ID; onSelect: (id: ID) => void }) {
  const t = useT();
  const money = useMoney();
  const invoices = useStore((s) => s.invoices);
  const dueLabel = useDueLabel();
  const togglePaid = useTogglePaid();
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const shown = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return invoices
      .filter((i) => (filter === "all" || invoiceStatus(i, today) === filter) && (!q || [i.number, i.client, i.description].some((x) => x?.toLocaleLowerCase().includes(q))))
      .sort((a, b) => b.issued.localeCompare(a.issued) || b.number.localeCompare(a.number));
  }, [invoices, filter, query, today]);
  return (
    <Card data-testid="inv-list">
      <CardHeader title={t("inv.all")} icon={<ReceiptText />} action={<Button size="sm" variant={adding ? "ghost" : "glass"} onClick={() => setAdding((v) => !v)} aria-expanded={adding}><Plus />{t("inv.new")}</Button>} />
      <AnimatePresence>{adding && <NewInvoice today={today} currency={currency} onAdded={(id) => { setAdding(false); onSelect(id); }} />}</AnimatePresence>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-40 flex-1">
          <MagnifyingGlass className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-subtle" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("inv.search")} aria-label={t("inv.search")} className="pl-9" />
        </div>
        <Segmented value={filter} onChange={setFilter} label={t("inv.all")} options={FILTERS.map((f) => ({ value: f, label: t(`inv.filter.${f}`) }))} />
      </div>
      {invoices.length === 0 ? (
        <EmptyState icon={<ReceiptText />} title={t("inv.empty")} hint={t("inv.emptyHint")} />
      ) : shown.length === 0 ? (
        <EmptyState icon={<MagnifyingGlass />} title={t("inv.noMatch")} />
      ) : (
        <ul className="-mx-2 space-y-0.5">
          <AnimatePresence initial={false}>
            {shown.map((inv) => {
              const status = invoiceStatus(inv, today);
              return (
                <motion.li key={inv.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className={cn("flex items-center gap-2 rounded-xl px-2 py-2 transition-colors", selected === inv.id ? "bg-accent/10" : "hover:bg-fill")}>
                  <button type="button" onClick={() => onSelect(inv.id)} aria-current={selected === inv.id} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                    <span className="tabular grid h-10 w-14 shrink-0 place-items-center rounded-lg bg-fill text-[11px] font-semibold text-fg-muted">{inv.number.slice(-3)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2"><span className="truncate text-sm font-medium">{inv.client}</span><StatusPill status={status} /></span>
                      <span className="block truncate text-xs text-fg-subtle">{inv.number} · {dueLabel(inv, today)}</span>
                    </span>
                    <span className="tabular shrink-0 text-sm font-semibold">{money(inv.amount, inv.currency, inv.amount % 1 ? 2 : 0)}</span>
                  </button>
                  <motion.button type="button" whileTap={{ scale: 0.85 }} onClick={() => togglePaid(inv, today)} aria-label={`${inv.paidOn ? t("inv.markUnpaid") : t("inv.markPaid")} ${inv.number}`} title={inv.paidOn ? t("inv.markUnpaid") : t("inv.markPaid")} className={cn("grid size-8 shrink-0 place-items-center rounded-full transition-colors [&_svg]:size-5", inv.paidOn ? "text-success" : "text-fg-subtle hover:bg-fill hover:text-success")}>
                    <CheckCircle />
                  </motion.button>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}
    </Card>
  );
}

function Detail({ invoice, today, onDeleted }: { invoice: Invoice; today: DayKey; onDeleted: () => void }) {
  const t = useT();
  const money = useMoney();
  const { updateInvoice, deleteInvoice, restoreInvoice, setInvoicePaid } = useStore.getState();
  const dueLabel = useDueLabel();
  const togglePaid = useTogglePaid();
  const status = invoiceStatus(invoice, today);
  const [number, setNumber] = useDraft(invoice.number);
  const [client, setClient] = useDraft(invoice.client);
  const [amount, setAmount] = useDraft(String(invoice.amount));
  const [description, setDescription] = useDraft(invoice.description ?? "");
  const blur = (e: React.KeyboardEvent<HTMLInputElement>) => e.key === "Enter" && e.currentTarget.blur();
  const remove = () => {
    deleteInvoice(invoice.id);
    onDeleted();
    toast(t("inv.removed", { number: invoice.number }), { action: { label: t("common.undo"), onClick: () => restoreInvoice(invoice) } });
  };
  return (
    <Card strong data-testid="inv-detail">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
        <div className="relative overflow-hidden rounded-2xl p-4 text-white" style={{ background: `linear-gradient(135deg, color-mix(in oklab, ${STATUS_COLOR[status]} 85%, black), color-mix(in oklab, var(--accent) 70%, black))` }}>
          <div aria-hidden className="absolute -right-6 -top-6 size-28 rounded-full bg-white/10" />
          <p className="text-xs uppercase tracking-widest opacity-80">{invoice.number}</p>
          <h2 className="truncate text-xl font-semibold">{invoice.client}</h2>
          <p className="tabular mt-2 text-3xl font-semibold tracking-tight">{money(invoice.amount, invoice.currency, invoice.amount % 1 ? 2 : 0)}</p>
          <p className="mt-1 text-xs opacity-90">{dueLabel(invoice, today)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant={invoice.paidOn ? "glass" : "primary"} onClick={() => togglePaid(invoice, today)}><CheckCircle />{invoice.paidOn ? t("inv.markUnpaid") : t("inv.markPaid")}</Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("inv.number")}><Input value={number} onChange={(e) => setNumber(e.target.value)} onBlur={() => number !== invoice.number && updateInvoice(invoice.id, { number })} onKeyDown={blur} maxLength={50} /></Field>
          <Field label={t("inv.client")}><Input value={client} onChange={(e) => setClient(e.target.value)} onBlur={() => client !== invoice.client && updateInvoice(invoice.id, { client })} onKeyDown={blur} maxLength={200} /></Field>
          <Field label={t("inv.amount")}><Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} onBlur={() => { const n = Number(amount.replace(",", ".")); if (n > 0) updateInvoice(invoice.id, { amount: n }); else setAmount(String(invoice.amount)); }} onKeyDown={blur} /></Field>
          <Field label={t("inv.currency")}><Select value={invoice.currency} onChange={(e) => updateInvoice(invoice.id, { currency: e.target.value })}>{[...new Set([...CURRENCIES, invoice.currency])].map((c) => <option key={c}>{c}</option>)}</Select></Field>
          <Field label={t("inv.issued")}><Input type="date" value={invoice.issued} onChange={(e) => e.target.value && updateInvoice(invoice.id, { issued: e.target.value })} /></Field>
          <Field label={t("inv.due")}><Input type="date" value={invoice.due} min={invoice.issued} onChange={(e) => e.target.value && updateInvoice(invoice.id, { due: e.target.value })} /></Field>
          <Field label={t("inv.paidOn")}><Input type="date" value={invoice.paidOn ?? ""} onChange={(e) => setInvoicePaid(invoice.id, e.target.value || undefined)} /></Field>
        </div>
        <Field label={t("inv.description")}><Textarea value={description} onChange={(e) => setDescription(e.target.value)} onBlur={() => description !== (invoice.description ?? "") && updateInvoice(invoice.id, { description })} rows={2} maxLength={2000} /></Field>
        <div className="flex justify-end"><Button variant="ghost" className="text-danger" onClick={remove}><Trash />{t("inv.delete")}</Button></div>
      </motion.div>
    </Card>
  );
}

export function InvoicesView() {
  const t = useT();
  const today = useToday();
  const invoices = useStore((s) => s.invoices);
  const budgetCurrency = useStore((s) => s.budget.currency);
  const thisYear = Number(today.slice(0, 4));
  const years = invoiceYears(invoices, thisYear);
  const [year, setYear] = useState(thisYear);
  const [selectedId, setSelectedId] = useState<ID>();
  const [reportCurrency, setReportCurrency] = useState<string>();
  const currencies = [...new Set(invoices.map((i) => i.currency))].sort();
  const currency = reportCurrency && currencies.includes(reportCurrency)
    ? reportCurrency
    : currencies.includes(budgetCurrency) ? budgetCurrency : (currencies[0] ?? budgetCurrency);
  const selected = invoices.find((i) => i.id === selectedId) ?? overdueInvoices(invoices, today)[0]?.invoice ?? [...invoices].sort((a, b) => b.issued.localeCompare(a.issued))[0];
  const select = (id: ID) => {
    setSelectedId(id);
    if (window.matchMedia("(max-width: 1023px)").matches) requestAnimationFrame(() => document.getElementById("inv-detail")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const exportCsv = () => {
    const { csv, count } = invoicesCsv(invoices, year);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `invoices-${year}.csv` });
    a.click();
    URL.revokeObjectURL(url);
    toast.success(t("inv.exported", { count: String(count) }));
  };
  return (
    <Page
      title={t("nav.invoices")}
      subtitle={t("inv.subtitle")}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {currencies.length > 1 && (
            <Select aria-label={t("inv.reportCurrency")} value={currency} onChange={(e) => setReportCurrency(e.target.value)} className="w-24">
              {currencies.map((c) => <option key={c}>{c}</option>)}
            </Select>
          )}
          <Select aria-label={t("inv.year")} value={year} onChange={(e) => setYear(Number(e.target.value))} className="w-24">{years.map((y) => <option key={y} value={y}>{y}</option>)}</Select>
          <Button variant="glass" onClick={exportCsv}><DownloadSimple />{t("inv.export")}</Button>
        </div>
      }
    >
      <Overview year={year} currency={currency} today={today} />
      <Charts year={year} currency={currency} today={today} />
      <div className="mt-4 grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <InvoiceList today={today} currency={budgetCurrency} selected={selected?.id} onSelect={select} />
        <div id="inv-detail" className="lg:sticky lg:top-4 lg:self-start">
          {selected && <Detail key={selected.id} invoice={selected} today={today} onDeleted={() => setSelectedId(undefined)} />}
        </div>
      </div>
    </Page>
  );
}
