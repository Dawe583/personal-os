"use client";

import { DownloadSimple, PencilSimple, Plus, Trash, Wallet } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/overlays";
import { Button, Card, CardHeader, EmptyState, Field, Input, Select } from "@/components/ui/primitives";
import { downloadCsv } from "@/lib/csv";
import { dayKey } from "@/lib/dates";
import { useLocale, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { AllocationDonut } from "./AllocationDonut";
import { formatMoney, formatPercent, formatPrice, formatQuantity } from "./format";
import type { Instrument, MarketQuote } from "./market/types";
import { CLASS_ICON, displaySymbol, instrumentName, Pill, Shimmer, TONE_TEXT, toneOf } from "./parts";
import { allocationByClass, computePortfolio, holdingsCsv, MAX_POSITIONS, parseAmount, type Position, type PositionRow } from "./portfolio";
import { usePortfolio } from "./portfolioState";
import { useFinance } from "./state";

const SLICE_COLORS = ["var(--accent)", "#2f9e8f", "#e0a03c", "#c2577a", "#7c6bd6", "#5a9bd8"];
const MAX_SLICES = SLICE_COLORS.length;

/** A position can outlive its watchlist entry; it then shows under its symbol with what the quote knows. */
export function lookupInstrument(instruments: Instrument[], id: string, quote?: MarketQuote): Pick<Instrument, "id" | "name" | "assetClass"> {
  return instruments.find((x) => x.id === id) ?? { id, name: quote?.name ?? id, assetClass: quote?.assetClass ?? "stock" };
}

/** Holdings with live value, profit and loss, and how the money is spread. Stored on this device only. */
export function PortfolioCard({ instruments, quotes, loading, onSelect, className }: { instruments: Instrument[]; quotes: Record<string, MarketQuote>; loading: boolean; onSelect: (id: string) => void; className?: string }) {
  const t = useT();
  const locale = useLocale();
  const positions = usePortfolio((s) => s.positions);
  const [editing, setEditing] = useState<Position | "new" | null>(null);

  const summary = useMemo(() => computePortfolio(positions, quotes), [positions, quotes]);
  const currency = useMemo(() => {
    const all = new Set(positions.flatMap((p) => quotes[p.symbol]?.currency ?? []));
    return all.size === 1 ? [...all][0] : null;
  }, [positions, quotes]);

  const slices = useMemo(() => {
    const priced = summary.rows.filter((r) => r.weight > 0);
    const head = priced.slice(0, priced.length > MAX_SLICES ? MAX_SLICES - 1 : MAX_SLICES).map((r, i) => ({ key: r.symbol, label: displaySymbol(lookupInstrument(instruments, r.symbol, quotes[r.symbol])), weight: r.weight, color: SLICE_COLORS[i] }));
    const rest = 1 - head.reduce((sum, s) => sum + s.weight, 0);
    return priced.length > head.length ? [...head, { key: "other", label: t("finance.portfolio.other"), weight: rest, color: "var(--fg-subtle)" }] : head;
  }, [summary.rows, instruments, quotes, t]);
  const classes = useMemo(() => allocationByClass(summary.rows, (symbol) => lookupInstrument(instruments, symbol, quotes[symbol]).assetClass), [summary.rows, instruments, quotes]);
  const colorOf = (symbol: string) => slices.find((s) => s.key === symbol)?.color ?? "var(--fg-subtle)";

  const remove = (row: PositionRow) => {
    const { id, symbol, quantity, avgCost } = row;
    usePortfolio.getState().removePosition(id);
    toast(t("finance.portfolio.removed", { name: displaySymbol(lookupInstrument(instruments, symbol, quotes[symbol])) }), {
      action: { label: t("common.undo"), onClick: () => usePortfolio.getState().restorePosition({ id, symbol, quantity, avgCost }) },
    });
  };

  const exportCsv = () => {
    const fileName = `personal-os-holdings-${dayKey()}.csv`;
    downloadCsv(
      fileName,
      holdingsCsv(summary.rows, (symbol) => ({ ...lookupInstrument(instruments, symbol, quotes[symbol]), currency: quotes[symbol]?.currency })),
    );
    toast.success(t("finance.portfolio.exported"), { description: fileName });
  };

  const waiting = positions.length > 0 && summary.priced === 0;
  const tone = toneOf(summary.pnl);

  return (
    <Card id="finance-portfolio" className={cn("scroll-mt-4", className)}>
      <CardHeader
        icon={<Wallet />}
        title={t("finance.portfolio.title")}
        action={
          <span className="flex shrink-0 items-center gap-0.5">
            {positions.length > 0 && (
              <Button variant="ghost" size="icon-sm" onClick={exportCsv} aria-label={t("finance.portfolio.exportCsv")} title={t("finance.portfolio.exportCsv")}>
                <DownloadSimple />
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={() => setEditing("new")} disabled={positions.length >= MAX_POSITIONS}>
              <Plus />
              {t("finance.portfolio.add")}
            </Button>
          </span>
        }
      />

      {positions.length === 0 ? (
        <EmptyState
          icon={<Wallet />}
          title={t("finance.portfolio.empty")}
          hint={t("finance.portfolio.emptyHint")}
          action={
            <Button variant="primary" size="sm" onClick={() => setEditing("new")}>
              <Plus />
              {t("finance.portfolio.add")}
            </Button>
          }
          className="py-6"
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-[auto_repeat(3,minmax(0,1fr))]">
            <Figure label={t("finance.portfolio.value")} className="col-span-2 sm:col-span-1">
              {waiting ? loading ? <Shimmer className="h-7 w-28" /> : "—" : <span className="text-[26px] leading-none tracking-[-0.02em] whitespace-nowrap">{formatMoney(locale, summary.value, currency)}</span>}
            </Figure>
            <Figure label={t("finance.portfolio.pnl")}>
              {waiting ? (
                "—"
              ) : (
                <span className={cn("flex flex-wrap items-center gap-x-2 gap-y-1", TONE_TEXT[tone])}>
                  {formatMoney(locale, summary.pnl, currency, true)}
                  {summary.pnlPct !== null && <Pill tone={tone}>{formatPercent(locale, summary.pnlPct)}</Pill>}
                </span>
              )}
            </Figure>
            <Figure label={t("finance.portfolio.day")}>{waiting ? "—" : <span className={TONE_TEXT[toneOf(summary.dayChange)]}>{formatMoney(locale, summary.dayChange, currency, true)}</span>}</Figure>
            <Figure label={t("finance.portfolio.cost")}>{waiting ? "—" : <span className="text-fg-muted">{formatMoney(locale, summary.cost, currency)}</span>}</Figure>
          </div>

          {slices.length > 0 && (
            <div className="mt-4">
              <div className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full" role="img" aria-label={`${t("finance.portfolio.allocation")}: ${slices.map((s) => `${s.label} ${formatPercent(locale, s.weight * 100, false)}`).join(", ")}`}>
                {slices.map((s) => (
                  <span key={s.key} className="h-full min-w-1 rounded-[2px] transition-[flex-grow] duration-500" style={{ flexGrow: s.weight, flexBasis: 0, background: s.color }} />
                ))}
              </div>
              <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-fg-muted" aria-hidden>
                {slices.map((s) => (
                  <li key={s.key} className="flex items-center gap-1.5">
                    <span className="size-2 rounded-full" style={{ background: s.color }} />
                    <span className="font-medium text-fg">{s.label}</span>
                    <span className="tabular">{formatPercent(locale, s.weight * 100, false)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {classes.length > 0 && (
            <section className="mt-4 border-t border-hairline pt-4" aria-label={t("finance.portfolio.byClass")}>
              <h3 className="mb-3 text-xs font-medium text-fg-muted">{t("finance.portfolio.byClass")}</h3>
              <AllocationDonut groups={classes} locale={locale} currency={currency} />
            </section>
          )}

          {(summary.priced < positions.length && !waiting) || (currency === null && summary.priced > 0) ? (
            <p className="mt-3 text-xs text-fg-subtle">{summary.priced < positions.length ? t("finance.portfolio.partial", { priced: summary.priced, total: positions.length }) : t("finance.portfolio.mixed")}</p>
          ) : null}

          <ul className="-mx-2 mt-3 flex flex-col" aria-label={t("finance.portfolio.positions")}>
            {summary.rows.map((row) => {
              const quote = quotes[row.symbol];
              const x = lookupInstrument(instruments, row.symbol, quote);
              const Icon = CLASS_ICON[x.assetClass];
              const name = instrumentName(t, x);
              const rowTone = row.pnl === null ? "neutral" : toneOf(row.pnl);
              return (
                <li key={row.id} className="group flex items-center gap-1 rounded-2xl pr-1 transition-colors hover:bg-fill">
                  <button type="button" onClick={() => onSelect(row.symbol)} className="flex min-h-[60px] min-w-0 flex-1 items-center gap-3 rounded-2xl px-2 py-2 text-left max-[480px]:gap-2.5">
                    <span className="relative grid size-9 shrink-0 place-items-center rounded-xl bg-fill text-fg-muted">
                      <Icon className="size-[18px]" />
                      <span className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-(--bg)" style={{ background: colorOf(row.symbol) }} aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14.5px] leading-tight font-medium">{name}</span>
                      <span className="tabular mt-1 block truncate text-xs text-fg-subtle">
                        {formatQuantity(locale, row.quantity)} × {formatPrice(locale, row.avgCost)}
                        {row.weight > 0 && <span className="max-[420px]:hidden"> · {formatPercent(locale, row.weight * 100, false)}</span>}
                      </span>
                    </span>
                    {row.value !== null && row.pnl !== null ? (
                      <span className="flex shrink-0 flex-col items-end gap-1">
                        <span className={cn("tabular text-[14.5px] leading-tight font-semibold", quote?.stale && "text-fg-muted")}>{formatMoney(locale, row.value, quote?.currency ?? null)}</span>
                        <span className={cn("tabular text-xs font-medium", TONE_TEXT[rowTone])}>
                          {/* A phone shows the percentage alone, so the name and the quantity keep their room. */}
                          <span className={cn(row.pnlPct !== null && "max-[480px]:hidden")}>{formatMoney(locale, row.pnl, null, true)} </span>
                          {row.pnlPct !== null && (
                            <span className="min-[481px]:opacity-80">
                              <span className="max-[480px]:hidden">(</span>
                              {formatPercent(locale, row.pnlPct)}
                              <span className="max-[480px]:hidden">)</span>
                            </span>
                          )}
                        </span>
                      </span>
                    ) : loading ? (
                      <span className="flex shrink-0 flex-col items-end gap-1.5">
                        <Shimmer className="h-4 w-16" />
                        <Shimmer className="h-3.5 w-12" />
                      </span>
                    ) : (
                      <span className="shrink-0 text-xs font-medium text-fg-subtle">{t("finance.noQuote")}</span>
                    )}
                  </button>
                  <RowButton label={t("finance.portfolio.editOf", { name })} onClick={() => setEditing({ id: row.id, symbol: row.symbol, quantity: row.quantity, avgCost: row.avgCost })}>
                    <PencilSimple className="size-4" />
                  </RowButton>
                  <RowButton label={t("finance.portfolio.removeOf", { name })} onClick={() => remove(row)} danger>
                    <Trash className="size-4" />
                  </RowButton>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {editing && <PositionDialog key={editing === "new" ? "new" : editing.id} position={editing === "new" ? null : editing} instruments={instruments} quotes={quotes} onClose={() => setEditing(null)} />}
    </Card>
  );
}

function Figure({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <p className="text-xs font-medium text-fg-muted">{label}</p>
      <div className="tabular mt-1.5 flex min-h-7 items-center text-[15px] font-semibold">{children}</div>
    </div>
  );
}

export function RowButton({ label, danger, className, ...props }: React.ComponentProps<"button"> & { label: string; danger?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn("grid size-9 shrink-0 place-items-center rounded-full max-[480px]:size-8 text-fg-subtle transition-colors hover:bg-fill-strong", danger ? "hover:text-danger" : "hover:text-fg", className)}
      {...props}
    />
  );
}

function PositionDialog({ position, instruments, quotes, onClose }: { position: Position | null; instruments: Instrument[]; quotes: Record<string, MarketQuote>; onClose: () => void }) {
  const t = useT();
  const locale = useLocale();
  const selected = usePortfolioDefault(instruments);
  const [symbol, setSymbol] = useState(position?.symbol ?? selected);
  const [quantity, setQuantity] = useState(position ? String(position.quantity) : "");
  const [avgCost, setAvgCost] = useState(position ? String(position.avgCost) : "");
  const [error, setError] = useState<string | null>(null);

  const quote = quotes[symbol];
  const options = instruments.some((x) => x.id === symbol) ? instruments : [...instruments, lookupInstrument(instruments, symbol, quote)];
  const held = !position && usePortfolio.getState().positions.some((p) => p.symbol === symbol);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const q = parseAmount(quantity);
    const c = parseAmount(avgCost);
    if (q === null) return setError(t("finance.portfolio.badQuantity"));
    if (c === null) return setError(t("finance.portfolio.badCost"));
    if (!usePortfolio.getState().savePosition({ id: position?.id, symbol, quantity: q, avgCost: c })) return setError(t("finance.portfolio.full", { max: MAX_POSITIONS }));
    toast.success(t(position ? "finance.portfolio.updated" : "finance.portfolio.saved", { name: displaySymbol(lookupInstrument(instruments, symbol, quote)) }));
    onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={t(position ? "finance.portfolio.editTitle" : "finance.portfolio.addTitle")} description={t("finance.portfolio.dialogHint")}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Field label={t("finance.portfolio.instrument")}>
          <Select value={symbol} onChange={(e) => setSymbol(e.target.value)} disabled={position !== null}>
            {options.map((x) => (
              <option key={x.id} value={x.id}>
                {instrumentName(t, x)} ({displaySymbol(x)})
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("finance.portfolio.quantity")}>
            <Input inputMode="decimal" autoComplete="off" value={quantity} onChange={(e) => (setQuantity(e.target.value.slice(0, 24)), setError(null))} placeholder="10" autoFocus />
          </Field>
          <Field label={t("finance.portfolio.avgCost")}>
            <Input inputMode="decimal" autoComplete="off" value={avgCost} onChange={(e) => (setAvgCost(e.target.value.slice(0, 24)), setError(null))} placeholder={quote ? formatPrice(locale, quote.price) : "100"} />
          </Field>
        </div>
        <p className="min-h-4 text-xs text-fg-muted" aria-live="polite">
          {error ? <span className="text-danger">{error}</span> : held ? t("finance.portfolio.heldHint") : quote ? t("finance.portfolio.lastPrice", { price: formatPrice(locale, quote.price), currency: quote.currency }) : null}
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

/** New positions and alerts start on the instrument the chart is showing. */
export function usePortfolioDefault(instruments: Instrument[]): string {
  const selected = useFinance((s) => s.selected);
  return instruments.some((x) => x.id === selected) ? selected : instruments[0].id;
}
