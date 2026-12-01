"use client";

import { ArrowLeft, ChartLine, CheckCircle, DownloadSimple, MagnifyingGlass, Plus, ReceiptText, Trash, UsersThree } from "@/components/icons";
import { ClientLink } from "@/features/clients/ClientLink";
import { Button } from "@heroui/react/button";
import { Input } from "@heroui/react/input";
import { Modal } from "@heroui/react/modal";
import { Table } from "@heroui/react/table";
import { TextArea as Textarea } from "@heroui/react/textarea";
import { I18nProvider } from "react-aria-components/I18nProvider";
import { motion } from "motion/react";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { toast } from "sonner";
import { Page } from "@/components/shell/Page";
import { ShellLink } from "@/components/shell/ShellLink";
import { AnimatedNumber, Card, CardHeader, EmptyState, Field, ProgressRing, Stagger } from "@/components/ui/primitives";

import { CalendarPicker } from "@/components/ui/calendar-picker";
import { ClientPicker, INVOICE_THEME, InvoiceSegments as Segmented, InvoiceSelect } from "./controls";
import { DraftPanel } from "@/features/voice/DraftPanel";
import { LineItems, OfferFill, PaymentPanel, RecurringCard } from "./InvoiceExtras";
import "./invoices.css";
import { addDays, diffDays } from "@/lib/dates";
import { DEFAULT_TERMS, FLAT_RATES, itemsTotal, incomeByClient, incomeByMonth, invoiceStatus, invoiceYears, invoicesCsv, nextInvoiceNumber, outstanding, overdueInvoices, taxBase, type InvoiceStatus } from "@/lib/invoices";
import { formatMonthShort, formatNumber, formatShortDay } from "@/lib/format";
import { useToday } from "@/lib/hooks";
import { useLocale, useT } from "@/lib/i18n";
import { validCloseMonth } from "@/lib/monthly-close";
import { lockOn } from "@/lib/paperwork";
import { useStore } from "@/lib/store";
import type { DayKey, ID, Invoice, InvoiceItem } from "@/lib/types";
import { cn } from "@/lib/utils";

const CURRENCIES = ["CZK", "EUR", "USD", "GBP", "PLN", "CHF"];
const STATUS_COLOR: Record<InvoiceStatus, string> = { paid: "var(--success)", open: "var(--accent)", overdue: "var(--danger)" };
const STATUS_INK: Record<InvoiceStatus, string> = { paid: "var(--success-ink)", open: "var(--accent-text)", overdue: "var(--danger-ink)" };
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
    <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-medium min-[480px]:px-2 min-[480px]:text-[11px]" style={{ color: STATUS_INK[status], background: `color-mix(in oklab, ${STATUS_COLOR[status]} 14%, transparent)` }}>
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
    <Stagger className="invoice-overview compact-overview grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4" data-testid="inv-overview">
      <Card className="relative overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute -right-10 -top-12 size-40 rounded-full bg-accent/15 blur-2xl" />
        <p className="text-xs font-medium text-fg-muted">{t("inv.income", { year: String(year) })}</p>
        <p className="overview-amount tabular mt-1 text-base font-semibold tracking-tight wrap-anywhere min-[360px]:text-xl sm:text-2xl xl:text-3xl"><AnimatedNumber value={income} format={(n) => money(n, currency)} /></p>
        <p className="text-xs text-fg-subtle">{t("inv.paidCount", { count: String(paidCount) })}</p>
      </Card>
      <Card className="flex items-center gap-4">
        <ProgressRing className="hidden xl:grid" value={billed ? income / billed : 1} size={76} stroke={7} color={late.length ? "var(--danger)" : "var(--success)"} label={t("inv.unpaid")}>
          <span className="tabular text-sm font-semibold">{billed ? Math.round((income / billed) * 100) : 100}%</span>
        </ProgressRing>
        <div className="min-w-0">
          <p className="text-xs font-medium text-fg-muted">{t("inv.unpaid")}</p>
          <p className="overview-amount tabular text-base font-semibold tracking-tight wrap-anywhere min-[360px]:text-xl sm:text-2xl"><AnimatedNumber value={open} format={(n) => money(n, currency)} /></p>
          {late.length > 0 ? (
            <p className="truncate text-xs text-danger">{t("inv.overdueCount", { count: String(late.length) })}</p>
          ) : open === 0 && <p className="truncate text-xs">{t("inv.nothingDue")}</p>}
        </div>
      </Card>
      <Card className="col-span-2 md:col-span-1">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-fg-muted">{t("inv.taxBase")}</p>
            <p className="overview-amount tabular mt-1 text-2xl font-semibold tracking-tight wrap-anywhere"><AnimatedNumber value={taxBase(income, rate)} format={(n) => money(n, currency)} /></p>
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
    <div className="mt-4 grid gap-6 lg:grid-cols-[1.6fr_1fr]">
      <Card data-testid="inv-chart">
        <CardHeader title={t("inv.byMonth")} icon={<ChartLine />} action={hover !== undefined ? <span className="tabular text-xs text-fg-muted">{formatMonthShort(locale, `${year}-${String(hover + 1).padStart(2, "0")}`)} · {money(months[hover], currency)}</span> : null} />
        <div className="flex h-44 items-end gap-0.5 sm:gap-1.5" onMouseLeave={() => setHover(undefined)}>
          {months.map((n, i) => (
            <button key={i} type="button" className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} aria-label={`${formatMonthShort(locale, `${year}-${String(i + 1).padStart(2, "0")}`)}: ${money(n, currency)}`}>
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

function NewInvoice({ today, currency, onAdded, onCancel }: { today: DayKey; currency: string; onAdded: (id: ID) => void; onCancel: () => void }) {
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
  const [items, setItems] = useState<InvoiceItem[]>([]);
  const value = items.length ? itemsTotal(items) : Number(amount.replace(",", "."));
  const ok = Boolean(client.trim() && Number.isFinite(value) && value > 0 && issued && due && due >= issued);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ok) return;
    const inv = addInvoice({ client, amount: value, currency: cur, issued, due, description, items });
    if (!inv) {
      toast.error(t("acct.lockedDate"));
      return;
    }
    toast.success(t("inv.created", { number: inv.number }));
    setClient("");
    setAmount("");
    setDescription("");
    setItems([]);
    onAdded(inv.id);
  };
  return (
    <Modal.Dialog>
      <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
        <Modal.CloseTrigger aria-label={t("common.close")} />
        <Modal.Header>
          <Modal.Icon><ReceiptText /></Modal.Icon>
          <Modal.Heading>{t("inv.new")}</Modal.Heading>
          <p className="text-xs text-fg-subtle">{t("inv.number")}: <span className="tabular font-medium text-fg">{nextInvoiceNumber(invoices, Number(issued.slice(0, 4)) || Number(today.slice(0, 4)))}</span></p>
        </Modal.Header>
        <Modal.Body className="space-y-4">
          <OfferFill onFill={(offer, next) => { setClient(offer.client); setCur(offer.currency); setItems(next); if (!description.trim()) setDescription(offer.title); }} />
          <ClientPicker label={t("inv.client")} value={client} onChange={setClient} clients={clients} autoFocus />
          <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-3">
            <Field label={t("inv.amount")}><Input inputMode="decimal" value={items.length ? String(value) : amount} onChange={(e) => setAmount(e.target.value)} readOnly={items.length > 0} aria-describedby={items.length ? "inv-new-sum" : undefined} /></Field>
            <InvoiceSelect label={t("inv.currency")} value={cur} onChange={setCur} options={[...new Set([...CURRENCIES, currency])]} />
          </div>
          {/* Keep platform-native date pickers in the PWA, styled with HeroUI. */}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("inv.issued")}><CalendarPicker value={issued} onChange={(v) => { setIssued(v); if (v) setDue(addDays(v, DEFAULT_TERMS)); }} /></Field>
            <Field label={t("inv.due")}><CalendarPicker value={due} min={issued} onChange={setDue} /></Field>
          </div>
          <LineItems items={items} currency={cur} onChange={setItems} />
          {items.length > 0 && <p id="inv-new-sum" className="text-xs text-fg-subtle">{t("inv.items.sum")}</p>}
          <Field label={t("inv.description")}><Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} maxLength={2000} /></Field>
        </Modal.Body>
        <Modal.Footer className="flex-wrap">
          <Button type="button" variant="tertiary" onPress={onCancel}>{t("common.cancel")}</Button>
          <Button type="submit" variant="primary" isDisabled={!ok}><Plus />{t("inv.create")}</Button>
        </Modal.Footer>
      </form>
    </Modal.Dialog>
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
  const selectRow = (id: ID) => {
    // Commit pending edits before replacing the keyed detail editor.
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.closest("#inv-detail")) active.blur();
    onSelect(id);
  };
  const shown = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return invoices
      .filter((i) => (filter === "all" || invoiceStatus(i, today) === filter) && (!q || [i.number, i.client, i.description].some((x) => x?.toLocaleLowerCase().includes(q))))
      .sort((a, b) => b.issued.localeCompare(a.issued) || b.number.localeCompare(a.number));
  }, [invoices, filter, query, today]);
  return (
    <Card data-testid="inv-list">
      <CardHeader title={t("inv.all")} icon={<ReceiptText />} action={
        <Modal isOpen={adding} onOpenChange={setAdding}>
          <Button size="sm" variant="secondary"><Plus />{t("inv.new")}</Button>
          <Modal.Backdrop className={INVOICE_THEME}>
            <Modal.Container>
              <NewInvoice today={today} currency={currency} onCancel={() => setAdding(false)} onAdded={(id) => { setAdding(false); onSelect(id); }} />
            </Modal.Container>
          </Modal.Backdrop>
        </Modal>
      } />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-40 flex-1">
          <MagnifyingGlass className="pointer-events-none absolute left-3 top-1/2 z-10 size-4 -translate-y-1/2 text-fg-subtle" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("inv.search")} aria-label={t("inv.search")} className="pl-9" />
        </div>
        <Segmented value={filter} onChange={setFilter} label={t("inv.all")} options={FILTERS.map((f) => ({ value: f, label: t(`inv.filter.${f}`) }))} />
      </div>
      {invoices.length === 0 ? (
        <EmptyState icon={<ReceiptText />} title={t("inv.empty")} hint={t("inv.emptyHint")} />
      ) : shown.length === 0 ? (
        <EmptyState icon={<MagnifyingGlass />} title={t("inv.noMatch")} />
      ) : (
        <Table variant="secondary">
          <Table.ScrollContainer onKeyDownCapture={(event) => {
            // React Aria row actions use Enter; preserve Space activation too,
            // without intercepting keys on nested payment buttons.
            const target = event.target;
            if (event.key !== " " || !(target instanceof HTMLElement) || !["row", "gridcell", "rowheader"].includes(target.getAttribute("role") ?? "")) return;
            const id = target.closest<HTMLElement>("[data-invoice-id]")?.dataset.invoiceId;
            if (id) {
              event.preventDefault();
              event.stopPropagation();
              selectRow(id);
            }
          }}>
          <Table.Content aria-label={t("inv.all")} onRowAction={(id) => selectRow(String(id))}>
            <Table.Header>
              <Table.Column isRowHeader>{t("inv.client")}</Table.Column>
              <Table.Column className="w-24 text-right sm:w-32">{t("inv.amount")}</Table.Column>
              <Table.Column className="w-10 sm:w-12"><span className="sr-only">{t("inv.markPaid")}</span></Table.Column>
            </Table.Header>
            <Table.Body>
            {shown.map((inv) => {
              const status = invoiceStatus(inv, today);
              return (
                <Table.Row key={inv.id} id={inv.id} textValue={`${inv.client} ${inv.number}`} data-invoice-id={inv.id} data-current={selected === inv.id ? "true" : undefined} className="cursor-pointer">
                  <Table.Cell>
                    {selected === inv.id && <span className="sr-only">{t("inv.current")}. </span>}
                    <span aria-current={selected === inv.id ? "true" : undefined} className="block truncate text-[13px] font-semibold" title={inv.client}>{inv.client}</span>
                    <span className="tabular mt-0.5 block truncate text-[10px] text-fg-subtle" title={inv.number}>{inv.number}</span>
                    <span className="mt-1 block"><StatusPill status={status} /></span>
                    <span className="mt-1 block text-[10px] text-fg-subtle">{dueLabel(inv, today)}</span>
                  </Table.Cell>
                  <Table.Cell className="tabular wrap-anywhere text-right text-xs font-semibold sm:text-sm">{money(inv.amount, inv.currency, inv.amount % 1 ? 2 : 0)}</Table.Cell>
                  <Table.Cell>
                    <Button isIconOnly size="sm" variant="ghost" isDisabled={!!inv.paymentTransactionId} onPress={() => togglePaid(inv, today)} aria-label={`${t(inv.paidOn ? "inv.markUnpaid" : "inv.markPaid")} ${inv.number}`} className={cn("size-8 min-w-0 rounded-full", inv.paidOn ? "text-success" : "text-fg-subtle")}><CheckCircle /></Button>
                  </Table.Cell>
                </Table.Row>
              );
            })}
            </Table.Body>
          </Table.Content>
          </Table.ScrollContainer>
        </Table>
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
  const locale = useLocale();
  const [number, setNumber] = useDraft(invoice.number);
  const [client, setClient] = useDraft(invoice.client);
  const [amount, setAmount] = useDraft(String(invoice.amount));
  const [description, setDescription] = useDraft(invoice.description ?? "");
  const matched = !!invoice.paymentTransactionId;
  const issueLocked = useStore((s) => !!lockOn(s.paperwork, invoice.issued));
  const paidLocked = useStore((s) => !!lockOn(s.paperwork, invoice.paidOn));
  const fieldsLocked = matched || issueLocked;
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
          <p className="truncate text-xs uppercase tracking-widest opacity-80" title={invoice.number}>{invoice.number}</p>
          <h2 className="truncate text-xl font-semibold"><ClientLink name={invoice.client} className="text-white">{invoice.client}</ClientLink></h2>
          <p className="tabular mt-2 text-3xl font-semibold tracking-tight">{money(invoice.amount, invoice.currency, invoice.amount % 1 ? 2 : 0)}</p>
          <p className="mt-1 text-xs opacity-90">{dueLabel(invoice, today)}{invoice.recurring && <span className="ml-2 rounded-full bg-white/20 px-2 py-0.5">{t("inv.recurring.badge")}</span>}</p>
        </div>
        {matched && <p className="text-sm text-fg-muted">
          {t("close.payment.matched")} · <ShellLink className="font-medium text-accent-text hover:underline" href={`/monthly-close?month=${invoice.paidOn?.slice(0, 7)}`}>{t("close.payment.manage")}</ShellLink>
        </p>}
        {issueLocked && <p className="text-sm text-fg-muted">{t("acct.locked")}</p>}
        <div className="flex flex-wrap gap-2">
          <Button variant={invoice.paidOn ? "secondary" : "primary"} isDisabled={fieldsLocked || paidLocked} onPress={() => togglePaid(invoice, today)}><CheckCircle />{invoice.paidOn ? t("inv.markUnpaid") : t("inv.markPaid")}</Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("inv.number")}><Input value={number} readOnly={fieldsLocked} onChange={(e) => setNumber(e.target.value)} onBlur={() => number !== invoice.number && updateInvoice(invoice.id, { number })} onKeyDown={blur} maxLength={50} /></Field>
          <Field label={t("inv.client")}><Input value={client} readOnly={issueLocked} onChange={(e) => setClient(e.target.value)} onBlur={() => client !== invoice.client && updateInvoice(invoice.id, { client })} onKeyDown={blur} maxLength={200} /></Field>
          <Field label={t("inv.amount")}><Input inputMode="decimal" readOnly={fieldsLocked || !!invoice.items?.length} title={invoice.items?.length ? t("inv.items.sum") : undefined} value={amount} onChange={(e) => setAmount(e.target.value)} onBlur={() => { const n = Number(amount.replace(",", ".")); if (n > 0) updateInvoice(invoice.id, { amount: n }); else setAmount(String(invoice.amount)); }} onKeyDown={blur} /></Field>
          <InvoiceSelect label={t("inv.currency")} isDisabled={fieldsLocked} value={invoice.currency} onChange={(currency) => updateInvoice(invoice.id, { currency })} options={[...new Set([...CURRENCIES, invoice.currency])]} />
          <Field label={t("inv.issued")}><CalendarPicker disabled={fieldsLocked} value={invoice.issued} onChange={(v) => v && updateInvoice(invoice.id, { issued: v })} /></Field>
          <Field label={t("inv.due")}><CalendarPicker disabled={issueLocked} value={invoice.due} min={invoice.issued} onChange={(v) => v && updateInvoice(invoice.id, { due: v })} /></Field>
          <Field label={t("inv.paidOn")}><CalendarPicker disabled={fieldsLocked || paidLocked} value={invoice.paidOn ?? ""} onChange={(v) => setInvoicePaid(invoice.id, v || undefined)} /></Field>
        </div>
        <fieldset className="min-w-0" disabled={fieldsLocked}>
          <LineItems items={invoice.items ?? []} currency={invoice.currency} onChange={(items) => updateInvoice(invoice.id, { items })} />
        </fieldset>
        <PaymentPanel invoice={invoice} />
        <Field label={t("inv.description")}><Textarea value={description} readOnly={issueLocked} onChange={(e) => setDescription(e.target.value)} onBlur={() => description !== (invoice.description ?? "") && updateInvoice(invoice.id, { description })} rows={2} maxLength={2000} /></Field>
        {status === "overdue" && <DraftPanel kind="invoice_reminder" subject={invoice.number} context={{ number: invoice.number, client: invoice.client, amount: money(invoice.amount, invoice.currency, invoice.amount % 1 ? 2 : 0), currency: invoice.currency, due: formatShortDay(locale, invoice.due), daysOverdue: String(Math.max(0, -diffDays(invoice.due, today))) }} />}
        <div className="flex justify-end"><Button variant="ghost" className="text-danger" isDisabled={fieldsLocked} onPress={remove}><Trash />{t("inv.delete")}</Button></div>
      </motion.div>
    </Card>
  );
}

export function InvoicesView() {
  const params = useSearchParams();
  const invoiceId = params.get("invoice") ?? undefined;
  const closeMonth = params.get("close");
  return <InvoiceWorkspace key={invoiceId} invoiceId={invoiceId} closeMonth={validCloseMonth(closeMonth) ? closeMonth : undefined} />;
}

function InvoiceWorkspace({ invoiceId, closeMonth }: { invoiceId?: string; closeMonth?: string }) {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  const invoices = useStore((s) => s.invoices);
  const budgetCurrency = useStore((s) => s.budget.currency);
  const thisYear = Number(today.slice(0, 4));
  const years = invoiceYears(invoices, thisYear);
  const [year, setYear] = useState(thisYear);
  const [selectedId, setSelectedId] = useState<ID | undefined>(invoiceId);
  const [reportCurrency, setReportCurrency] = useState<string>();
  const currencies = [...new Set(invoices.map((i) => i.currency))].sort();
  const currency = reportCurrency && currencies.includes(reportCurrency)
    ? reportCurrency
    : currencies.includes(budgetCurrency) ? budgetCurrency : (currencies[0] ?? budgetCurrency);
  const selected = invoices.find((i) => i.id === selectedId) ?? overdueInvoices(invoices, today)[0]?.invoice ?? [...invoices].sort((a, b) => b.issued.localeCompare(a.issued))[0];
  const detail = useRef<HTMLDivElement>(null);
  const openLinkedDetail = !!invoiceId && selected?.id === invoiceId;
  useEffect(() => {
    if (!openLinkedDetail || window.location.hash !== "#inv-detail" || !window.matchMedia("(max-width: 1023px)").matches) return;
    // Client-only details can mount after Next has looked for the URL's hash target.
    const frame = requestAnimationFrame(() => detail.current?.scrollIntoView({ behavior: "instant", block: "start" }));
    return () => cancelAnimationFrame(frame);
  }, [openLinkedDetail]);
  const select = (id: ID) => {
    setSelectedId(id);
    if (window.matchMedia("(max-width: 1023px)").matches) requestAnimationFrame(() => detail.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start" }));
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
    <I18nProvider locale={locale}>
    <div className={INVOICE_THEME}>
    <Page
      title={t("nav.invoices")}
      subtitle={t("inv.subtitle")}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {currencies.length > 1 && (
            <InvoiceSelect hideLabel label={t("inv.reportCurrency")} value={currency} onChange={setReportCurrency} options={currencies} className="w-24" />
          )}
          <InvoiceSelect hideLabel label={t("inv.year")} value={String(year)} onChange={(value) => setYear(Number(value))} options={years.map(String)} className="w-24" />
          <Button variant="secondary" onPress={exportCsv}><DownloadSimple />{t("inv.export")}</Button>
        </div>
      }
    >
      <RecurringCard today={today} onCreated={select} />
      <Overview year={year} currency={currency} today={today} />
      <div className="mt-4 grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <InvoiceList today={today} currency={budgetCurrency} selected={selected?.id} onSelect={select} />
        <div id="inv-detail" ref={detail} className="min-w-0 scroll-mt-4 lg:sticky lg:top-4 lg:self-start">
          {closeMonth && <ShellLink href={`/monthly-close?month=${closeMonth}`} className="mb-2 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-accent-text hover:underline">
            <ArrowLeft aria-hidden className="size-4" />{t("close.back")}
          </ShellLink>}
          {selected && <Detail key={selected.id} invoice={selected} today={today} onDeleted={() => setSelectedId(undefined)} />}
        </div>
      </div>
      <Charts year={year} currency={currency} today={today} />
    </Page>
    </div>
    </I18nProvider>
  );
}
