"use client";

import { useMemo } from "react";
import { ShellLink as Link } from "@/components/shell/ShellLink";
import { ArrowRight } from "@/components/icons";
import { diffDays } from "@/lib/dates";
import { assetExpiries } from "@/lib/assets";
import { useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";

/** Today signal: the soonest-ending asset warranty or insurance. */
export function AssetsDue({ today }: { today: string }) {
  const t = useT();
  const assets = useStore((s) => s.assets);
  const next = useMemo(() => { const ends = assetExpiries(assets, today); return ends.find((e) => e.until >= today) ?? ends.at(-1); }, [assets, today]);
  if (!next) return null;
  const days = diffDays(next.until, today);
  const kind = t(next.kind === "warranty" ? "assets.due.warranty" : "assets.due.insurance");
  const when = t(days < 0 ? "assets.expired" : "assets.endsIn", { days: Math.abs(days) });
  return <Link href="/assets" className="mb-5 flex items-center justify-between gap-3 rounded-2xl border border-hairline bg-bg-elevated p-4 text-sm text-fg">
    <span>{`${t("assets.due.title")}: ${next.asset.name} — ${kind} ${when}`}</span>
    <ArrowRight aria-hidden className="size-4 shrink-0 text-fg-subtle" />
  </Link>;
}
