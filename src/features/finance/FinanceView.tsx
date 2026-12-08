"use client";

import { Bank, Browsers, ChartLineUp, Gauge, ScaleIcon, Target, Wallet } from "@/components/icons";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { Page } from "@/components/shell/Page";
import { Segmented } from "@/components/ui/primitives";
import { useT } from "@/lib/i18n";
import { Benchmarks } from "./Benchmarks";
import { EmbedPanel } from "./EmbedPanel";
import { MacroDashboard } from "./MacroDashboard";
import { NetWorthView } from "./NetWorthView";
import { PortfolioView } from "./PortfolioView";
import { RebalancePanel } from "./RebalancePanel";
import { Markets } from "./Markets";
import { normalizeId } from "./market/instruments";
import { SectorDashboard } from "./SectorDashboard";
import { SimulatorPanel } from "./SimulatorPanel";
import { useFinance, useInstruments, type FinanceMode } from "./state";

/** `/finance?symbol=BTCUSD` (used by Spotlight) opens the markets tab on that instrument when it is in the watchlist. */
function SymbolFromUrl() {
  const params = useSearchParams();
  const requested = params.get("symbol");
  const tab = params.get("tab");
  const instruments = useInstruments();
  const select = useFinance((s) => s.select);
  const setMode = useFinance((s) => s.setMode);
  useEffect(() => {
    const id = requested ? normalizeId(requested) : null;
    // `BTC` and `XAU` are accepted as short forms of the USD pairs.
    const match = id ? instruments.find((x) => x.id === id || x.id === `${id}USD`) : undefined;
    if (!match) return;
    setMode("markets");
    select(match.id);
    // Runs when the address changes, not on every watchlist edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requested]);
  useEffect(() => {
    if (tab !== "portfolio" && tab !== "networth" && tab !== "simulator" && tab !== "rebalance") return;
    setMode(tab);
    // Saved preferences load after the first render and would switch back to the last tab.
    return useFinance.persist.onFinishHydration(() => setMode(tab));
  }, [tab, setMode]);
  return null;
}

export function FinanceView() {
  const t = useT();
  const mode = useFinance((s) => s.mode);
  const setMode = useFinance((s) => s.setMode);

  const switcher = (
    <Segmented<FinanceMode>
      label={t("finance.modeLabel")}
      value={mode}
      onChange={setMode}
      options={[
        { value: "markets", label: t("finance.tab.markets"), icon: <ChartLineUp /> },
        { value: "portfolio", label: t("finance.tab.portfolio"), icon: <Wallet /> },
        { value: "rebalance", label: t("finance.tab.rebalance"), icon: <Target /> },
        { value: "networth", label: t("finance.tab.networth"), icon: <ScaleIcon /> },
        { value: "overview", label: t("finance.tab.overview"), icon: <Bank /> },
        { value: "simulator", label: t("finance.tab.simulator"), icon: <Gauge /> },
        { value: "embed", label: t("finance.tab.embed"), icon: <Browsers /> },
      ]}
      className="workspace-toolrail max-sm:w-full max-[360px]:[&_svg]:hidden"
    />
  );

  return (
    <Page wide title={t("nav.finance")} subtitle={t("finance.subtitle")} actions={<div className="max-w-full min-w-0 max-sm:hidden">{switcher}</div>}>
      {/* On a phone the switch gets its own row so the page title keeps its width. */}
      <div className="scroll-fade-x mb-3 sm:hidden">{switcher}</div>
      <Suspense fallback={null}>
        <SymbolFromUrl />
      </Suspense>
      {mode === "markets" ? <Markets /> : mode === "portfolio" ? <PortfolioView /> : mode === "rebalance" ? <RebalancePanel /> : mode === "networth" ? <NetWorthView /> : mode === "simulator" ? <SimulatorPanel /> : mode === "embed" ? <EmbedPanel /> : (
        <div className="flex flex-col gap-6">
          <Benchmarks />
          <SectorDashboard />
          <MacroDashboard />
        </div>
      )}
    </Page>
  );
}
