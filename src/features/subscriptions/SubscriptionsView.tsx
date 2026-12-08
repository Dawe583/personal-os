"use client";

import { ArrowSquareOut, CalendarCheck, CalendarDots, PencilSimple, Plus, Repeat, Trash } from "@/components/icons";
import { SubscriptionIcon } from "@/features/budget/CategoryIcon";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Page } from "@/components/shell/Page";
import { Dialog } from "@/components/ui/overlays";
import { AnimatedNumber, Button, Card, CardHeader, EmptyState, Field, Input, Select, Stat } from "@/components/ui/primitives";

import { CalendarPicker } from "@/components/ui/calendar-picker";
import { formatDue, formatNumber } from "@/lib/format";
import { spring } from "@/lib/motion";
import { useToday } from "@/lib/hooks";
import { useLocale, useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import type { BillingCycle, DayKey, Locale, Subscription } from "@/lib/types";
import { cn } from "@/lib/utils";
import { BILLING_CYCLES, chargeTransaction, costTotals, isBooked, lastCharge, MAX_SUBSCRIPTIONS, monthlyCost, nextCharge, upcomingCharges } from "./subscriptions";

const CURRENCIES = ["CZK", "EUR", "USD", "GBP", "PLN", "CHF"];

const money = (locale: Locale, currency: string, n: number) =>
  formatNumber(locale, n, { style: "currency", currency, maximumFractionDigits: Number.isInteger(n) ? 0 : 2 });

const CZ_WEEKDAY_IN = ["v neděli", "v pondělí", "v úterý", "ve středu", "ve čtvrtek", "v pátek", "v sobotu"];
const EN_WEEKDAY_IN = ["on Sunday", "on Monday", "on Tuesday", "on Wednesday", "on Thursday", "on Friday", "on Saturday"];
const dueLabel = (locale: Locale, date: DayKey, today: DayKey) => {
  const diff = Math.round((new Date(`${date}T00:00:00`).getTime() - new Date(`${today}T00:00:00`).getTime()) / 86_400_000);
  if (diff > 1 && diff < 7) {
    const weekday = new Date(`${date}T00:00:00`).getDay();
    return locale === "cs" ? CZ_WEEKDAY_IN[weekday] : EN_WEEKDAY_IN[weekday];
  }
  const label = formatDue(locale, date, today);
  return /^[\p{L}]/u.test(label) ? label.charAt(0).toLocaleLowerCase(locale === "cs" ? "cs-CZ" : "en-GB") + label.slice(1) : label;
};

export function SubscriptionsView() {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  const budget = useStore((s) => s.budget);
  const [editing, setEditing] = useState<Subscription | "new" | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const reduceMotion = useReducedMotion();
  const subs = [...budget.subscriptions].sort((a, b) => Number(!!a.cancelled) - Number(!!b.cancelled) || nextCharge(a, today).localeCompare(nextCharge(b, today)));
  const totals = costTotals(budget.subscriptions);
  const soon = upcomingCharges(budget.subscriptions, today, 30);
  const categories = new Map(budget.categories.map((c) => [c.id, c]));
  const shareTotal = totals.find((x) => x.currency === budget.currency) ?? totals[0];
  const shares = shareTotal ? subs.filter((sub) => !sub.cancelled && sub.currency === shareTotal.currency).map((sub) => ({ sub, monthly: monthlyCost(sub) })).sort((a, b) => b.monthly - a.monthly) : [];
  const foreignShares = shareTotal ? subs.filter((sub) => !sub.cancelled && sub.currency !== shareTotal.currency) : [];
  const activeCount = subs.filter((sub) => !sub.cancelled).length;
  const primaryTotal = shareTotal;
  const otherTotalDetails = totals.filter((total) => total !== primaryTotal).map((total) => t("subs.overview.otherCurrency", {
    monthly: money(locale, total.currency, Math.round(total.monthly * 100) / 100),
    yearly: money(locale, total.currency, Math.round(total.yearly * 100) / 100),
  })).join(" · ");

  const book = (sub: Subscription, date: DayKey) => {
    useStore.getState().addTransactions([chargeTransaction(sub, date, new Date().toISOString())]);
    toast.success(t("subs.booked", { name: sub.name }));
  };

  return (
    <Page
      title={t("nav.subscriptions")}
      subtitle={t("subs.subtitle")}
      hideActionsOnMobile
      hideCaptureOnMobile
      mobileActions={budget.subscriptions.length < MAX_SUBSCRIPTIONS ? <Button isIconOnly variant="primary" aria-label={t("subs.add")} onClick={() => setEditing("new")}><Plus weight="bold" /></Button> : undefined}
      actions={budget.subscriptions.length < MAX_SUBSCRIPTIONS ? <Button variant="primary" onClick={() => setEditing("new")}><Plus /> {t("subs.add")}</Button> : undefined}
    >
      <div className="compact-overview mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="subs-totals">
        <Card className="p-3 sm:p-4"><Stat icon={<Repeat weight="duotone" />} label={t("subs.monthly")} value={primaryTotal ? <AnimatedNumber value={primaryTotal.monthly} format={(n) => money(locale, primaryTotal.currency, Math.round(n * 100) / 100)} /> : "—"} sub={primaryTotal ? t("subs.active", { count: String(activeCount) }) : t("subs.overview.empty")} wrapSub /></Card>
        <Card className="p-3 sm:p-4"><Stat icon={<CalendarDots weight="duotone" />} label={t("subs.yearly")} value={primaryTotal ? <AnimatedNumber value={primaryTotal.yearly} format={(n) => money(locale, primaryTotal.currency, Math.round(n * 100) / 100)} /> : "—"} sub={otherTotalDetails || t("subs.overview.yearlyHint")} wrapSub /></Card>
        <Card className="p-3 sm:p-4"><Stat icon={<CalendarCheck weight="duotone" />} label={t("subs.next")} value={soon[0] ? dueLabel(locale, soon[0].date, today) : "—"} sub={soon[0]?.sub.name ?? t("subs.overview.noUpcoming")} wrapSub /></Card>
      </div>

      {shareTotal && shares.length > 1 && (
        <Card className="mb-4 p-5" data-testid="subs-share">
          <CardHeader title={`${t("subs.share")} · ${shareTotal.currency}`} icon={<CalendarDots />} />
          <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full bg-fill" aria-hidden>
            {shares.map(({ sub, monthly }, i) => (
              <motion.button
                key={sub.id}
                type="button"
                tabIndex={-1}
                title={`${sub.name} · ${money(locale, sub.currency, Math.round(monthly * 100) / 100)}`}
                onClick={() => setEditing(sub)}
                onPointerEnter={() => setHovered(sub.id)}
                onPointerLeave={() => setHovered(null)}
                initial={reduceMotion ? false : { width: 0 }}
                animate={{ width: `${(monthly / shareTotal.monthly) * 100}%`, opacity: hovered && hovered !== sub.id ? 0.35 : 1 }}
                transition={reduceMotion ? { duration: 0 } : { ...spring.gentle, delay: Math.min(i * 0.04, 0.3) }}
                className="h-full min-w-[3px] first:rounded-l-full last:rounded-r-full"
                style={{ background: (sub.categoryId && categories.get(sub.categoryId)?.color) || `color-mix(in oklab, var(--accent) ${Math.max(30, 100 - i * 14)}%, var(--bg-elevated))` }}
              />
            ))}
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-fg-muted">
            {shares.map(({ sub, monthly }) => (
              <li key={sub.id} onPointerEnter={() => setHovered(sub.id)} onPointerLeave={() => setHovered(null)} className={cn("transition-colors", hovered === sub.id && "text-fg")}>
                <span className="font-medium">{sub.name}</span> <span className="tabular-nums">{formatNumber(locale, monthly / shareTotal.monthly, { style: "percent", maximumFractionDigits: 0 })}</span>
              </li>
            ))}
          </ul>
          {foreignShares.length > 0 && <p className="mt-2 text-xs text-fg-subtle">{t("subs.share.foreignExcluded", { names: foreignShares.map((sub) => sub.name).join(", ") })}</p>}
        </Card>
      )}

      <Card className="p-5">
        <CardHeader title={t("subs.all")} icon={<Repeat />} />
        {subs.length === 0 ? (
          <EmptyState icon={<Repeat />} title={t("subs.empty")} hint={t("subs.emptyHint")} />
        ) : (
          <ul className="relative divide-y divide-hairline" data-testid="subs-list">
            <AnimatePresence mode="popLayout" initial={false}>
            {subs.map((sub) => {
              const next = nextCharge(sub, today);
              const last = lastCharge(sub, today);
              const canBook = !sub.cancelled && last && sub.currency === budget.currency && !isBooked(sub, last, budget.transactions);
              const category = sub.categoryId ? categories.get(sub.categoryId) : undefined;
              return (
                <motion.li
                  key={sub.id}
                  layout
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: sub.cancelled ? 0.55 : 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.15 } }}
                  transition={spring.gentle}
                  onPointerEnter={() => setHovered(sub.id)}
                  onPointerLeave={() => setHovered(null)}
                  className={cn("group -mx-2 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 rounded-xl px-2 py-3.5 text-sm transition-colors sm:flex sm:items-center sm:gap-3", hovered === sub.id && "bg-fill")}
                >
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
                      {sub.cancelled ? t("subs.cancelled") : t("subs.renews", { date: dueLabel(locale, next, today) })}
                      {sub.cycle !== "monthly" && !sub.cancelled ? ` · ${t("subs.perMonth", { amount: money(locale, sub.currency, Math.round(monthlyCost(sub) * 100) / 100) })}` : ""}
                    </p>
                  </div>
                  </div>
                  <div className="flex items-start justify-end gap-1 self-start sm:w-32 sm:items-center sm:self-center">
                    <span className="min-w-0 text-right font-medium tabular-nums">
                      {money(locale, sub.currency, sub.amount)}
                      <span className="block text-xs font-normal text-fg-subtle">{t(`subs.cycle.${sub.cycle}`)}</span>
                    </span>
                    <Button size="icon" variant="ghost" className="size-7 shrink-0" aria-label={t("common.edit")} onClick={() => setEditing(sub)}><PencilSimple /></Button>
                  </div>
                  {canBook && <div className="col-span-2 flex min-w-0 flex-wrap items-center justify-end gap-2 sm:col-span-1 sm:flex-nowrap">
                    <Button size="sm" variant="ghost" onClick={() => book(sub, last)}>{t("subs.book", { date: dueLabel(locale, last, today) })}</Button>
                  </div>}
                </motion.li>
              );
            })}
            </AnimatePresence>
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
