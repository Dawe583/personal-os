"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { CalendarPicker } from "@/components/ui/calendar-picker";
import { Dialog } from "@/components/ui/overlays";
import { Button, Field, Input, Segmented, Select } from "@/components/ui/primitives";
import { dayKey } from "@/lib/dates";
import { useLocale, useT } from "@/lib/i18n";
import { formatMoney, formatPrice, formatQuantity } from "./format";
import { FX_SYMBOLS, TRADE_CURRENCIES } from "./fx";
import { BASE_CURRENCY, heldOn, MAX_TRADES, tradeCash, type PortfolioTrade, type TradeKind } from "./ledger";
import type { Instrument, MarketQuote } from "./market/types";
import { displaySymbol, instrumentName } from "./parts";
import { parseAmount } from "./portfolio";
import { usePortfolio } from "./portfolioState";
import { lookupInstrument } from "./PortfolioCard";

export type TradeDraft = Partial<Pick<PortfolioTrade, "id" | "kind" | "symbol">>;

/** Records a buy, a sale or a dividend, with the crown rate of the day so returns read in CZK. */
export function TradeDialog({ draft, instruments, quotes, fxRates, fxOn, onClose }: { draft: TradeDraft | PortfolioTrade; instruments: Instrument[]; quotes: Record<string, MarketQuote>; fxRates: Record<string, number>; fxOn?: (currency: string, day: string) => number | undefined; onClose: () => void }) {
  const t = useT();
  const locale = useLocale();
  const existing = "createdAt" in draft ? draft : null;
  const trades = usePortfolio((s) => s.trades);
  const [kind, setKind] = useState<TradeKind>(draft.kind ?? "buy");
  const [symbol, setSymbol] = useState(draft.symbol ?? instruments[0]?.id ?? "SPX");
  const quote = quotes[symbol];
  const [date, setDate] = useState(existing?.date ?? dayKey());
  const [quantity, setQuantity] = useState(existing && existing.kind !== "dividend" ? String(existing.quantity) : "");
  const [price, setPrice] = useState(existing && existing.kind !== "dividend" ? String(existing.price) : "");
  const [amount, setAmount] = useState(existing?.kind === "dividend" ? String(existing.amount) : "");
  const [fee, setFee] = useState(existing?.fee ? String(existing.fee) : "");
  const [currency, setCurrency] = useState(existing?.currency ?? (quote?.currency && quote.currency.length === 3 ? quote.currency : "USD"));
  const [fx, setFx] = useState(existing?.fxCzk && existing.currency !== BASE_CURRENCY ? String(existing.fxCzk) : "");
  const [note, setNote] = useState(existing?.note ?? "");
  const [error, setError] = useState<string | null>(null);

  const held = useMemo(() => heldOn(trades, symbol, date, existing?.id), [trades, symbol, date, existing?.id]);
  const options = useMemo(() => {
    const known = [...instruments];
    for (const id of new Set([symbol, ...trades.map((x) => x.symbol)])) if (!known.some((x) => x.id === id)) known.push({ ...lookupInstrument(instruments, id, quotes[id]), currency: "USD", unit: "share" } as Instrument);
    return known;
  }, [instruments, trades, symbol, quotes]);
  const currencies = TRADE_CURRENCIES.includes(currency as (typeof TRADE_CURRENCIES)[number]) ? TRADE_CURRENCIES : [...TRADE_CURRENCIES, currency];

  // A past day takes that day's close only; today's rate would be wrong for it and never corrected.
  const liveRate = date >= dayKey() ? fxRates[currency] : fxOn?.(currency, date);
  const rate = currency === BASE_CURRENCY ? 1 : parseAmount(fx) ?? liveRate;
  const preview = useMemo(() => {
    const q = parseAmount(quantity) ?? 0;
    const p = parseAmount(price) ?? 0;
    const a = parseAmount(amount) ?? 0;
    const f = parseAmount(fee) ?? 0;
    const cash = tradeCash({ kind, quantity: q, price: p, amount: a, fee: f } as PortfolioTrade);
    return cash === 0 ? null : cash;
  }, [kind, quantity, price, amount, fee]);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const f = fee.trim() ? parseAmount(fee) : 0;
    if (f === null && fee.trim() !== "0") return setError(t("finance.ledger.badFee"));
    let fxCzk: number | undefined;
    if (currency === BASE_CURRENCY) fxCzk = 1;
    else if (fx.trim()) {
      const parsed = parseAmount(fx);
      if (parsed === null) return setError(t("finance.ledger.badFx"));
      fxCzk = parsed;
    } else fxCzk = liveRate;
    const base = { kind, symbol, date, currency, fee: f ?? 0, ...(fxCzk ? { fxCzk } : {}), ...(note.trim() ? { note: note.trim() } : {}), id: existing?.id, createdAt: existing?.createdAt };
    let input: Parameters<ReturnType<typeof usePortfolio.getState>["saveTrade"]>[0];
    if (kind === "dividend") {
      const a = parseAmount(amount);
      if (a === null) return setError(t("finance.ledger.badAmount"));
      if ((f ?? 0) > a) return setError(t("finance.ledger.badTax"));
      input = { ...base, quantity: 0, price: 0, amount: a };
    } else {
      const q = parseAmount(quantity);
      const p = price.trim() === "0" ? 0 : parseAmount(price);
      if (q === null) return setError(t("finance.portfolio.badQuantity"));
      if (p === null) return setError(t("finance.ledger.badPrice"));
      input = { ...base, quantity: q, price: p, amount: 0 };
    }
    const result = usePortfolio.getState().saveTrade(input);
    if (result === "oversold") return setError(t("finance.ledger.oversold", { held: formatQuantity(locale, held) }));
    if (result === "full") return setError(t("finance.ledger.full", { max: MAX_TRADES }));
    if (result === "positions") return setError(t("finance.portfolio.full", { max: 60 }));
    if (result === "invalid") return setError(t("finance.ledger.invalid"));
    toast.success(t(existing ? "finance.ledger.updated" : `finance.ledger.saved.${kind}`, { name: displaySymbol(lookupInstrument(options, symbol, quote)) }));
    onClose();
  };

  const clear = () => setError(null);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={t(existing ? "finance.ledger.editTitle" : "finance.ledger.addTitle")} description={t("finance.portfolio.dialogHint")}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Segmented
          label={t("finance.ledger.kind")}
          value={kind}
          onChange={(k) => (setKind(k), clear())}
          options={(["buy", "sell", "dividend"] as const).map((k) => ({ value: k, label: t(`finance.ledger.kind.${k}`) }))}
          className="w-full [&>button]:flex-1"
        />
        <Field label={t("finance.portfolio.instrument")}>
          <Select
            value={symbol}
            onChange={(e) => {
              setSymbol(e.target.value);
              const c = quotes[e.target.value]?.currency;
              if (!existing && c && c.length === 3) setCurrency(c);
              clear();
            }}
          >
            {options.map((x) => (
              <option key={x.id} value={x.id}>
                {instrumentName(t, x)} ({displaySymbol(x)})
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-3">
          <Field label={t("finance.ledger.date")}>
            <CalendarPicker required value={date} max={dayKey()} onChange={(d) => (setDate(d), clear())} />
          </Field>
          <Field label={t("finance.ledger.currency")}>
            <Select value={currency} onChange={(e) => (setCurrency(e.target.value), setFx(""), clear())}>
              {currencies.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        {kind === "dividend" ? (
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("finance.ledger.amount")}>
              <Input inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => (setAmount(e.target.value.slice(0, 24)), clear())} placeholder="12.50" />
            </Field>
            <Field label={t("finance.ledger.tax")}>
              <Input inputMode="decimal" autoComplete="off" value={fee} onChange={(e) => (setFee(e.target.value.slice(0, 24)), clear())} placeholder="0" />
            </Field>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-3 max-[420px]:grid-cols-2">
            <Field label={t("finance.portfolio.quantity")}>
              <Input inputMode="decimal" autoComplete="off" value={quantity} onChange={(e) => (setQuantity(e.target.value.slice(0, 24)), clear())} placeholder="10" />
            </Field>
            <Field label={t("finance.ledger.price")}>
              <Input inputMode="decimal" autoComplete="off" value={price} onChange={(e) => (setPrice(e.target.value.slice(0, 24)), clear())} placeholder={quote ? formatPrice(locale, quote.price) : "100"} />
            </Field>
            <Field label={t("finance.ledger.fee")} className="max-[420px]:col-span-2">
              <Input inputMode="decimal" autoComplete="off" value={fee} onChange={(e) => (setFee(e.target.value.slice(0, 24)), clear())} placeholder="0" />
            </Field>
          </div>
        )}
        {currency !== BASE_CURRENCY && (
          <Field label={t("finance.ledger.fx", { currency })}>
            <Input inputMode="decimal" autoComplete="off" value={fx} onChange={(e) => (setFx(e.target.value.slice(0, 16)), clear())} placeholder={liveRate ? formatPrice(locale, liveRate, 3) : "23.000"} />
          </Field>
        )}
        <Field label={t("finance.ledger.note")}>
          <Input autoComplete="off" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <div className="min-h-9 rounded-xl bg-fill px-3 py-2 text-xs text-fg-muted" aria-live="polite">
          {error ? (
            <span className="text-danger">{error}</span>
          ) : (
            <>
              {preview !== null && (
                <span className="tabular block font-medium text-fg">
                  {formatMoney(locale, preview, currency, true)}
                  {rate ? ` ≈ ${formatMoney(locale, preview * rate, BASE_CURRENCY, true)}` : ""}
                </span>
              )}
              <span className="block">
                {kind === "sell" ? t("finance.ledger.heldOn", { held: formatQuantity(locale, held) }) : currency === BASE_CURRENCY ? t("finance.ledger.czkHint") : !fx.trim() && date !== dayKey() ? t("finance.ledger.fxPastHint", { symbol: FX_SYMBOLS[currency] ?? currency }) : t("finance.ledger.fxHint")}
              </span>
            </>
          )}
        </div>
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
