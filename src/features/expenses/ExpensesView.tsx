"use client";

import { Checkbox } from "@heroui/react/checkbox";
import { Label } from "@heroui/react/label";
import { Input } from "@heroui/react/input";
import { Modal } from "@heroui/react/modal";
import { strToU8, zipSync } from "fflate";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useRef, useState, type FormEvent, useId } from "react";
import { toast } from "sonner";
import { ArrowDownToLine, ChartBar, DownloadSimple, FunnelX, PiggyBank, Plus, ReceiptText, Trash, Wallet } from "@/components/icons";
import { Page } from "@/components/shell/Page";
import { AnimatedNumber, Badge, Button, Card, CardHeader, EmptyState, Field, Stat, Textarea } from "@/components/ui/primitives";

import { CalendarPicker } from "@/components/ui/calendar-picker";
import { APPLE_THEME, AppleSelect, minor, useJobFormat } from "@/features/jobs/ui";
import { getAttachment, removeAttachment } from "@/lib/attachments";
import { fileToReceipt, useReceiptScan, type ExpenseDraft } from "./useReceiptScan";
import { formatDayMonth, formatMonth, formatMonthShort, formatNumber } from "@/lib/format";
import { spring } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { EXPENSE_CATEGORIES, expenseMonths, expenseTotals, PAID_BY, quarterOf, quarterPacket, reimbursable, type Expense, type ExpenseCategory, type ExpenseReceipt, type PaidBy, type Quarter } from "@/lib/expenses";
import { plural, useLocale, useT } from "@/lib/i18n";
import { useToday } from "@/lib/hooks";
import { proposeReceiptFields, RECEIPT_REVIEW_LIMIT, type ReceiptParse } from "@/lib/receipt-parse";
import { useStore } from "@/lib/store";
import type { ID } from "@/lib/types";

const tone = (i: number) => `color-mix(in oklab, var(--accent) ${Math.max(28, 100 - i * 13)}%, var(--bg-elevated))`;
const quarterLabel = (q: Quarter) => `Q${q.quarter} ${q.year}`;

async function openReceipt(receipt: ExpenseReceipt) {
  const blob = await getAttachment(receipt.blobKey);
  if (!blob) return;
  const url = URL.createObjectURL(new Blob([blob], { type: receipt.mime }));
  window.open(url, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function removeExpenseAttachmentIfUnreferenced(blobKey: string) {
  const { expenses, documents, contracts } = useStore.getState();
  const stillReferenced = expenses.some((expense) => expense.receipt?.blobKey === blobKey)
    || documents.some((document) => document.files?.some((file) => file.blobKey === blobKey))
    || contracts.some((contract) => contract.file?.blobKey === blobKey);
  if (!stillReferenced) void removeAttachment(blobKey);
}

function ReceiptTextReview({ initial, today, currency, onApply }: {
  initial?: string; today: string; currency: string; onApply: (fields: ReceiptParse) => void;
}) {
  const t = useT();
  const fieldId = useId();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(initial ?? "");
  const [applied, setApplied] = useState(false);
  const fields = useMemo(() => open ? proposeReceiptFields(text, today) : {}, [open, text, today]);
  const unit = fields.currency ?? currency;
  const rows = [
    [t("exp.vendor"), fields.vendor],
    [t("exp.vendorIco"), fields.vendorIco],
    [t("exp.date"), fields.date],
    [t("exp.total", { currency: unit }), fields.totalMinor !== undefined ? (fields.totalMinor / 100).toFixed(2) : undefined],
    [t("exp.vat", { currency: unit }), fields.vatMinor !== undefined ? (fields.vatMinor / 100).toFixed(2) : undefined],
    [t("exp.currency"), fields.currency],
  ].filter((row): row is [string, string] => row[1] !== undefined);

  return <section className="space-y-3 rounded-xl border border-hairline bg-fill/40 p-3">
    <Button type="button" size="sm" variant="glass" aria-expanded={open} aria-controls={fieldId} onPress={() => setOpen(!open)}>{t("exp.ocr.review")}</Button>
    <div id={fieldId} hidden={!open} className="space-y-3">
      <p className="text-sm text-fg-muted">{t("exp.ocr.reviewPrivacy")}</p>
      <Field label={t("exp.ocr.text")}>
        <Textarea value={text} onChange={(event) => { setText(event.target.value); setApplied(false); }} maxLength={RECEIPT_REVIEW_LIMIT}
          autoComplete="off" spellCheck={false} autoCorrect="off" rows={4} />
      </Field>
      {rows.length ? <dl data-testid="receipt-suggestions" className="grid gap-x-3 gap-y-1 break-words rounded-lg bg-fill p-3 text-sm sm:grid-cols-2">
        {rows.map(([key, value]) => <div key={key} className="grid min-w-0 grid-cols-2 gap-2"><dt className="text-fg-muted">{key}</dt><dd className="min-w-0 font-medium">{value}</dd></div>)}
      </dl> : <p className="text-sm text-fg-muted">{t("exp.ocr.reviewEmpty")}</p>}
      <Button type="button" size="sm" variant="glass" isDisabled={!rows.length} onPress={() => { onApply(fields); setApplied(true); }}>{t("exp.ocr.apply")}</Button>
      <p role="status" className="text-xs text-fg-subtle">{applied ? t("exp.ocr.applied") : t("exp.ocr.applyHint")}</p>
    </div>
  </section>;
}

export function ExpenseDialog({ expense, prefill, onClose, onSaved }: { expense?: Expense; prefill?: ExpenseDraft; onClose: () => void; onSaved?: (expense: Expense) => void }) {
  const t = useT();
  const jobs = useStore((s) => s.jobs);
  const assets = useStore((s) => s.assets);
  const expenses = useStore((s) => s.expenses);
  const budgetCurrency = useStore((s) => s.budget.currency);
  const today = useToday();
  const [date, setDate] = useState(expense?.date ?? prefill?.date ?? today);
  const [vendor, setVendor] = useState(expense?.vendor ?? prefill?.vendor ?? "");
  const [ico, setIco] = useState(expense?.vendorIco ?? prefill?.vendorIco ?? "");
  const initialMinor = expense?.totalMinor ?? prefill?.totalMinor;
  const [total, setTotal] = useState(initialMinor !== undefined ? String(initialMinor / 100) : "");
  const [currency, setCurrency] = useState(expense?.currency ?? prefill?.currency ?? budgetCurrency);
  const initialVat = expense?.vatMinor ?? prefill?.vatMinor;
  const [vat, setVat] = useState(initialVat !== undefined ? String(initialVat / 100) : "");
  const [category, setCategory] = useState<ExpenseCategory>(expense?.category ?? prefill?.category ?? "other");
  const [paidBy, setPaidBy] = useState<PaidBy | "">(expense?.paidBy ?? "");
  const [jobId, setJobId] = useState(expense?.jobId ?? "");
  const [assetId, setAssetId] = useState(expense?.assetId ?? "");
  const [deductible, setDeductible] = useState(expense?.deductible ?? true);
  const [note, setNote] = useState(expense?.note ?? prefill?.note ?? "");
  const [receipt, setReceipt] = useState<ExpenseReceipt | undefined>(expense?.receipt ?? prefill?.receipt);
  const [attaching, setAttaching] = useState(false);
  // Blob staged in this dialog (from capture or attach); delete it if the dialog closes unsaved.
  const stagedKey = useRef<string | undefined>(prefill?.receipt?.blobKey);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => () => { if (stagedKey.current) removeExpenseAttachmentIfUnreferenced(stagedKey.current); }, []);
  const currencies = useMemo(() => [...new Set([budgetCurrency, "CZK", "EUR", "USD", ...expenses.map((e) => e.currency)])], [budgetCurrency, expenses]);
  const totalMinor = minor(total);
  const vatMinor = vat.trim() === "" ? undefined : minor(vat);
  const valid = !!date && totalMinor !== undefined && totalMinor > 0 && paidBy !== "";
  const attach = async (file: File | undefined) => {
    if (!file) return;
    setAttaching(true);
    try {
      const next = await fileToReceipt(file);
      const previousStagedKey = stagedKey.current;
      stagedKey.current = next.blobKey;
      setReceipt(next);
      if (previousStagedKey) removeExpenseAttachmentIfUnreferenced(previousStagedKey);
    } catch (err) {
      toast.error(t(err instanceof Error && err.message === "unsupported receipt type" ? "exp.receipt.unsupported" : "exp.receipt.tooLarge"));
    } finally {
      setAttaching(false);
    }
  };
  const discard = () => { if (stagedKey.current) removeExpenseAttachmentIfUnreferenced(stagedKey.current); stagedKey.current = undefined; onClose(); };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!valid || attaching) return;
    const saved = useStore.getState().saveExpense({
      id: expense?.id,
      date, vendor: vendor.trim() || undefined, vendorIco: ico.trim() || undefined, totalMinor: totalMinor!, currency,
      vatMinor, category, paidBy: paidBy as PaidBy,
      jobId: jobId || undefined, assetId: assetId || undefined,
      receipt, deductible, note: note.trim() || undefined,
    });
    if (!saved) return;
    onSaved?.(saved);
    stagedKey.current = undefined;
    if (expense?.receipt && receipt?.blobKey !== expense.receipt.blobKey) removeExpenseAttachmentIfUnreferenced(expense.receipt.blobKey);
    onClose();
  };
  const jobOptions = [{ id: "", label: t("exp.jobPlaceholder") }, ...jobs.map((j) => ({ id: j.id, label: j.title }))];
  const assetOptions = [{ id: "", label: t("exp.assetPlaceholder") }, ...assets.map((a) => ({ id: a.id, label: a.name }))];
  return <Modal.Dialog><form onSubmit={submit} className="flex min-h-0 flex-1 flex-col gap-4" data-testid="expense-dialog">
    <Modal.CloseTrigger aria-label={t("common.close")} onPress={() => discard()} />
    <Modal.Header><Modal.Icon><PiggyBank /></Modal.Icon><Modal.Heading>{expense ? t("exp.edit") : t("exp.new")}</Modal.Heading></Modal.Header>
    <Modal.Body className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,9rem)]">
        <Field label={t("exp.date")}><CalendarPicker value={date} onChange={setDate} required /></Field>
        <Field label={t("exp.vendor")}><Input value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder={t("exp.vendorPlaceholder")} maxLength={200} /></Field>
        <Field label={t("exp.vendorIco")}><Input inputMode="numeric" value={ico} onChange={(e) => setIco(e.target.value)} placeholder="12345678" maxLength={20} /></Field>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Field label={t("exp.total", { currency })}><Input inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} required /></Field>
        <Field label={t("exp.currency")}><AppleSelect label={t("exp.currency")} hideLabel value={currency} onChange={setCurrency} options={currencies} /></Field>
        <Field label={t("exp.vat", { currency })}><Input inputMode="decimal" value={vat} onChange={(e) => setVat(e.target.value)} placeholder="—" /></Field>
      </div>
      <p className="-mt-2 text-xs text-fg-subtle">{t("exp.vatHint")}</p>
      <ReceiptTextReview initial={prefill?.receiptText} today={today} currency={currency} onApply={(fields) => {
        if (fields.date !== undefined) setDate(fields.date);
        if (fields.vendor !== undefined) setVendor(fields.vendor);
        if (fields.vendorIco !== undefined) setIco(fields.vendorIco);
        if (fields.totalMinor !== undefined) setTotal(String(fields.totalMinor / 100));
        if (fields.currency !== undefined) setCurrency(fields.currency);
        if (fields.vatMinor !== undefined) setVat(String(fields.vatMinor / 100));
      }} />
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("exp.category")}><AppleSelect label={t("exp.category")} hideLabel placeholder={t("exp.categoryPlaceholder")} value={category} onChange={(v) => setCategory(v as ExpenseCategory)} options={EXPENSE_CATEGORIES.map((c) => ({ id: c, label: t(`exp.category.${c}`) }))} /></Field>
        <Field label={t("exp.paidBy")}><AppleSelect label={t("exp.paidBy")} hideLabel placeholder={t("exp.paidByPlaceholder")} value={paidBy} onChange={(v) => setPaidBy(v as PaidBy)} options={PAID_BY.map((p) => ({ id: p, label: t(`exp.paidBy.${p}`) }))} /></Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("exp.job")}><AppleSelect label={t("exp.job")} hideLabel placeholder={t("exp.jobPlaceholder")} value={jobId} onChange={setJobId} options={jobOptions} /></Field>
        <Field label={t("exp.asset")}><AppleSelect label={t("exp.asset")} hideLabel placeholder={t("exp.assetPlaceholder")} value={assetId} onChange={setAssetId} options={assetOptions} /></Field>
      </div>
      <Checkbox isSelected={deductible} onChange={setDeductible}><Checkbox.Content><Checkbox.Control><Checkbox.Indicator /></Checkbox.Control><Label>{t("exp.deductible")}</Label></Checkbox.Content></Checkbox>
      <Field label={t("exp.note")}><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("exp.notePlaceholder")} maxLength={500} /></Field>
      <div className="flex flex-wrap items-center gap-2">
        <input ref={fileRef} type="file" accept="image/*,application/pdf" capture="environment" className="hidden" onChange={(e) => { void attach(e.target.files?.[0]); e.target.value = ""; }} />
        <Button type="button" size="sm" variant="glass" onPress={() => fileRef.current?.click()}><ReceiptText />{receipt ? receipt.name : t("exp.receipt.attach")}</Button>
        {receipt && <>
          <Button type="button" size="sm" variant="glass" onPress={() => void openReceipt(receipt)}><DownloadSimple /></Button>
          <Button type="button" size="sm" variant="glass" onPress={() => {
            setReceipt(undefined);
            if (stagedKey.current) removeExpenseAttachmentIfUnreferenced(stagedKey.current);
            stagedKey.current = undefined;
          }}><Trash />{t("exp.receipt.remove")}</Button>
        </>}
      </div>
    </Modal.Body>
    <Modal.Footer className="shrink-0 flex-wrap"><Button type="button" variant="glass" onPress={discard}>{t("common.cancel")}</Button><Button type="submit" isDisabled={!valid || attaching}>{t("exp.save")}</Button></Modal.Footer>
  </form></Modal.Dialog>;
}

function QuarterCard() {
  const t = useT();
  const locale = useLocale();
  const expenses = useStore((s) => s.expenses);
  const today = useToday();
  const quarters = useMemo(() => {
    const seen = new Map<string, Quarter>();
    for (const q of [quarterOf(today), quarterOf(today, -1), ...expenses.map((e) => quarterOf(e.date))]) seen.set(`${q.year}-${q.quarter}`, q);
    return [...seen.values()].sort((a, b) => b.year - a.year || b.quarter - a.quarter);
  }, [expenses, today]);
  const [pick, setPick] = useState(quarterLabel(quarterOf(today)));
  const [busy, setBusy] = useState(false);
  const q = quarters.find((x) => quarterLabel(x) === pick) ?? quarters[0];
  const packet = useMemo(() => quarterPacket(expenses, q), [expenses, q]);
  const download = async () => {
    setBusy(true);
    try {
      const csv = "\ufeff" + packet.rows.map((r) => r.join(";")).join("\r\n") + "\r\n";
      const files: Record<string, Uint8Array> = { [`expenses-${pick.replace(" ", "-")}.csv`]: strToU8(csv) };
      for (const r of packet.receipts) {
        const blob = await getAttachment(r.blobKey);
        if (blob) files[`receipts/${r.name}`] = new Uint8Array(await blob.arrayBuffer());
      }
      const zip = zipSync(files);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([zip.buffer as ArrayBuffer], { type: "application/zip" }));
      a.download = `expenses-${pick.replace(" ", "-")}.zip`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 0);
      toast.success(plural(locale, packet.count, [t("exp.quarter.done.one", { n: packet.count }), t("exp.quarter.done.few", { n: packet.count }), t("exp.quarter.done.many", { n: packet.count })]));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card data-testid="quarter-card">
      <CardHeader icon={<ArrowDownToLine />} title={t("exp.quarter.title")} />
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-44 flex-1"><AppleSelect label={t("exp.quarter.pick")} value={pick} onChange={setPick} options={quarters.map(quarterLabel)} /></div>
        <Button variant="primary" isDisabled={busy || packet.count === 0} onPress={() => void download()}><ArrowDownToLine />{t("exp.quarter.export")}</Button>
      </div>
      {packet.count === 0 && <p className="mt-3 text-xs text-fg-subtle">{t("exp.quarter.empty", { quarter: pick })}</p>}
    </Card>
  );
}

function SpendBreakdown({ expenses, month, category, onMonth, onCategory }: { expenses: Expense[]; month: string; category: ExpenseCategory | ""; onMonth: (m: string) => void; onCategory: (c: ExpenseCategory | "") => void }) {
  const t = useT();
  const locale = useLocale();
  const fmt = useJobFormat();
  const reduce = useReducedMotion();
  const budgetCurrency = useStore((s) => s.budget.currency);
  const currency = expenses.some((e) => e.currency === budgetCurrency) ? budgetCurrency : expenses[0]?.currency;
  if (!currency) return null;
  const same = expenses.filter((e) => e.currency === currency);
  const sum = (list: Expense[]) => list.reduce((a, e) => a + e.totalMinor, 0);
  const inMonth = same.filter((e) => !month || e.date.startsWith(`${month}-`));
  const byCategory = EXPENSE_CATEGORIES.map((c) => ({ c, minor: sum(inMonth.filter((e) => e.category === c)) })).filter((x) => x.minor > 0).sort((a, b) => b.minor - a.minor);
  const total = byCategory.reduce((a, x) => a + x.minor, 0);
  const shown = category ? byCategory.find((x) => x.c === category)?.minor ?? 0 : total;
  const recent = expenseMonths(same).slice(0, 6).reverse().map((m) => ({ m, minor: sum(same.filter((e) => e.date.startsWith(`${m}-`) && (!category || e.category === category))) }));
  const peak = Math.max(1, ...recent.map((x) => x.minor));
  const money = (n: number) => fmt.money(Math.round(n), currency);
  return (
    <Card data-testid="expense-breakdown">
      <CardHeader icon={<ChartBar />} title={t("exp.breakdown")} />
      <div className="grid gap-6 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <p className="text-xs text-fg-muted">{category ? t(`exp.category.${category}`) : t("exp.filters.all")} · {month ? formatMonth(locale, month) : t("exp.filters.monthAll")}</p>
          <p className="tabular mt-1 text-3xl font-semibold tracking-tight"><AnimatedNumber value={shown} format={money} /></p>
          <div className="mt-4 flex h-3 w-full gap-[2px] overflow-hidden rounded-full bg-fill">
            {byCategory.map(({ c, minor: m }, i) => (
              <motion.button key={c} type="button" tabIndex={-1} aria-hidden title={`${t(`exp.category.${c}`)} · ${money(m)}`} onClick={() => onCategory(category === c ? "" : c)}
                initial={reduce ? false : { width: 0 }} animate={{ width: `${(m / total) * 100}%`, opacity: category && category !== c ? 0.3 : 1 }}
                transition={reduce ? { duration: 0 } : { ...spring.gentle, delay: Math.min(i * 0.04, 0.3) }}
                className="h-full min-w-[3px] first:rounded-l-full last:rounded-r-full" style={{ background: tone(i) }} />
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label={t("exp.category")}>
            {byCategory.map(({ c, minor: m }, i) => {
              const active = category === c;
              return (
                <motion.button key={c} type="button" aria-pressed={active} onClick={() => onCategory(active ? "" : c)} whileTap={{ scale: 0.95 }} transition={spring.snappy}
                  className={cn("relative inline-flex items-center gap-1.5 rounded-full border border-hairline px-2.5 py-1 text-xs transition-colors", active ? "text-fg" : "text-fg-muted hover:text-fg")}>
                  {active && <motion.span layoutId="expense-category-pill" className="glass-pill absolute inset-0 rounded-full" transition={spring.indicator} />}
                  <span aria-hidden className="relative size-2 rounded-full" style={{ background: tone(i) }} />
                  <span className="relative font-medium">{t(`exp.category.${c}`)}</span>
                  <span className="tabular relative">{formatNumber(locale, m / total, { style: "percent", maximumFractionDigits: 0 })}</span>
                </motion.button>
              );
            })}
          </div>
        </div>
        {recent.length > 1 && (
          <div className="min-w-0">
            <p className="text-xs text-fg-muted">{t("exp.breakdown.months")}</p>
            <div className="mt-3 flex h-28 items-end gap-2" role="group" aria-label={t("exp.filters.month")}>
              {recent.map(({ m, minor: v }, i) => {
                const active = month === m;
                return (
                  <button key={m} type="button" aria-pressed={active} aria-label={`${formatMonth(locale, m)} · ${money(v)}`} title={money(v)} onClick={() => onMonth(active ? "" : m)} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5">
                    <motion.span className={cn("w-full rounded-lg transition-colors", active ? "bg-accent" : month ? "bg-fill-strong group-hover:bg-accent/50" : "bg-accent/45 group-hover:bg-accent/70")}
                      style={{ height: `${Math.max(6, (v / peak) * 100)}%`, originY: 1 }} initial={reduce ? false : { scaleY: 0 }} animate={{ scaleY: 1 }} transition={reduce ? { duration: 0 } : { ...spring.gentle, delay: i * 0.05 }} />
                    <span className={cn("text-[11px] tabular", active ? "font-semibold text-fg" : "text-fg-subtle")}>{formatMonthShort(locale, m)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}

export function ExpensesView() {
  const t = useT();
  const locale = useLocale();
  const fmt = useJobFormat();
  const expenses = useStore((s) => s.expenses);
  const jobs = useStore((s) => s.jobs);
  const budgetCurrency = useStore((s) => s.budget.currency);
  const [editing, setEditing] = useState<Expense | undefined>();
  const [adding, setAdding] = useState(false);
  const [prefill, setPrefill] = useState<ExpenseDraft | undefined>();
  const [month, setMonth] = useState("");
  const [category, setCategory] = useState<ExpenseCategory | "">("");
  const captureRef = useRef<HTMLInputElement>(null);
  const { scan, progress } = useReceiptScan();
  const months = expenseMonths(expenses);
  const filtered = expenses.filter((e) => (!month || e.date.startsWith(`${month}-`)) && (!category || e.category === category));
  const totals = expenseTotals(expenses, { month: month || undefined, category: category || undefined });
  const primaryTotal = totals.find((row) => row.currency === budgetCurrency) ?? totals[0];
  const totalSummary = primaryTotal ? fmt.money(primaryTotal.totalMinor, primaryTotal.currency) : fmt.money(0, budgetCurrency);
  const otherTotals = totals.filter((row) => row !== primaryTotal).map((row) => fmt.money(row.totalMinor, row.currency));
  const totalDetail = otherTotals.length ? otherTotals.join(" · ") : month || category ? t("exp.overview.filtered") : t("exp.overview.all");
  const toReimburse = reimbursable(expenses).length;
  const jobTitle = (id?: ID) => (id ? jobs.find((j) => j.id === id)?.title : undefined);
  const capture = async (file: File | undefined) => {
    if (!file || progress !== null) return;
    const found = await scan(file);
    if (found) { setPrefill(found); setAdding(true); }
  };
  const remove = (expense: Expense) => {
    useStore.getState().deleteExpense(expense.id);
    toast(t("exp.deleted"), { action: { label: t("common.undo"), onClick: () => useStore.getState().restoreExpense(expense) } });
  };
  const book = (id: ID) => { if (useStore.getState().bookExpense(id)) toast.success(t("exp.bookedToast")); };
  const dialog = (adding || editing) && (
    <Modal isOpen onOpenChange={(open) => { if (!open) { setAdding(false); setEditing(undefined); setPrefill(undefined); } }}>
      <Modal.Backdrop className={APPLE_THEME}><Modal.Container><ExpenseDialog expense={editing} prefill={prefill} onClose={() => { setAdding(false); setEditing(undefined); setPrefill(undefined); }} /></Modal.Container></Modal.Backdrop>
    </Modal>
  );
  return (
    <Page title={t("nav.expenses")} subtitle={t("exp.subtitle")} hideActionsOnMobile hideCaptureOnMobile
      mobileActions={<>
        <input ref={captureRef} type="file" accept="image/*,application/pdf" capture="environment" className="hidden" data-testid="receipt-capture" onChange={(e) => { void capture(e.target.files?.[0]); e.target.value = ""; }} />
        <Button isIconOnly variant="glass" aria-label={t("exp.capture")} isDisabled={progress !== null} onPress={() => captureRef.current?.click()}><ReceiptText /></Button>
        <Button isIconOnly variant="primary" aria-label={t("exp.new")} onPress={() => setAdding(true)}><Plus weight="bold" /></Button>
      </>}
      actions={<div className="flex flex-wrap gap-2">
        <Button variant="glass" isDisabled={progress !== null} onPress={() => captureRef.current?.click()}><ReceiptText />{progress === null ? t("exp.capture") : `${t("exp.ocr.scanning")} ${Math.round(progress * 100)}%`}</Button>
        <Button variant="primary" onPress={() => setAdding(true)}><Plus />{t("exp.new")}</Button>
      </div>}>
      <div className="space-y-6" data-testid="expenses-view">
        <div className="compact-overview grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="expenses-overview">
          <Card className="p-3 sm:p-4"><Stat icon={<PiggyBank weight="duotone" />} label={t("exp.overview.total")} value={totalSummary} sub={totalDetail} wrapSub /></Card>
          <Card className="p-3 sm:p-4"><Stat icon={<ReceiptText weight="duotone" />} label={t("exp.overview.count")} value={filtered.length} sub={month || category ? t("exp.overview.filtered") : t("exp.overview.all")} wrapSub /></Card>
          <Card className="p-3 max-sm:col-span-2 sm:p-4"><Stat icon={<Wallet weight="duotone" />} label={t("exp.overview.reimbursable")} value={toReimburse} sub={toReimburse ? t("exp.overview.reimbursableHint") : t("exp.overview.noReimbursable")} wrapSub /></Card>
        </div>
        <Card>
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-40 flex-1"><AppleSelect label={t("exp.filters.month")} value={month} onChange={setMonth} options={[{ id: "", label: t("exp.filters.monthAll") }, ...months.map((m) => ({ id: m, label: m }))]} /></div>
            <div className="min-w-40 flex-1"><AppleSelect label={t("exp.category")} value={category} onChange={(v) => setCategory(v as ExpenseCategory | "")} options={[{ id: "", label: t("exp.filters.all") }, ...EXPENSE_CATEGORIES.map((c) => ({ id: c, label: t(`exp.category.${c}`) }))]} /></div>
            {(month || category) && <Button size="sm" variant="glass" onPress={() => { setMonth(""); setCategory(""); }}><FunnelX />{t("exp.filters.clear")}</Button>}
          </div>
        </Card>
        <SpendBreakdown expenses={expenses} month={month} category={category} onMonth={setMonth} onCategory={setCategory} />
        <AnimatePresence mode="popLayout" initial={false}>
        {filtered.map((e) => (
          <Card key={e.id} interactive layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.15 } }} transition={spring.gentle} data-testid="expense-row">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <button type="button" onClick={() => setEditing(e)} aria-label={t("exp.edit")} className="min-w-0 basis-full rounded-md text-left focus-visible:outline-2 focus-visible:outline-primary sm:flex-1 sm:basis-0">
                <p className="truncate text-sm font-medium text-fg">{e.vendor ?? e.note ?? t(`exp.category.${e.category}`)}</p>
                <p className="mt-0.5 truncate text-xs text-fg-muted">{formatDayMonth(locale, e.date)} · {t(`exp.paidBy.${e.paidBy}`)}{jobTitle(e.jobId) ? ` · ${jobTitle(e.jobId)}` : ""}{e.note && e.vendor ? ` · ${e.note}` : ""}</p>
              </button>
              <Badge>{t(`exp.category.${e.category}`)}</Badge>
              {e.deductible && <Badge color="#3f9b6e">{t("exp.deductible")}</Badge>}
              {e.transactionId && <Badge color="#4f7ddc">{t("exp.booked")}</Badge>}
              <p className="shrink-0 text-sm font-semibold tabular text-fg">{fmt.money(e.totalMinor, e.currency)}</p>
              <div className="flex shrink-0 gap-1 max-sm:ml-auto">
                {e.receipt && <Button size="sm" variant="glass" aria-label={receiptName(e)} onPress={() => void openReceipt(e.receipt!)}><ReceiptText /></Button>}
                {!e.transactionId && e.currency === budgetCurrency && <Button size="sm" variant="glass" onPress={() => book(e.id)}>{t("exp.book")}</Button>}
                <Button size="sm" variant="glass" aria-label={t("exp.delete")} onPress={() => remove(e)}><Trash /></Button>
              </div>
            </div>
          </Card>
        ))}
        </AnimatePresence>
        {filtered.length === 0 && <Card><EmptyState icon={<PiggyBank />} title={expenses.length === 0 ? t("exp.empty") : t("exp.emptyFiltered")} /></Card>}
        <QuarterCard />
      </div>
      {dialog}
    </Page>
  );
}

const receiptName = (e: Expense) => e.receipt?.name ?? "";
