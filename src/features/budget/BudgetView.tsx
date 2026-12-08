"use client";

import { ArrowDownToLine, Bank, CaretLeft, CaretRight, Gauge, PencilSimple, Plus, Trash, UploadSimple, Wallet } from "@/components/icons";
import { CategoryIcon } from "./CategoryIcon";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Page } from "@/components/shell/Page";
import { Dialog } from "@/components/ui/overlays";
import { Button, Card, CardHeader, EmptyState, Field, Input, Segmented, Select, Stat } from "@/components/ui/primitives";
import { type DateDraft } from "@/components/ui/date-fields";
import { CalendarPicker } from "@/components/ui/calendar-picker";
import { ColorPicker } from "@/features/tasks/TasksView";
import { PALETTE } from "@/lib/accents";
import { formatDayMonth, formatMonth } from "@/lib/format";
import { useToday } from "@/lib/hooks";
import { useLocale, useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import type { BudgetCategory } from "@/lib/types";
import { cn } from "@/lib/utils";
import { moneyInsights } from "@/lib/money-insights";
import { InsightsCard } from "@/features/insights/InsightsCard";
import { AccountsStrip, money, EnvelopeRow, EnvelopesHeader, RecurringOffers, RulesCard } from "./BankPanel";
import { importStatement, MAX_CATEGORIES, MAX_TRANSACTIONS, monthOf, monthProgress, shiftMonth, summarizeMonth } from "./budget";

const CURRENCIES = ["CZK", "EUR", "USD", "GBP", "PLN", "CHF"];


export function BudgetView() {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  const budget = useStore((s) => s.budget);
  const expenses = useStore((s) => s.expenses);
  const invoices = useStore((s) => s.invoices);
  const matched = useMemo(() => new Set(invoices.map((invoice) => invoice.paymentTransactionId)), [invoices]);
  const [month, setMonth] = useState(() => monthOf(today));
  const [editing, setEditing] = useState<BudgetCategory | "new" | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const summary = summarizeMonth(budget, month);
  const insights = useMemo(() => moneyInsights({ budget, expenses }, today), [budget, expenses, today]);
  const fmt = (n: number) => money(locale, budget.currency, n);
  const pace = monthProgress(month, today);
  const names = new Map(budget.categories.map((c) => [c.id, c]));

  const importFile = async (picked: File | undefined) => {
    if (!picked) return;
    const csv = await picked.text();
    const { addTransactions, backfillBankReferences } = useStore.getState();
    const { transactions, currency } = useStore.getState().budget;
    const result = importStatement(csv, transactions, new Date().toISOString(), currency);
    if (!result.recognized) return void toast.error(t("budget.importUnreadable"));
    const room = MAX_TRANSACTIONS - useStore.getState().budget.transactions.length;
    backfillBankReferences(result.backfills);
    const incoming = result.added.slice(0, Math.max(0, room));
    const added = addTransactions(incoming);
    toast.success(t("budget.imported", { count: String(added.length) }), {
      description: [incoming.some((tx) => result.possibleDuplicates.has(tx)) && t("budget.importPossibleDuplicates"), result.duplicates && t("budget.importDuplicates", { count: String(result.duplicates) }), result.skipped && t("budget.importSkipped", { count: String(result.skipped) }), result.foreign && t("budget.importForeign", { count: String(result.foreign), currency })].filter(Boolean).join(" · ") || undefined,
    });
    const latest = added.map((a) => a.date).sort().at(-1);
    if (latest) setMonth(monthOf(latest));
  };

  return (
    <Page
      title={t("nav.budget")}
      subtitle={t("budget.subtitle")}
      hideActionsOnMobile
      mobileActions={<Button isIconOnly variant="glass" aria-label={t("budget.import")} onClick={() => file.current?.click()}><UploadSimple /></Button>}
      actions={
        <>
          <Select aria-label={t("budget.currency")} value={budget.currency} onChange={(e) => useStore.getState().setBudgetCurrency(e.target.value)} className="w-24">
            {[...new Set([budget.currency, ...CURRENCIES])].map((c) => <option key={c}>{c}</option>)}
          </Select>
          <Button onClick={() => file.current?.click()}>
            <UploadSimple /> {t("budget.import")}
          </Button>
          <input ref={file} type="file" accept=".csv,text/csv" className="hidden" data-testid="budget-import" onChange={(e) => { void importFile(e.target.files?.[0]); e.target.value = ""; }} />
        </>
      }
    >
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button size="icon" variant="ghost" aria-label={t("budget.prevMonth")} onClick={() => setMonth(shiftMonth(month, -1))}><CaretLeft /></Button>
        <h2 className="min-w-36 text-center text-lg font-semibold capitalize">{formatMonth(locale, month)}</h2>
        <Button size="icon" variant="ghost" aria-label={t("budget.nextMonth")} onClick={() => setMonth(shiftMonth(month, 1))}><CaretRight /></Button>
        {month !== monthOf(today) && <Button size="sm" variant="ghost" onClick={() => setMonth(monthOf(today))}>{t("budget.thisMonth")}</Button>}
      </div>

      <AccountsStrip budget={budget} today={today} />
      <RecurringOffers budget={budget} today={today} />
      <InsightsCard insights={insights} className="mb-4" />

      <div className="compact-overview mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4" data-testid="budget-overview">
        <Card className="p-3 sm:p-4">
          <Stat icon={<Bank weight="duotone" />} label={t("budget.income")} value={fmt(summary.income)} />
          <div className="mt-3 sm:hidden"><Select aria-label={t("budget.currency")} value={budget.currency} onChange={(e) => useStore.getState().setBudgetCurrency(e.target.value)} className="w-full">
            {[...new Set([budget.currency, ...CURRENCIES])].map((c) => <option key={c}>{c}</option>)}
          </Select></div>
        </Card>
        <Card className="p-3 sm:p-4"><Stat icon={<ArrowDownToLine weight="duotone" />} label={t("budget.spent")} value={fmt(summary.spent)} sub={summary.limit ? t("budget.ofLimit", { limit: fmt(summary.limit) }) : undefined} wrapSub /></Card>
        <Card className="p-3 sm:p-4"><Stat icon={<Wallet weight="duotone" />} label={t("budget.net")} value={<span className={summary.net < 0 ? "text-danger" : undefined}>{fmt(summary.net)}</span>} /></Card>
        <Card className="p-3 sm:p-4"><Stat
          icon={<Gauge weight="duotone" />}
          label={t("budget.left")}
          value={summary.limit ? fmt(Math.max(0, summary.limit - summary.spent)) : "—"}
          sub={summary.limit && pace > 0 && pace < 1 ? t(summary.spent / summary.limit > pace ? "budget.paceAhead" : "budget.paceOk", { share: String(Math.round(pace * 100)) }) : undefined}
          wrapSub
        /></Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Card className="p-5">
          <CardHeader
            title={t("budget.categories")}
            icon={<Wallet />}
            action={budget.categories.length < MAX_CATEGORIES ? <Button size="sm" variant="ghost" onClick={() => setEditing("new")}><Plus /> {t("budget.addCategory")}</Button> : undefined}
          />
          {budget.categories.length === 0 ? (
            <EmptyState icon={<Wallet />} title={t("budget.noCategories")} hint={t("budget.noCategoriesHint")} />
          ) : (
            <>
            <EnvelopesHeader budget={budget} month={month} />
            <ul className="space-y-3" data-testid="budget-categories">
              {summary.categories.filter(({ category }) => category.income).map(({ category, total }) => (
                <li key={category.id} className="group -mx-2 rounded-xl px-2 py-1.5 transition-colors hover:bg-fill">
                  <div className="flex items-center gap-2 text-sm">
                    <CategoryIcon category={category} />
                    <span className="min-w-0 flex-1 truncate font-medium">{category.name}</span>
                    <span className="tabular-nums text-success">{fmt(total)}</span>
                    <Button size="icon" variant="ghost" className="size-7 opacity-60 group-hover:opacity-100" aria-label={t("common.edit")} onClick={() => setEditing(category)}><PencilSimple /></Button>
                  </div>
                </li>
              ))}
              {summary.categories.filter(({ category }) => !category.income).map(({ category }) => (
                <li key={category.id} className="group -mx-2 rounded-xl px-2 py-1.5 transition-colors hover:bg-fill">
                  <EnvelopeRow budget={budget} month={month} categoryId={category.id} onEdit={() => setEditing(category)} />
                </li>
              ))}
              {summary.uncategorized > 0 && (
                <li className="flex items-center gap-2 text-sm text-fg-muted">
                  <span className="size-2.5 rounded-full border border-hairline" />
                  <span className="flex-1">{t("budget.uncategorized")}</span>
                  <span className="tabular-nums">{fmt(summary.uncategorized)}</span>
                </li>
              )}
            </ul>
            </>
          )}
        </Card>

        <Card className="p-5 lg:row-span-2">
          <CardHeader icon={<Wallet />} title={t("budget.transactions")} />
          <TransactionForm month={month} today={today} />
          {summary.transactions.length === 0 ? (
            <EmptyState icon={<Wallet />} title={t("budget.empty")} hint={t("budget.emptyHint")} />
          ) : (
            <ul className="mt-3 divide-y divide-hairline" data-testid="budget-transactions">
              {summary.transactions.map((tx) => (
                <li key={tx.id} className="group grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-2 gap-y-2 rounded-lg py-3 text-sm transition-colors hover:bg-fill sm:grid-cols-[4.5rem_minmax(0,1fr)_7rem_6rem_1.75rem]">
                  <span className="whitespace-nowrap text-xs text-fg-subtle tabular-nums">{formatDayMonth(locale, tx.date)}</span>
                  <span className="col-span-2 min-w-0 sm:col-span-1">
                    <span className="block truncate" title={tx.description}>{tx.description || "—"}</span>
                    {matched.has(tx.id) && <span className="block text-xs text-fg-muted">{t("close.payment.matched")}</span>}
                  </span>
                  <Select
                    aria-label={t("budget.category")}
                    value={tx.categoryId && names.has(tx.categoryId) ? tx.categoryId : ""}
                    onChange={(e) => useStore.getState().updateTransaction(tx.id, { categoryId: e.target.value || undefined })}
                    className="h-8 min-w-0 text-xs"
                  >
                    <option value="">{t("budget.uncategorized")}</option>
                    {budget.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </Select>
                  <span className={cn("text-right font-medium tabular-nums", tx.amount > 0 && "text-success")}>{fmt(tx.amount)}</span>
                  <Button
                    size="icon"
                    variant="ghost"
                    isDisabled={matched.has(tx.id)}
                    className="size-7 opacity-70 hover:opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100"
                    aria-label={t("common.delete")}
                    onClick={() => {
                      useStore.getState().deleteTransaction(tx.id);
                      toast(t("budget.removed"), { action: { label: t("common.undo"), onClick: () => useStore.getState().restoreTransaction(tx) } });
                    }}
                  >
                    <Trash />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <RulesCard budget={budget} />
      </div>

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)} title={t(editing === "new" ? "budget.addCategory" : "budget.editCategory")}>
        {editing !== null && <CategoryForm category={editing === "new" ? undefined : editing} onDone={() => setEditing(null)} />}
      </Dialog>
    </Page>
  );
}

function TransactionForm({ month, today }: { month: string; today: string }) {
  const t = useT();
  const categories = useStore((s) => s.budget.categories);
  const [kind, setKind] = useState<"expense" | "income">("expense");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [dateError, setDateError] = useState(false);
  const dateDraft = useRef<DateDraft>(null);
  const value = Math.abs(Number(amount.replace(",", ".")));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!(value > 0)) return;
    // A partial date draft must not fall back to today/month start.
    if (dateDraft.current && !dateDraft.current.isValid()) { setDateError(true); return; }
    const day = date || (monthOf(today) === month ? today : `${month}-01`);
    useStore.getState().addTransactions([{ date: day, amount: kind === "income" ? value : -value, description: description.trim(), ...(categoryId ? { categoryId } : {}), createdAt: new Date().toISOString() }]);
    setDescription("");
    setAmount("");
  };
  return (
    <form onSubmit={submit} className="grid grid-cols-1 gap-2 sm:grid-cols-[auto_minmax(0,1fr)_7rem]" aria-label={t("budget.addTransaction")}>
      <Segmented label={t("budget.kind")} value={kind} onChange={setKind} options={[{ value: "expense", label: t("budget.expense") }, { value: "income", label: t("budget.incomeKind") }]} />
      <Input placeholder={t("budget.description")} aria-label={t("budget.description")} value={description} onChange={(e) => setDescription(e.target.value)} />
      <Input placeholder={t("budget.amount")} aria-label={t("budget.amount")} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
      <div className="sm:col-span-1">
        <CalendarPicker aria-label={t("budget.date")} value={date} onChange={(v) => { setDate(v); setDateError(false); }} draftRef={dateDraft} className={cn(dateError && "ring-1 ring-danger rounded-lg")} />
        {dateError && <p role="alert" className="mt-1 text-xs text-danger">{t("budget.dateInvalid")}</p>}
      </div>
      <Select aria-label={t("budget.category")} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
        <option value="">{t("budget.uncategorized")}</option>
        {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </Select>
      <Button type="submit" variant="primary" disabled={!(value > 0)}><Plus /> {t("common.add")}</Button>
    </form>
  );
}

function CategoryForm({ category, onDone }: { category?: BudgetCategory; onDone: () => void }) {
  const t = useT();
  const [name, setName] = useState(category?.name ?? "");
  const [color, setColor] = useState(category?.color ?? PALETTE[0]);
  const [limit, setLimit] = useState(category?.limit ? String(category.limit) : "");
  const [income, setIncome] = useState(!!category?.income);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const parsed = Number(limit.replace(",", "."));
    useStore.getState().saveCategory({ id: category?.id, name, color, income, ...(!income && parsed > 0 ? { limit: parsed } : {}) });
    onDone();
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      <Field label={t("budget.name")}><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={income} onChange={(e) => setIncome(e.target.checked)} /> {t("budget.incomeCategory")}
      </label>
      {!income && <Field label={t("budget.monthlyLimit")}><Input inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} /></Field>}
      <ColorPicker value={color} onChange={setColor} label={t("common.color")} />
      <div className="flex justify-between gap-2">
        {category ? (
          <Button type="button" variant="danger" onClick={() => { useStore.getState().deleteCategory(category.id); onDone(); }}><Trash /> {t("common.delete")}</Button>
        ) : <span />}
        <Button type="submit" variant="primary" disabled={!name.trim()}>{t("common.save")}</Button>
      </div>
    </form>
  );
}
