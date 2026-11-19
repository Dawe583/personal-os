"use client";

import { Search } from "lucide-react";
import type { ReactNode } from "react";
import { useT } from "@/lib/i18n";
import { useUI } from "@/lib/ui";
import { cn } from "@/lib/utils";

/** Standard page frame: large title, optional subtitle and actions, then content. */
export function Page({
  title,
  subtitle,
  actions,
  children,
  wide,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  wide?: boolean;
  className?: string;
}) {
  const t = useT();
  const setPalette = useUI((s) => s.setPalette);
  return (
    <div className={cn("mx-auto w-full px-4 pt-[calc(env(safe-area-inset-top)+18px)] sm:px-6 lg:px-8 lg:pt-8", wide ? "max-w-[1400px]" : "max-w-[1180px]", className)}>
      <header className="mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-3 lg:mb-7">
        <div className="min-w-0 flex-1">
          {subtitle && <p className="mb-0.5 truncate text-[13px] font-medium text-fg-muted">{subtitle}</p>}
          <h1 className="truncate text-[28px] leading-tight font-semibold tracking-[-0.03em] lg:text-[32px]">{title}</h1>
        </div>
        <div className="flex items-center gap-2">
          {actions}
          <button
            type="button"
            onClick={() => setPalette(true)}
            aria-label={t("shell.search")}
            className="glass grid size-10 place-items-center rounded-xl text-fg-muted lg:hidden"
          >
            <Search className="size-[18px]" />
          </button>
        </div>
      </header>
      {children}
    </div>
  );
}
