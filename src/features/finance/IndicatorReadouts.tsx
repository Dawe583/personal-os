"use client";

import { Gauge } from "@/components/icons";
import { Switch } from "@/components/ui/overlays";
import { Card, CardHeader } from "@/components/ui/primitives";
import { useLocale, useT } from "@/lib/i18n";
import type { MessageKey } from "@/lib/locales/en";
import { cn } from "@/lib/utils";
import { vwapAnchor, type Readout, type Readouts } from "./analysis";
import { formatPercent, formatPlain, formatPrice, formatVolume, priceDecimals } from "./format";
import type { HistoryResponse } from "./market/types";
import { Pill, Shimmer } from "./parts";
import { useFinance, VOLUME_INDICATORS, type IndicatorId } from "./state";

const NAME: Record<IndicatorId, MessageKey> = {
  rsi: "finance.indicator.rsi",
  macd: "finance.indicator.macd",
  ema: "finance.indicator.ema",
  sma: "finance.indicator.sma",
  bb: "finance.indicator.bollinger",
  vwap: "finance.indicator.vwap",
  atr: "finance.indicator.atr",
  stoch: "finance.indicator.stochastic",
  ichimoku: "finance.indicator.ichimoku",
  volume: "finance.indicator.volume",
  adx: "finance.indicator.adx",
  donchian: "finance.indicator.donchian",
  roc: "finance.indicator.roc",
  williams: "finance.indicator.williams",
  mfi: "finance.indicator.mfi",
};
const ORDER: IndicatorId[] = ["rsi", "macd", "stoch", "adx", "roc", "williams", "mfi", "ema", "sma", "bb", "donchian", "ichimoku", "vwap", "atr", "volume"];

export function IndicatorReadouts({ history, readouts, className }: { history: HistoryResponse | null; readouts: Readouts | null; className?: string }) {
  const t = useT();
  const locale = useLocale();
  const enabled = useFinance((s) => s.indicators);
  const toggle = useFinance((s) => s.toggleIndicator);
  const last = history?.candles.at(-1);
  // Indicator levels are prices, so they use the instrument's own precision.
  const decimals = last ? priceDecimals(last.close) : 2;

  const format = (v: Readout["values"][number]) => {
    if (v.value === null) return "—";
    return v.kind === "price" ? formatPrice(locale, v.value, decimals) : v.kind === "percent" ? formatPercent(locale, v.value, false) : v.kind === "volume" ? formatVolume(locale, v.value) : formatPlain(locale, v.value);
  };

  return (
    <Card className={className}>
      <CardHeader icon={<Gauge />} title={t("finance.readouts")} />
      <p className="-mt-2 mb-3.5 text-[12.5px] text-fg-muted">{history ? t("finance.readoutsHint", { interval: t(`finance.interval.${history.interval}`).toLocaleLowerCase(locale) }) : t("finance.loading")}</p>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(148px,1fr))] gap-2.5">
        {ORDER.map((id) => {
          const readout = readouts?.[id];
          const noVolume = VOLUME_INDICATORS.includes(id) && history !== null && !history.hasVolume;
          const empty = readout !== undefined && readout.values.every((v) => v.value === null);
          const active = enabled.includes(id) && !noVolume;
          return (
            <li key={id} className={cn("flex min-h-[116px] flex-col rounded-2xl border p-3 transition-colors", active ? "border-accent/35 bg-accent-soft" : "border-hairline bg-fill")}>
              <div className="flex items-start justify-between gap-2">
                <span className="pt-0.5 text-[13px] leading-tight font-semibold text-balance">{t(NAME[id])}</span>
                <Switch checked={active} disabled={noVolume} onCheckedChange={() => toggle(id)} aria-label={t(NAME[id])} className="origin-top-right scale-[0.82] disabled:opacity-40" />
              </div>
              {!readout ? (
                <span className="mt-3 flex flex-col gap-2">
                  <Shimmer className="h-4 w-24" />
                  <Shimmer className="h-4 w-16" />
                </span>
              ) : noVolume ? (
                <p className="mt-2 text-xs text-fg-muted">{t("finance.needsVolume")}</p>
              ) : empty ? (
                <p className="mt-2 text-xs text-fg-muted">{t(id === "mfi" ? "finance.volumeWarmup" : "finance.warmup")}</p>
              ) : (
                <>
                  <dl className="tabular mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[12.5px]">
                    {readout.values.map((v) => (
                      <div key={v.label} className="contents">
                        <dt className="text-fg-muted">{v.label.trim()}</dt>
                        <dd className="text-right font-semibold">{format(v)}</dd>
                      </div>
                    ))}
                  </dl>
                  <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-2">
                    {readout.signal && <Pill tone={readout.signal.tone}>{t(`finance.signal.${readout.signal.id}`)}</Pill>}
                    {id === "vwap" && history && <span className="text-[11px] text-fg-subtle">{t(`finance.anchor.${vwapAnchor(history.interval)}`)}</span>}
                  </div>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
