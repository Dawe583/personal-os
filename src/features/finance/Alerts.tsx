"use client";

import { ArrowCounterClockwise, Bell, BellRinging, DownloadSimple, Plus, Trash, TrendDown, TrendUp } from "@/components/icons";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/overlays";
import { Button, Card, CardHeader, EmptyState, Field, Input, Segmented, Select } from "@/components/ui/primitives";
import { downloadCsv } from "@/lib/csv";
import { dayKey } from "@/lib/dates";
import { useLocale, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { formatAsOf, formatPrice } from "./format";
import type { Instrument, MarketQuote } from "./market/types";
import { displaySymbol, instrumentName, Pill } from "./parts";
import { lookupInstrument, RowButton, usePortfolioDefault } from "./Portfolio";
import { alertHit, alertsCsv, dueAlerts, MAX_ALERTS, parseAmount, type AlertDirection } from "./portfolio";
import { usePortfolio, useTriggeredCount } from "./portfolioState";
import { isFreshQuote } from "./quote-cache";

/**
 * Checks the armed alerts against every fresh set of quotes and announces the ones that crossed their target.
 * Mount it wherever quotes are polled; an alert fires once and then waits to be re-armed.
 */
export function usePriceAlertWatcher(quotes: Record<string, MarketQuote>, onOpen?: () => void) {
  const t = useT();
  const locale = useLocale();
  const alerts = usePortfolio((s) => s.alerts);
  useEffect(() => {
    if (!navigator.onLine) return;
    // Read from the store, not the render: StrictMode runs this twice and the second pass must find nothing left to fire.
    const { alerts: current, markTriggered } = usePortfolio.getState();
    const now = Date.now();
    const due = dueAlerts(current, Object.fromEntries(Object.entries(quotes).filter(([, quote]) => isFreshQuote(quote, now))));
    if (due.length === 0) return;
    markTriggered(due.map(({ alert, price }) => ({ id: alert.id, price })));
    for (const { alert, price } of due) {
      const quote = quotes[alert.symbol];
      const symbol = displaySymbol({ id: alert.symbol, assetClass: quote?.assetClass ?? "stock" });
      toast(t(`finance.alerts.fired.${alert.direction}`, { symbol, target: formatPrice(locale, alert.target) }), {
        id: `price-alert-${alert.id}`,
        icon: <BellRinging weight="fill" className="size-4 text-warning" />,
        description: t("finance.alerts.firedNow", { price: formatPrice(locale, price) }),
        duration: 8000,
        action: onOpen ? { label: t("common.show"), onClick: onOpen } : undefined,
      });
    }
  }, [quotes, alerts, t, locale, onOpen]);
}

/** Price alerts, stored on this device. They are checked while the app is open; nothing runs in the background. */
export function AlertsCard({ instruments, quotes, className }: { instruments: Instrument[]; quotes: Record<string, MarketQuote>; className?: string }) {
  const t = useT();
  const locale = useLocale();
  const alerts = usePortfolio((s) => s.alerts);
  const triggered = useTriggeredCount();
  const [adding, setAdding] = useState(false);

  // Triggered first, then the newest.
  const rows = [...alerts].sort((a, b) => Number(b.triggeredAt !== null) - Number(a.triggeredAt !== null) || (b.triggeredAt ?? b.createdAt) - (a.triggeredAt ?? a.createdAt));

  const exportCsv = () => {
    const fileName = `personal-os-alerts-${dayKey()}.csv`;
    downloadCsv(
      fileName,
      alertsCsv(rows, (symbol) => lookupInstrument(instruments, symbol, quotes[symbol])),
    );
    toast.success(t("finance.alerts.exported"), { description: fileName });
  };

  return (
    <Card id="finance-alerts" className={cn("scroll-mt-4", className)}>
      <CardHeader
        icon={triggered > 0 ? <BellRinging /> : <Bell />}
        title={
          <span className="flex items-center gap-2">
            {t("finance.alerts.title")}
            {triggered > 0 && (
              <Pill tone="warn" className="h-5 px-1.5 tracking-normal normal-case" aria-label={t("finance.alerts.triggeredCount", { count: triggered })}>
                {triggered}
              </Pill>
            )}
          </span>
        }
        action={
          <span className="flex shrink-0 items-center gap-0.5">
            {alerts.length > 0 && (
              <Button variant="ghost" size="icon-sm" onClick={exportCsv} aria-label={t("finance.alerts.exportCsv")} title={t("finance.alerts.exportCsv")}>
                <DownloadSimple />
              </Button>
            )}
            {/* A phone keeps the heading whole and shows the plus alone. */}
            <Button variant="ghost" size="sm" onClick={() => setAdding(true)} disabled={alerts.length >= MAX_ALERTS} aria-label={t("finance.alerts.add")}>
              <Plus />
              <span className="max-[480px]:hidden">{t("finance.alerts.add")}</span>
            </Button>
          </span>
        }
      />

      {alerts.length === 0 ? (
        <EmptyState
          icon={<Bell />}
          title={t("finance.alerts.empty")}
          hint={t("finance.alerts.emptyHint")}
          action={
            <Button variant="primary" size="sm" onClick={() => setAdding(true)}>
              <Plus />
              {t("finance.alerts.add")}
            </Button>
          }
          className="py-6"
        />
      ) : (
        <>
          <ul className="-mx-2 flex flex-col" aria-label={t("finance.alerts.title")}>
            {rows.map((a) => {
              const quote = quotes[a.symbol];
              const x = lookupInstrument(instruments, a.symbol, quote);
              const name = instrumentName(t, x);
              const fired = a.triggeredAt !== null;
              const Direction = a.direction === "above" ? TrendUp : TrendDown;
              return (
                <li key={a.id} className={cn("flex min-h-[60px] items-center gap-3 rounded-2xl py-2 pr-1 pl-2", fired && "bg-warning/8")}>
                  <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl", fired ? "bg-warning/16 text-warning" : "bg-fill text-fg-muted")}>{fired ? <BellRinging weight="fill" className="size-[18px]" /> : <Direction className="size-[18px]" />}</span>
                  <span className="min-w-0 flex-1">
                    {/* Wraps instead of cutting off: the target is the one thing this row must always show in full. */}
                    <span className="block text-[14.5px] leading-tight font-medium wrap-anywhere">
                      {displaySymbol(x)} <span className="font-normal text-fg-muted">{t(`finance.alerts.${a.direction}`).toLowerCase()}</span> <span className="tabular">{formatPrice(locale, a.target)}</span>
                    </span>
                    <span className="tabular mt-1 block truncate text-xs text-fg-subtle">
                      {fired
                        ? t("finance.alerts.triggeredAt", { price: formatPrice(locale, a.triggeredPrice ?? a.target), time: formatAsOf(locale, new Date(a.triggeredAt!).toISOString()) })
                        : quote
                          ? t("finance.alerts.now", { name, price: formatPrice(locale, quote.price) })
                          : name}
                    </span>
                  </span>
                  {fired ? (
                    <>
                      <Pill tone="warn" className="max-[420px]:hidden">
                        {t("finance.alerts.triggered")}
                      </Pill>
                      <RowButton label={t("finance.alerts.rearm")} onClick={() => usePortfolio.getState().rearmAlert(a.id)} className="-mr-2">
                        <ArrowCounterClockwise className="size-4" />
                      </RowButton>
                    </>
                  ) : (
                    <Pill tone="neutral" className="max-[420px]:hidden">
                      {t("finance.alerts.armed")}
                    </Pill>
                  )}
                  <RowButton label={t("finance.alerts.removeOf", { name: displaySymbol(x) })} onClick={() => usePortfolio.getState().removeAlert(a.id)} danger>
                    <Trash className="size-4" />
                  </RowButton>
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-xs text-fg-subtle">{t("finance.alerts.note")}</p>
        </>
      )}

      {adding && <AlertDialog instruments={instruments} quotes={quotes} onClose={() => setAdding(false)} />}
    </Card>
  );
}

function AlertDialog({ instruments, quotes, onClose }: { instruments: Instrument[]; quotes: Record<string, MarketQuote>; onClose: () => void }) {
  const t = useT();
  const locale = useLocale();
  const [symbol, setSymbol] = useState(usePortfolioDefault(instruments));
  const [direction, setDirection] = useState<AlertDirection>("above");
  const [target, setTarget] = useState("");
  const [error, setError] = useState<string | null>(null);

  const quote = quotes[symbol];
  const parsed = parseAmount(target);
  const already = parsed !== null && quote !== undefined && alertHit({ direction, target: parsed }, quote.price);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (parsed === null) return setError(t("finance.alerts.badTarget"));
    if (!usePortfolio.getState().addAlert({ symbol, direction, target: parsed })) return setError(t("finance.alerts.full", { max: MAX_ALERTS }));
    if (!already) toast.success(t("finance.alerts.saved", { symbol: displaySymbol(lookupInstrument(instruments, symbol, quote)) }));
    onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={t("finance.alerts.addTitle")} description={t("finance.alerts.dialogHint")}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Field label={t("finance.portfolio.instrument")}>
          <Select value={symbol} onChange={(e) => setSymbol(e.target.value)}>
            {instruments.map((x) => (
              <option key={x.id} value={x.id}>
                {instrumentName(t, x)} ({displaySymbol(x)})
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-fg-muted">{t("finance.alerts.direction")}</span>
            <Segmented<AlertDirection>
              label={t("finance.alerts.direction")}
              value={direction}
              onChange={setDirection}
              options={[
                { value: "above", label: t("finance.alerts.above"), icon: <TrendUp /> },
                { value: "below", label: t("finance.alerts.below"), icon: <TrendDown /> },
              ]}
              className="h-10 w-full"
            />
          </div>
          <Field label={t("finance.alerts.target")}>
            <Input inputMode="decimal" autoComplete="off" value={target} onChange={(e) => (setTarget(e.target.value.slice(0, 24)), setError(null))} placeholder={quote ? formatPrice(locale, quote.price) : "100"} autoFocus />
          </Field>
        </div>
        <p className="min-h-4 text-xs text-fg-muted" aria-live="polite">
          {error ? (
            <span className="text-danger">{error}</span>
          ) : already ? (
            <span className="text-warning">{t(`finance.alerts.already.${direction}`)}</span>
          ) : quote ? (
            t("finance.portfolio.lastPrice", { price: formatPrice(locale, quote.price), currency: quote.currency })
          ) : null}
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button variant="primary" type="submit">
            {t("common.save")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
