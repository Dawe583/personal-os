"use client";

import { Checkbox } from "@heroui/react/checkbox";
import { Label } from "@heroui/react/label";
import { Input } from "@heroui/react/input";
import { Modal } from "@heroui/react/modal";
import { strToU8, zipSync } from "fflate";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ArrowDownToLine, DownloadSimple, FunnelX, PiggyBank, Plus, ReceiptText, Trash, Wallet } from "@/components/icons";
import { Page } from "@/components/shell/Page";
import { Badge, Button, Card, CardHeader, EmptyState, Field } from "@/components/ui/primitives";

import { CalendarPicker } from "@/components/ui/calendar-picker";
import { APPLE_THEME, AppleSelect, minor, useJobFormat } from "@/features/jobs/ui";
import { compressReceipt, getAttachment, putAttachment, removeAttachment } from "@/lib/attachments";
import { formatDayMonth } from "@/lib/format";
import { EXPENSE_CATEGORIES, expenseMonths, expenseTotals, PAID_BY, quarterOf, quarterPacket, reimbursable, type Expense, type ExpenseCategory, type ExpenseReceipt, type PaidBy, type Quarter } from "@/lib/expenses";
import { plural, useLocale, useT } from "@/lib/i18n";
import { useToday } from "@/lib/hooks";
import { useStore } from "@/lib/store";
import type { ID } from "@/lib/types";

const quarterLabel = (q: Quarter) => `Q${q.quarter} ${q.year}`;

async function openReceipt(receipt: ExpenseReceipt) {
  const blob = await getAttachment(receipt.blobKey);
  if (!blob) return;
  const url = URL.createObjectURL(new Blob([blob], { type: receipt.mime }));
  window.open(url, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function fileToReceipt(file: File): Promise<ExpenseReceipt> {
  const { blob, mime, name } = await compressReceipt(file);
  return { blobKey: await putAttachment(blob), mime, name };
}

function ExpenseDialog({ expense, prefill, onClose }: { expense?: Expense; prefill?: Partial<Expense>; onClose: () => void }) {
  const t = useT();
  const jobs = useStore((s) => s.jobs);
  const assets = useStore((s) => s.assets);
  const expenses = useStore((s) => s.expenses);
  const budgetCurrency = useStore((s) => s.budget.currency);
  const today = useToday();
  const [date, setDate] = useState(expense?.date ?? prefill?.date ?? today);
  const [vendor, setVendor] = useState(expense?.vendor ?? prefill?.vendor ?? "");
  const [total, setTotal] = useState(expense ? String(expense.totalMinor / 100) : "");
  const [currency, setCurrency] = useState(expense?.currency ?? prefill?.currency ?? budgetCurrency);
  const [vat, setVat] = useState(expense?.vatMinor !== undefined ? String(expense.vatMinor / 100) : "");
  const [category, setCategory] = useState<ExpenseCategory>(expense?.category ?? "other");
  const [paidBy, setPaidBy] = useState<PaidBy | "">(expense?.paidBy ?? "");
  const [jobId, setJobId] = useState(expense?.jobId ?? "");
  const [assetId, setAssetId] = useState(expense?.assetId ?? "");
  const [deductible, setDeductible] = useState(expense?.deductible ?? true);
  const [note, setNote] = useState(expense?.note ?? "");
  const [receipt, setReceipt] = useState<ExpenseReceipt | undefined>(expense?.receipt ?? prefill?.receipt);
  const [removedOld, setRemovedOld] = useState(false);
  const [attaching, setAttaching] = useState(false);
  // Blob staged in this dialog (from capture or attach); delete it if the dialog closes unsaved.
  const stagedKey = useRef<string | undefined>(prefill?.receipt?.blobKey);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => () => { if (stagedKey.current) void removeAttachment(stagedKey.current); }, []);
  const currencies = useMemo(() => [...new Set([budgetCurrency, "CZK", "EUR", "USD", ...expenses.map((e) => e.currency)])], [budgetCurrency, expenses]);
  const totalMinor = minor(total);
  const vatMinor = vat.trim() === "" ? undefined : minor(vat);
  const valid = !!date && totalMinor !== undefined && totalMinor > 0 && paidBy !== "";
  const attach = async (file: File | undefined) => {
    if (!file) return;
    setAttaching(true);
    try {
      const next = await fileToReceipt(file);
      stagedKey.current = next.blobKey;
      setReceipt(next);
    } catch (err) {
      toast.error(t(err instanceof Error && err.message === "unsupported receipt type" ? "exp.receipt.unsupported" : "exp.receipt.tooLarge"));
    } finally {
      setAttaching(false);
    }
  };
  const discard = () => { if (stagedKey.current) void removeAttachment(stagedKey.current); stagedKey.current = undefined; onClose(); };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!valid || attaching) return;
    const saved = useStore.getState().saveExpense({
      id: expense?.id,
      date, vendor: vendor.trim() || undefined, totalMinor: totalMinor!, currency,
      vatMinor, category, paidBy: paidBy as PaidBy,
      jobId: jobId || undefined, assetId: assetId || undefined,
      receipt, deductible, note: note.trim() || undefined,
    });
    if (!saved) return;
    stagedKey.current = undefined;
    if (removedOld && expense?.receipt) void removeAttachment(expense.receipt.blobKey);
    onClose();
  };
  const jobOptions = [{ id: "", label: t("exp.jobPlaceholder") }, ...jobs.map((j) => ({ id: j.id, label: j.title }))];
  const assetOptions = [{ id: "", label: t("exp.assetPlaceholder") }, ...assets.map((a) => ({ id: a.id, label: a.name }))];
  return <Modal.Dialog><form onSubmit={submit} className="flex min-h-0 flex-1 flex-col gap-4" data-testid="expense-dialog">
    <Modal.CloseTrigger aria-label={t("common.close")} onPress={() => discard()} />
    <Modal.Header><Modal.Icon><PiggyBank /></Modal.Icon><Modal.Heading>{expense ? t("exp.edit") : t("exp.new")}</Modal.Heading></Modal.Header>
    <Modal.Body className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("exp.date")}><CalendarPicker value={date} onChange={setDate} required /></Field>
        <Field label={t("exp.vendor")}><Input value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder={t("exp.vendorPlaceholder")} maxLength={200} /></Field>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Field label={t("exp.total", { currency })}><Input inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} required /></Field>
        <Field label={t("exp.currency")}><AppleSelect label={t("exp.currency")} hideLabel value={currency} onChange={setCurrency} options={currencies} /></Field>
        <Field label={t("exp.vat", { currency })}><Input inputMode="decimal" value={vat} onChange={(e) => setVat(e.target.value)} placeholder="—" /></Field>
      </div>
      <p className="-mt-2 text-xs text-fg-subtle">{t("exp.vatHint")}</p>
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
          <Button type="button" size="sm" variant="glass" onPress={() => { setReceipt(undefined); if (expense?.receipt) setRemovedOld(true); }}><Trash />{t("exp.receipt.remove")}</Button>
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

export function ExpensesView() {
  const t = useT();
  const locale = useLocale();
  const fmt = useJobFormat();
  const expenses = useStore((s) => s.expenses);
  const jobs = useStore((s) => s.jobs);
  const budgetCurrency = useStore((s) => s.budget.currency);
  const [editing, setEditing] = useState<Expense | undefined>();
  const [adding, setAdding] = useState(false);
  const [prefill, setPrefill] = useState<Partial<Expense> | undefined>();
  const [month, setMonth] = useState("");
  const [category, setCategory] = useState<ExpenseCategory | "">("");
  const captureRef = useRef<HTMLInputElement>(null);
  const months = expenseMonths(expenses);
  const filtered = expenses.filter((e) => (!month || e.date.startsWith(`${month}-`)) && (!category || e.category === category));
  const totals = expenseTotals(expenses, { month: month || undefined, category: category || undefined });
  const toReimburse = reimbursable(expenses).length;
  const jobTitle = (id?: ID) => (id ? jobs.find((j) => j.id === id)?.title : undefined);
  const capture = async (file: File | undefined) => {
    if (!file) return;
    try {
      setPrefill({ receipt: await fileToReceipt(file) });
      setAdding(true);
    } catch {
      toast.error(t("exp.captureFail"));
    }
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
    <Page title={t("nav.expenses")} subtitle={t("exp.subtitle")}
      actions={<div className="flex flex-wrap gap-2">
        <input ref={captureRef} type="file" accept="image/*,application/pdf" capture="environment" className="hidden" data-testid="receipt-capture" onChange={(e) => { void capture(e.target.files?.[0]); e.target.value = ""; }} />
        <Button variant="glass" onPress={() => captureRef.current?.click()}><ReceiptText />{t("exp.capture")}</Button>
        <Button variant="primary" onPress={() => setAdding(true)}><Plus />{t("exp.new")}</Button>
      </div>}>
      <div className="space-y-5" data-testid="expenses-view">
        <Card>
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-40 flex-1"><AppleSelect label={t("exp.filters.month")} value={month} onChange={setMonth} options={[{ id: "", label: t("exp.filters.monthAll") }, ...months.map((m) => ({ id: m, label: m }))]} /></div>
            <div className="min-w-40 flex-1"><AppleSelect label={t("exp.category")} value={category} onChange={(v) => setCategory(v as ExpenseCategory | "")} options={[{ id: "", label: t("exp.filters.all") }, ...EXPENSE_CATEGORIES.map((c) => ({ id: c, label: t(`exp.category.${c}`) }))]} /></div>
            {(month || category) && <Button size="sm" variant="glass" onPress={() => { setMonth(""); setCategory(""); }}><FunnelX />{t("exp.filters.clear")}</Button>}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {totals.map((row) => <Badge key={row.currency}>{fmt.money(row.totalMinor, row.currency)}{row.vatMinor !== undefined ? ` · ${t("exp.vat", { currency: row.currency })} ${fmt.money(row.vatMinor, row.currency)}` : ""} · {row.count} {plural(locale, row.count, [t("exp.count.one"), t("exp.count.few"), t("exp.count.many")])}</Badge>)}
            {totals.length === 0 && <Badge>0 {plural(locale, 0, [t("exp.count.one"), t("exp.count.few"), t("exp.count.many")])}</Badge>}
            {toReimburse > 0 && <Badge color="#e8a33d"><Wallet />{plural(locale, toReimburse, [t("exp.today.reimbursable.one", { n: toReimburse }), t("exp.today.reimbursable.few", { n: toReimburse }), t("exp.today.reimbursable.many", { n: toReimburse })])}</Badge>}
          </div>
        </Card>
        {filtered.map((e) => (
          <Card key={e.id} interactive>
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
        {filtered.length === 0 && <Card><EmptyState icon={<PiggyBank />} title={expenses.length === 0 ? t("exp.empty") : t("exp.emptyFiltered")} /></Card>}
        <QuarterCard />
      </div>
      {dialog}
    </Page>
  );
}

const receiptName = (e: Expense) => e.receipt?.name ?? "";
