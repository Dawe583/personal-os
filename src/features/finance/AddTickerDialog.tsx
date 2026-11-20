"use client";

import { Check, MagnifyingGlass, Plus } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/overlays";
import { Input } from "@/components/ui/primitives";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { SearchResponse, SearchResult } from "./market/types";
import { CLASS_ICON, ProxyBadge } from "./parts";
import { useFinance } from "./state";

type SearchState = { query: string; results: SearchResult[]; failed: boolean };

export function AddTickerDialog({ open, onOpenChange, listed }: { open: boolean; onOpenChange: (open: boolean) => void; listed: Set<string> }) {
  const t = useT();
  const addCustom = useFinance((s) => s.addCustom);
  const select = useFinance((s) => s.select);
  const [text, setText] = useState("");
  const [state, setState] = useState<SearchState>({ query: "", results: [], failed: false });
  const query = text.trim();

  useEffect(() => {
    if (!open || !query) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/market/search?q=${encodeURIComponent(query)}`, { signal: controller.signal });
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as SearchResponse;
        setState({ query, results: body.results, failed: false });
      } catch {
        if (!controller.signal.aborted) setState({ query, results: [], failed: true });
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, query]);

  const settled = state.query === query;
  const add = (r: SearchResult) => {
    if (listed.has(r.id)) {
      select(r.id);
    } else if (addCustom(r)) {
      select(r.id);
      toast.success(t("finance.added", { name: r.id }));
    } else {
      return void toast.error(t("finance.listFull"));
    }
    setText("");
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={t("finance.addTitle")} description={t("finance.addHint")}>
      <div className="relative">
        <MagnifyingGlass className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-fg-subtle" />
        <Input type="search" autoCapitalize="characters" autoCorrect="off" spellCheck={false} value={text} onChange={(e) => setText(e.target.value.slice(0, 40))} placeholder={t("finance.searchPlaceholder")} aria-label={t("finance.searchPlaceholder")} className="pl-10" />
      </div>
      <div className="mt-3 min-h-[220px]" aria-live="polite">
        {!query ? (
          <p className="px-1 py-6 text-center text-sm text-fg-muted">{t("finance.searchStart")}</p>
        ) : !settled ? (
          <p className="px-1 py-6 text-center text-sm text-fg-muted">{t("finance.searching")}</p>
        ) : state.failed ? (
          <p className="px-1 py-6 text-center text-sm text-fg-muted">{t("finance.searchFailed")}</p>
        ) : state.results.length === 0 ? (
          <p className="px-1 py-6 text-center text-sm text-fg-muted">{t("finance.searchEmpty", { query })}</p>
        ) : (
          <ul className="flex flex-col gap-0.5">
            {state.results.map((r) => {
              const Icon = CLASS_ICON[r.assetClass];
              const inList = listed.has(r.id);
              return (
                <li key={r.id}>
                  <button type="button" onClick={() => add(r)} className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-2.5 py-2 text-left hover:bg-fill">
                    <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-fill text-fg-muted">
                      <Icon className="size-[18px]" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 text-[14.5px] leading-tight font-semibold">
                        {r.id}
                        {r.proxyFor && <ProxyBadge target={r.proxyFor} />}
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-fg-muted">
                        {r.name} · {t(`finance.class.${r.assetClass}`)}
                        {r.exchange ? ` · ${r.exchange}` : ""}
                      </span>
                      {r.proxyFor && <span className="mt-1 block text-[11.5px] leading-snug text-warning">{t(`finance.proxy.${r.proxyFor}`)}</span>}
                    </span>
                    <span className={cn("grid size-8 shrink-0 place-items-center rounded-full", inList ? "text-success" : "bg-accent-soft text-accent-text")} title={inList ? t("finance.inList") : t("finance.add")}>
                      {inList ? <Check className="size-4" /> : <Plus className="size-4" />}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Dialog>
  );
}
