"use client";

import { ChartCandlestick, PanelsTopLeft } from "lucide-react";
import { Page } from "@/components/shell/Page";
import { Segmented } from "@/components/ui/primitives";
import { useT } from "@/lib/i18n";
import { EmbedPanel } from "./EmbedPanel";
import { Markets } from "./Markets";
import { useFinance, type FinanceMode } from "./state";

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
        { value: "markets", label: t("finance.tab.markets"), icon: <ChartCandlestick /> },
        { value: "embed", label: t("finance.tab.embed"), icon: <PanelsTopLeft /> },
      ]}
      className="max-sm:w-full"
    />
  );

  return (
    <Page wide title={t("nav.finance")} subtitle={t("finance.subtitle")} actions={<div className="max-sm:hidden">{switcher}</div>}>
      {/* On a phone the switch gets its own row so the page title keeps its width. */}
      <div className="mb-3 sm:hidden">{switcher}</div>
      {mode === "markets" ? <Markets /> : <EmbedPanel />}
    </Page>
  );
}
