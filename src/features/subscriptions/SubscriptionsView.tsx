"use client";

import { ArrowSquareOut, CalendarCheck, CalendarDots, PencilSimple, Plus, Repeat, Trash } from "@/components/icons";
import { SubscriptionIcon } from "@/features/budget/CategoryIcon";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Page } from "@/components/shell/Page";
import { Dialog } from "@/components/ui/overlays";
import { Button, Card, CardHeader, EmptyState, Field, Input, Select, Stat } from "@/components/ui/primitives";

import { CalendarPicker } from "@/components/ui/calendar-picker";
import { formatDue, formatNumber } from "@/lib/format";
import { useToday } from "@/lib/hooks";
import { useLocale, useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import type { BillingCycle, DayKey, Locale, Subscription } from "@/lib/types";
import { cn } from "@/lib/utils";
import { BILLING_CYCLES, chargeTransaction, costTotals, isBooked, lastCharge, MAX_SUBSCRIPTIONS, monthlyCost, nextCharge, upcomingCharges } from "./subscriptions";

const CURRENCIES = ["CZK", "EUR", "USD", "GBP", "PLN", "CHF"];

const money = (locale: Locale, currency: string, n: number) =>
  formatNumber(locale, n, { style: "currency", currency, maximumFractionDigits: Number.isInteger(n) ? 0 : 2 });

export function SubscriptionsView() {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  const budget = useStore((s) => s.budget);
  const [editing, setEditing] = useState<Subscription | "new" | null>(null);
  const subs = [...budget.subscriptions].sort((a, b) => Number(!!a.cancelled) - Number(!!b.cancelled) || nextCharge(a, today).localeCompare(nextCharge(b, today)));
  const totals = costTotals(budget.subscriptions);
  const soon = upcomingCharges(budget.subscriptions, today, 30);
  const categories = new Map(budget.categories.map((c) => [c.id, c]));

  const book = (sub: Subscription, date: DayKey) => {
    useStore.getState().addTransactions([chargeTransaction(sub, date, new Date().toISOString())]);
    toast.success(t("subs.booked", { name: sub.name }));
  };

  return (
    <Page
      title={t("nav.subscriptions")}
      subtitle={t("subs.subtitle")}
      actions={budget.subscriptions.length < MAX_SUBSCRIPTIONS ? <Button variant="primary" onClick={() => setEditing("new")}><Plus /> {t("subs.add")}</Button> : undefined}
    >
      <Card className="mb-4 grid grid-cols-2 gap-4 p-5 sm:grid-cols-4" data-testid="subs-totals">
        {totals.length === 0 ? (
          <Stat icon={<Repeat />} label={t("subs.monthly")} value="—" />
        ) : (
          totals.flatMap((total) => [
            <Stat icon={<Repeat />} key={`${total.currency}-m`} label={t("subs.monthly")} value={money(locale, total.currency, total.monthly)} sub={t("subs.active", { count: String(total.count) })} />,
            <Stat icon={<CalendarDots />} key={`${total.currency}-y`} label={t("subs.yearly")} value={money(locale, total.currency, total.yearly)} />,
          ])
        )}
        {totals.length % 2 === 0 ? null : (
          <Stat icon={<CalendarCheck />} label={t("subs.next")} value={soon[0] ? formatDue(locale, soon[0].date, today) : "—"} sub={soon[0]?.sub.name} />
        )}
      </Card>

      <Card className="p-5">
        <CardHeader title={t("subs.all")} icon={<Repeat />} />
        {subs.length === 0 ? (
          <EmptyState icon={<Repeat />} title={t("subs.empty")} hint={t("subs.emptyHint")} />
        ) : (
          <ul className="divide-y divide-hairline" data-testid="subs-list">
            {subs.map((sub) => {
              const next = nextCharge(sub, today);
              const last = lastCharge(sub, today);
              const canBook = !sub.cancelled && last && sub.currency === budget.currency && !isBooked(sub, last, budget.transactions);
              const category = sub.categoryId ? categories.get(sub.categoryId) : undefined;
              return (
                <li key={sub.id} className={cn("group flex flex-col gap-3 py-4 text-sm sm:flex-row sm:items-center", sub.cancelled && "opacity-55")}>
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                  <SubscriptionIcon name={sub.name} />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 font-medium">
                      {category && <span className="size-2 rounded-full" style={{ background: category.color }} />}
                      <span className="truncate">{sub.name}</span>
                      {sub.url && (
                        <a href={sub.url} target="_blank" rel="noreferrer noopener" aria-label={t("subs.openSite", { name: sub.name })} className="text-fg-subtle hover:text-fg">
                          <ArrowSquareOut className="size-3.5" />
                        </a>
                      )}
                    </p>
                    <p className="text-xs text-fg-subtle">
                      {sub.cancelled ? t("subs.cancelled") : t("subs.renews", { date: formatDue(locale, next, today) })}
                      {sub.cycle !== "monthly" && !sub.cancelled ? ` · ${t("subs.perMonth", { amount: money(locale, sub.currency, Math.round(monthlyCost(sub) * 100) / 100) })}` : ""}
                    </p>
                  </div>
                  </div>
                  <div className="flex min-w-0 flex-wrap items-center justify-end gap-2 sm:flex-nowrap">
                  {canBook && (
                    <Button size="sm" variant="ghost" onClick={() => book(sub, last)}>{t("subs.book", { date: formatDue(locale, last, today) })}</Button>
                  )}
                  <span className="ml-auto min-w-0 text-right font-medium tabular-nums sm:w-28">
                    {money(locale, sub.currency, sub.amount)}
                    <span className="block text-xs font-normal text-fg-subtle">{t(`subs.cycle.${sub.cycle}`)}</span>
                  </span>
                  <Button size="icon" variant="ghost" className="size-8" aria-label={t("common.edit")} onClick={() => setEditing(sub)}><PencilSimple /></Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)} title={t(editing === "new" ? "subs.add" : "subs.edit")}>
        {editing !== null && <SubscriptionForm sub={editing === "new" ? undefined : editing} today={today} onDone={() => setEditing(null)} />}
      </Dialog>
    </Page>
  );
}

function SubscriptionForm({ sub, today, onDone }: { sub?: Subscription; today: DayKey; onDone: () => void }) {
  const t = useT();
  const { currency: budgetCurrency, categories } = useStore((s) => s.budget);
  const [name, setName] = useState(sub?.name ?? "");
  const [amount, setAmount] = useState(sub ? String(sub.amount) : "");
  const [currency, setCurrency] = useState(sub?.currency ?? budgetCurrency);
  const [cycle, setCycle] = useState<BillingCycle>(sub?.cycle ?? "monthly");
  const [next, setNext] = useState(sub?.next ?? today);
  const [categoryId, setCategoryId] = useState(sub?.categoryId ?? "");
  const [url, setUrl] = useState(sub?.url ?? "");
  const [cancelled, setCancelled] = useState(!!sub?.cancelled);
  const value = Number(amount.replace(",", "."));
  const safeUrl = /^https?:\/\//i.test(url.trim()) ? url.trim() : "";
  const valid = !!name.trim() && Number.isFinite(value) && value > 0 && /^\d{4}-\d{2}-\d{2}$/.test(next);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    useStore.getState().saveSubscription({ id: sub?.id, name, amount: value, currency, cycle, next, ...(categoryId ? { categoryId } : {}), ...(safeUrl ? { url: safeUrl } : {}), ...(cancelled ? { cancelled } : {}) });
    onDone();
  };
  const remove = () => {
    if (!sub) return;
    useStore.getState().deleteSubscription(sub.id);
    toast(t("subs.removed"), { action: { label: t("common.undo"), onClick: () => useStore.getState().restoreSubscription(sub) } });
    onDone();
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      <Field label={t("subs.name")}><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-2">
        <Field label={t("subs.amount")}><Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label={t("budget.currency")}>
          <Select value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {[...new Set([currency, budgetCurrency, ...CURRENCIES])].map((c) => <option key={c}>{c}</option>)}
          </Select>
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label={t("subs.cycle")}>
          <Select value={cycle} onChange={(e) => setCycle(e.target.value as BillingCycle)}>
            {BILLING_CYCLES.map((c) => <option key={c} value={c}>{t(`subs.cycle.${c}`)}</option>)}
          </Select>
        </Field>
        <Field label={t("subs.nextCharge")}><CalendarPicker value={next} onChange={setNext} /></Field>
      </div>
      <Field label={t("budget.category")}>
        <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          <option value="">{t("budget.uncategorized")}</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
      </Field>
      <Field label={t("subs.url")}><Input type="url" placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} /></Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={cancelled} onChange={(e) => setCancelled(e.target.checked)} /> {t("subs.isCancelled")}
      </label>
      <div className="flex justify-between gap-2">
        {sub ? <Button type="button" variant="danger" onClick={remove}><Trash /> {t("common.delete")}</Button> : <span />}
        <Button type="submit" variant="primary" disabled={!valid}>{t("common.save")}</Button>
      </div>
    </form>
  );
}
