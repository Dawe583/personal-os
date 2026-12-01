"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, CaretDown } from "@/components/icons";
import { plural, useLocale, useT } from "@/lib/i18n";
import { navigateOffline } from "@/lib/pwa";
import { cn } from "@/lib/utils";

export type AttentionItem = { href: string; label: ReactNode; urgent?: boolean };

/** One disclosure instead of a stack of banners above the day's work. */
export function AttentionPanel({ items }: { items: AttentionItem[] }) {
  const t = useT();
  const locale = useLocale();
  if (!items.length) return null;
  const count = plural(locale, items.length, [
    t("today.attention.one", { n: items.length }),
    t("today.attention.few", { n: items.length }),
    t("today.attention.many", { n: items.length }),
  ]);
  const urgent = items.find((item) => item.urgent);
  return (
    <details className="attention-panel glass overflow-hidden rounded-(--radius-card) lg:col-span-12">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 focus-visible:-outline-offset-4 sm:px-5 [&::-webkit-details-marker]:hidden">
        <span aria-hidden className={cn("attention-indicator size-2 shrink-0 rounded-full", urgent ? "bg-danger" : "bg-warning")} />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-sm font-semibold">{t("today.attention.title")}</span>
            <span className="text-xs text-fg-muted">{count}</span>
          </span>
          <span className="mt-0.5 block truncate text-xs text-fg-muted">{urgent?.label ?? items[0].label}</span>
        </span>
        <CaretDown aria-hidden className="attention-chevron size-4 shrink-0 text-fg-muted transition-transform" />
      </summary>
      <div className="today-signals grid border-t border-hairline sm:grid-cols-2">
        {items.map((item, index) => (
          <Link
            key={`${item.href}-${index}`}
            href={item.href}
            onNavigate={(event) => { if (navigateOffline(item.href)) event.preventDefault(); }}
            className="flex min-h-12 items-center gap-3 border-b border-hairline bg-bg-elevated px-4 py-3 text-[13px] leading-relaxed text-fg transition-colors hover:bg-fill focus-visible:-outline-offset-4 sm:px-5"
          >
            <span className="min-w-0 flex-1 wrap-anywhere">{item.label}</span>
            <ArrowRight aria-hidden className={cn("size-4 shrink-0", item.urgent ? "text-danger" : "text-fg-subtle")} />
          </Link>
        ))}
      </div>
    </details>
  );
}
