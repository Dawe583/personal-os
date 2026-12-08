"use client";

import { ArrowsClockwise, Bank, FunnelSimple, Key, Plus, Repeat, Sparkle, Trash, X } from "@/components/icons";
import { motion } from "motion/react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/overlays";
import { AnimatedNumber, Badge, Button, Card, CardHeader, EmptyState, Field, Input, ProgressBar, Select } from "@/components/ui/primitives";
import { addDays } from "@/lib/dates";
import { FIO_COOLDOWN_MS, FIO_HISTORY_DAYS, parseFioStatement, validFioToken } from "@/lib/fio";
import { fioToken, setFioToken } from "@/lib/fio-token";
import { formatDayMonth, formatNumber, formatRelativeTime } from "@/lib/format";
import { useOnline } from "@/lib/hooks";
import { useLocale, useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import type { BankAccount, Budget, DayKey, Locale } from "@/lib/types";
import { cn } from "@/lib/utils";
import { CategoryIcon } from "./CategoryIcon";
import { currentBalance, detectRecurring, envelopeMonth, MAX_ACCOUNTS, MAX_RULES, quickAssign, suggestionToSubscription } from "./engine";

export const money = (locale: Locale, currency: string, n: number) => formatNumber(locale, n, { style: "currency", currency, maximumFractionDigits: Number.isInteger(n) ? 0 : 2 });

const lastSync = new Map<string, number>();

/** Downloads the account from Fio through `/api/fio` and merges it; the token is read from this device only. */
async function syncFio(account: BankAccount, today: DayKey, t: ReturnType<typeof useT>, locale: Locale) {
  const token = fioToken(account.id);
  if (!token) return void toast.error(t("bank.noToken"));
  const wait = (lastSync.get(account.id) ?? 0) + FIO_COOLDOWN_MS - Date.now();
  if (wait > 0) return void toast.error(t("bank.cooldown", { seconds: String(Math.ceil(wait / 1000)) }));
  lastSync.set(account.id, Date.now());
  const from = account.syncedAt ? addDays(account.syncedAt.slice(0, 10), -7) : addDays(today, -FIO_HISTORY_DAYS);
  try {
    const res = await fetch("/api/fio", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, from: from < addDays(today, -FIO_HISTORY_DAYS) ? addDays(today, -FIO_HISTORY_DAYS) : from, to: today }) });
    const json: unknown = await res.json().catch(() => null);
    const statement = res.ok ? parseFioStatement(json) : undefined;
    if (!statement) {
      const error = (json as { error?: string } | null)?.error;
      return void toast.error(t(error === "token" ? "bank.badToken" : error === "cooldown" ? "bank.cooldown" : "bank.failed", { seconds: "30" }));
    }
    const added = useStore.getState().importFio(account.id, statement);
    toast.success(t("bank.synced", { count: String(added.length) }), { description: t("bank.balanceNow", { balance: money(locale, statement.account.currency, statement.account.balance) }) });
  } catch {
    toast.error(t("bank.failed"));
  }
}

export function AccountsStrip({ budget, today }: { budget: Budget; today: DayKey }) {
  const t = useT();
  const locale = useLocale();
  const online = useOnline();
  const [editing, setEditing] = useState<BankAccount | "new" | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const accounts = budget.accounts ?? [];
  const balances = accounts.map((a) => ({ account: a, balance: currentBalance(a, budget.transactions) }));
  const same = balances.every((b) => b.account.currency === budget.currency);
  const total = balances.reduce((s, b) => s + b.balance, 0);
  return (
    <section aria-label={t("bank.accounts")} className="mb-4">
      <div className="flex snap-x gap-3 overflow-x-auto pb-1 [scrollbar-width:none]" data-testid="bank-accounts">
        {accounts.length > 0 && same && (
          <Card strong className="min-w-56 shrink-0 snap-start bg-gradient-to-br from-[color-mix(in_oklab,var(--accent)_22%,transparent)] to-transparent p-4">
            <p className="flex items-center gap-1.5 text-xs font-medium text-fg-muted"><Bank className="size-3.5 text-accent-text" /> {t("bank.total")}</p>
            <p className="tabular mt-1 text-2xl font-semibold tracking-tight" data-testid="bank-total"><AnimatedNumber value={total} format={(n) => money(locale, budget.currency, Math.round(n * 100) / 100)} /></p>
            <p className="mt-0.5 text-xs text-fg-subtle">{t("bank.accountsCount", { count: String(accounts.length) })}</p>
          </Card>
        )}
        {balances.map(({ account, balance }) => (
          <div key={account.id} className="shrink-0 snap-start">
            <Card interactive className="group min-w-60 p-4" data-testid="bank-account">
              <div className="flex items-start gap-2">
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setEditing(account)} aria-label={t("bank.editAccount", { name: account.name })}>
                  <p className="flex items-center gap-1.5 truncate text-sm font-medium">{account.name}{account.provider === "fio" && <Badge className="text-[10px]">Fio</Badge>}</p>
                  <p className="tabular mt-1 text-xl font-semibold tracking-tight">{money(locale, account.currency, balance)}</p>
                  <p className="mt-0.5 truncate text-xs text-fg-subtle">{account.syncedAt ? t("bank.syncedAgo", { when: formatRelativeTime(locale, account.syncedAt) }) : t("bank.asOf", { date: formatDayMonth(locale, account.balanceOn) })}</p>
                </button>
                {account.provider === "fio" && (
                  <Button size="icon" variant="ghost" className="size-8" disabled={!online || busy === account.id} aria-label={t("bank.sync", { name: account.name })} title={online ? undefined : t("bank.offline")}
                    onClick={async () => { setBusy(account.id); await syncFio(account, today, t, locale); setBusy(null); }}>
                    <ArrowsClockwise className={cn(busy === account.id && "animate-spin")} />
                  </Button>
                )}
              </div>
            </Card>
          </div>
        ))}
        {accounts.length < MAX_ACCOUNTS && (
          <button type="button" onClick={() => setEditing("new")} className="flex min-w-48 shrink-0 snap-start items-center justify-center gap-2 rounded-2xl border border-dashed border-hairline p-4 text-sm text-fg-muted transition-colors hover:border-accent hover:text-fg">
            <Plus className="size-4" /> {t("bank.connect")}
          </button>
        )}
      </div>
      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)} title={t(editing === "new" ? "bank.connect" : "bank.account")} description={t("bank.tokenHint")}>
        {editing !== null && <AccountForm account={editing === "new" ? undefined : editing} today={today} onDone={() => setEditing(null)} />}
      </Dialog>
    </section>
  );
}

function AccountForm({ account, today, onDone }: { account?: BankAccount; today: DayKey; onDone: () => void }) {
  const t = useT();
  const locale = useLocale();
  const currency = useStore((s) => s.budget.currency);
  const [name, setName] = useState(account?.name ?? "Fio");
  const [provider, setProvider] = useState<BankAccount["provider"]>(account?.provider ?? "fio");
  const [token, setToken] = useState("");
  const [balance, setBalance] = useState(account ? String(account.balance) : "0");
  const hasToken = !!account && !!fioToken(account.id);
  const tokenOk = !token || validFioToken(token.trim());
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !tokenOk || (provider === "fio" && !token && !hasToken)) return;
    const amount = Number(balance.replace(/\s/g, "").replace(",", "."));
    const saved = useStore.getState().saveAccount({
      id: account?.id, name, provider, currency: account?.currency ?? currency,
      balance: provider === "manual" && Number.isFinite(amount) ? amount : account?.balance ?? 0,
      balanceOn: provider === "manual" ? today : account?.balanceOn ?? today,
      ...(account?.number ? { number: account.number } : {}), ...(account?.iban ? { iban: account.iban } : {}), ...(account?.syncedAt ? { syncedAt: account.syncedAt } : {}),
    });
    if (provider === "fio" && token) setFioToken(saved.id, token);
    onDone();
    if (provider === "fio" && token) await syncFio(saved, today, t, locale);
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      <Field label={t("budget.name")}><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label={t("bank.provider")}>
        <Select value={provider} onChange={(e) => setProvider(e.target.value as BankAccount["provider"])}>
          <option value="fio">Fio banka (API)</option>
          <option value="manual">{t("bank.manual")}</option>
        </Select>
      </Field>
      {provider === "fio" ? (
        <Field label={t("bank.token")}>
          <Input type="password" autoComplete="off" spellCheck={false} placeholder={hasToken ? "••••••••" : ""} value={token} onChange={(e) => setToken(e.target.value)} aria-invalid={!tokenOk} />
          <p className={cn("mt-1 flex items-center gap-1 text-xs", tokenOk ? "text-fg-subtle" : "text-danger")}><Key className="size-3" /> {t(tokenOk ? "bank.tokenLocal" : "bank.tokenInvalid")}</p>
        </Field>
      ) : (
        <Field label={t("bank.balance")}><Input inputMode="decimal" value={balance} onChange={(e) => setBalance(e.target.value)} /></Field>
      )}
      {account?.number && <p className="text-xs text-fg-subtle tabular-nums">{account.number}{account.iban ? ` · ${account.iban}` : ""}</p>}
      <div className="flex justify-between gap-2">
        {account ? (
          <Button type="button" variant="danger" onClick={() => { setFioToken(account.id, ""); useStore.getState().deleteAccount(account.id); onDone(); }}><Trash /> {t("common.delete")}</Button>
        ) : <span />}
        <Button type="submit" variant="primary" disabled={!name.trim() || !tokenOk || (provider === "fio" && !token && !hasToken)}>{t(provider === "fio" && token ? "bank.saveSync" : "common.save")}</Button>
      </div>
    </form>
  );
}

export function RecurringOffers({ budget, today }: { budget: Budget; today: DayKey }) {
  const t = useT();
  const locale = useLocale();
  const found = detectRecurring(budget, today).slice(0, 4);
  if (!found.length) return null;
  return (
    <Card className="mb-4 border-accent/30 p-4" data-testid="recurring-offers">
      <CardHeader icon={<Repeat />} title={t("bank.recurring")} />
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {found.map((s) => (
          <motion.li key={s.key} layout className="flex items-center gap-3 rounded-xl bg-fill px-3 py-2.5 text-sm">
            <Sparkle className="size-4 shrink-0 text-accent-text" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{s.name}</p>
              <p className="truncate text-xs text-fg-subtle">{t("bank.recurringLine", { amount: money(locale, budget.currency, s.amount), cycle: t(`subs.cycle.${s.cycle}`), count: String(s.count), next: formatDayMonth(locale, s.next) })}</p>
            </div>
            <Button size="sm" variant="primary" onClick={() => { useStore.getState().saveSubscription(suggestionToSubscription(s, budget.currency)); toast.success(t("bank.subscriptionAdded", { name: s.name })); }}>{t("bank.makeSubscription")}</Button>
            <Button size="icon" variant="ghost" className="size-8" aria-label={t("bank.dismiss", { name: s.name })} onClick={() => useStore.getState().dismissRecurring(s.key)}><X /></Button>
          </motion.li>
        ))}
      </ul>
    </Card>
  );
}

export function EnvelopesHeader({ budget, month }: { budget: Budget; month: string }) {
  const t = useT();
  const locale = useLocale();
  const env = envelopeMonth(budget, month);
  const fills = quickAssign(budget, month);
  return (
    <div className={cn("mb-3 flex flex-wrap items-center gap-3 rounded-xl px-3 py-2.5", env.ready < 0 ? "bg-danger/10" : "bg-[color-mix(in_oklab,var(--accent)_14%,transparent)]")} data-testid="ready-to-assign">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-fg-muted">{t(env.ready < 0 ? "bank.overAssigned" : "bank.ready")}</p>
        <p className={cn("tabular text-xl font-semibold tracking-tight", env.ready < 0 && "text-danger")}><AnimatedNumber value={env.ready} format={(n) => money(locale, budget.currency, Math.round(n * 100) / 100)} /></p>
      </div>
      {fills.length > 0 && (
        <Button size="sm" onClick={() => { for (const f of fills) useStore.getState().setAllocation(month, f.categoryId, f.amount); }}>
          <Sparkle /> {t("bank.quickAssign")}
        </Button>
      )}
    </div>
  );
}

/** One envelope: spent against what it holds, with the amount assigned this month editable in place. */
export function EnvelopeRow({ budget, month, categoryId, onEdit }: { budget: Budget; month: string; categoryId: string; onEdit: () => void }) {
  const t = useT();
  const locale = useLocale();
  const e = envelopeMonth(budget, month).envelopes.find((x) => x.category.id === categoryId);
  const [draft, setDraft] = useState<string | null>(null);
  if (!e) return null;
  const fmt = (n: number) => money(locale, budget.currency, n);
  const holds = e.carried + e.assigned;
  const unlimited = holds === 0;
  const commit = () => {
    if (draft === null) return;
    const value = Number(draft.replace(/\s/g, "").replace(",", "."));
    if (Number.isFinite(value) && value >= 0) useStore.getState().setAllocation(month, categoryId, value);
    setDraft(null);
  };
  return (
    <>
      <div className="mb-1 grid grid-cols-[32px_minmax(0,1fr)] items-center gap-x-2 gap-y-1 text-sm sm:flex sm:gap-2">
        <CategoryIcon category={e.category} />
        <button type="button" className="min-w-0 flex-1 break-words text-left font-medium sm:truncate" onClick={onEdit}>{e.category.name}</button>
        <div className="col-start-2 flex min-w-0 items-center gap-2 sm:shrink-0">
        <Input
          aria-label={t("bank.assign", { name: e.category.name })}
          inputMode="decimal"
          className="h-7 w-24 text-right text-xs tabular-nums"
          value={draft ?? (e.assigned ? String(e.assigned) : "")}
          placeholder="0"
          onChange={(ev) => setDraft(ev.target.value)}
          onBlur={commit}
          onKeyDown={(ev) => ev.key === "Enter" && (ev.currentTarget as HTMLInputElement).blur()}
        />
        <span data-testid="envelope-available" className={cn("min-w-20 rounded-full px-2 py-0.5 text-right text-xs font-semibold tabular-nums", !unlimited && e.available < 0 ? "bg-danger/15 text-danger" : !unlimited && e.available > 0 ? "bg-success/15 text-success" : "bg-fill text-fg-muted")}>{unlimited ? t("bank.noLimit") : fmt(e.available)}</span>
        </div>
      </div>
      <ProgressBar label={e.category.name} value={holds > 0 ? e.spent / holds : 0} color={!unlimited && e.available < 0 ? "var(--color-danger)" : e.category.color} />
      <p className="mt-1 text-[11px] text-fg-subtle tabular-nums">
        {unlimited ? t("bank.spentNoLimit", { spent: fmt(e.spent) }) : t("bank.spentOf", { spent: fmt(e.spent), holds: fmt(holds) })}
        {e.carried > 0 && ` · ${t("bank.carried", { amount: fmt(e.carried) })}`}
      </p>
    </>
  );
}

export function RulesCard({ budget }: { budget: Budget }) {
  const t = useT();
  const [match, setMatch] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const rules = budget.rules ?? [];
  const names = new Map(budget.categories.map((c) => [c.id, c]));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!match.trim() || !categoryId) return;
    const filed = useStore.getState().saveRule({ match, categoryId });
    toast.success(t("bank.ruleSaved", { count: String(filed) }));
    setMatch("");
  };
  return (
    <Card className="p-5" data-testid="budget-rules">
      <CardHeader icon={<FunnelSimple />} title={t("bank.rules")} />
      {budget.categories.length === 0 ? (
        <EmptyState icon={<FunnelSimple />} title={t("bank.rulesEmpty")} hint={t("bank.rulesNeedCategory")} />
      ) : (
        <>
          {rules.length < MAX_RULES && (
            <form onSubmit={submit} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2" aria-label={t("bank.addRule")}>
              <Input placeholder={t("bank.ruleMatch")} aria-label={t("bank.ruleMatch")} value={match} onChange={(e) => setMatch(e.target.value)} />
              <Select aria-label={t("budget.category")} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">{t("budget.category")}</option>
                {budget.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
              <Button type="submit" variant="primary" size="icon" aria-label={t("bank.addRule")} disabled={!match.trim() || !categoryId}><Plus /></Button>
            </form>
          )}
          {rules.length === 0 ? (
            <p className="mt-3 text-xs text-fg-subtle">{t("bank.rulesHint")}</p>
          ) : (
            <ul className="mt-3 space-y-1.5">
              {rules.map((r) => {
                const c = names.get(r.categoryId);
                return (
                  <li key={r.id} className="group flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-fill">
                    <code className="min-w-0 truncate rounded bg-fill px-1.5 py-0.5 text-xs">{r.match}</code>
                    <span className="text-fg-subtle">→</span>
                    {c && <CategoryIcon category={c} />}
                    <span className="min-w-0 flex-1 truncate">{c?.name}</span>
                    <Button size="icon" variant="ghost" className="size-7 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100" aria-label={t("common.delete")} onClick={() => useStore.getState().deleteRule(r.id)}><Trash /></Button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </Card>
  );
}
