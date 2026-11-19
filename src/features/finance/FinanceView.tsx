"use client";

import { Activity, Bitcoin, ChartCandlestick, CircleDollarSign, ExternalLink, Gem, Landmark, Link2, Unplug } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Page } from "@/components/shell/Page";
import { Badge, Button, Card, CardHeader, Input } from "@/components/ui/primitives";
import { useT } from "@/lib/i18n";
import type { MessageKey } from "@/lib/locales/en";
import { useStore } from "@/lib/store";
import { DEFAULT_WATCHLIST, normalizeUrl, PLANNED_INDICATORS, type AssetClass } from "./provider";

const CLASS_ICON: Record<AssetClass, typeof Activity> = { index: Landmark, stock: Activity, metal: Gem, fx: CircleDollarSign, crypto: Bitcoin };
const ASSET_LABEL: Record<string, MessageKey> = { XAUUSD: "finance.asset.XAUUSD", XAGUSD: "finance.asset.XAGUSD", DXY: "finance.asset.DXY" };
const INDICATOR_LABEL: Record<string, MessageKey> = { "Bollinger Bands": "finance.indicator.bollinger", Stochastic: "finance.indicator.stochastic", Volume: "finance.indicator.volume" };

/** Decorative placeholder line; it carries no market data. */
function GhostLine({ seed }: { seed: number }) {
  const points = Array.from({ length: 16 }, (_, i) => `${(i / 15) * 100},${14 + Math.sin(i * 0.9 + seed) * 6 + Math.cos(i * 0.37 + seed * 2) * 4}`).join(" ");
  return (
    <svg viewBox="0 0 100 28" preserveAspectRatio="none" className="hidden h-7 w-28 text-fill-strong sm:block" aria-hidden>
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function ConnectForm({ initial = "" }: { initial?: string }) {
  const t = useT();
  const setSettings = useStore((s) => s.setSettings);
  const [value, setValue] = useState(initial);
  return (
    <form
      className="flex flex-col gap-2 sm:flex-row"
      onSubmit={(e) => {
        e.preventDefault();
        const url = normalizeUrl(value);
        if (!url) return void toast.error(t("finance.invalidUrl"));
        setSettings({ openTerminalUrl: url });
      }}
    >
      <div className="relative flex-1">
        <Link2 className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-fg-subtle" />
        <Input type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={value} onChange={(e) => setValue(e.target.value)} placeholder="https://openterminal.vercel.app" aria-label={t("finance.urlLabel")} className="pl-10" />
      </div>
      <Button type="submit" variant="primary" disabled={!value.trim()}>
        {t("finance.connect")}
      </Button>
    </form>
  );
}

export function FinanceView() {
  const t = useT();
  const url = useStore((s) => s.settings.openTerminalUrl);
  const setSettings = useStore((s) => s.setSettings);

  return (
    <Page
      wide
      title={t("nav.finance")}
      subtitle={t("finance.subtitle")}
      actions={
        url ? (
          <>
            <Button variant="ghost" onClick={() => setSettings({ openTerminalUrl: "" })}>
              <Unplug />
              <span className="hidden sm:inline">{t("finance.disconnect")}</span>
            </Button>
            <Button onClick={() => window.open(url, "_blank", "noopener,noreferrer")}>
              <ExternalLink />
              <span className="hidden sm:inline">{t("finance.openTab")}</span>
            </Button>
          </>
        ) : undefined
      }
    >
      {url ? (
        <div className="flex flex-col gap-3">
          <Card className="overflow-hidden p-0">
            <iframe src={url} title="OpenTerminal" className="h-[calc(100dvh-230px)] min-h-[520px] w-full bg-transparent lg:h-[calc(100dvh-170px)]" referrerPolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-forms allow-popups" />
          </Card>
          <p className="px-1 text-xs text-fg-subtle">{t("finance.embedHint")}</p>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-3">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
              <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent-text">
                <ChartCandlestick className="size-6" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-[17px] font-semibold tracking-tight">{t("finance.connectTitle")}</h2>
                <p className="mt-0.5 text-sm text-fg-muted">{t("finance.connectHint")}</p>
              </div>
              <div className="w-full lg:w-[420px]">
                <ConnectForm />
              </div>
            </div>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader icon={<Activity />} title={t("finance.watchlist")} action={<Badge>{t("finance.noData")}</Badge>} />
            <ul className="flex flex-col">
              {DEFAULT_WATCHLIST.map((x, i) => {
                const Icon = CLASS_ICON[x.assetClass];
                return (
                  <li key={x.symbol} className="flex h-14 items-center gap-3 border-t border-hairline first:border-t-0">
                    <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-fill text-fg-muted">
                      <Icon className="size-[18px]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14.5px] font-medium">{ASSET_LABEL[x.symbol] ? t(ASSET_LABEL[x.symbol]) : x.name}</p>
                      <p className="text-xs text-fg-subtle">
                        {x.symbol} · {t(`finance.class.${x.assetClass}`)}
                      </p>
                    </div>
                    <GhostLine seed={i * 1.7} />
                    <span className="tabular w-14 text-right text-sm text-fg-subtle">—</span>
                  </li>
                );
              })}
            </ul>
          </Card>

          <Card>
            <CardHeader icon={<ChartCandlestick />} title={t("finance.indicators")} />
            <div className="flex flex-wrap gap-1.5">
              {PLANNED_INDICATORS.map((x) => (
                <Badge key={x} className="h-7 px-2.5 text-xs">
                  {INDICATOR_LABEL[x] ? t(INDICATOR_LABEL[x]) : x}
                </Badge>
              ))}
            </div>
            <p className="mt-4 text-[13px] leading-relaxed text-fg-muted">{t("finance.roadmap")}</p>
          </Card>
        </div>
      )}
    </Page>
  );
}
