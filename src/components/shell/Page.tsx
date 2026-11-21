"use client";

import { MagnifyingGlass } from "@/components/icons";
import { motion } from "motion/react";
import type { ReactNode } from "react";
import { spring } from "@/lib/motion";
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
      <motion.header initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={spring.gentle} className="mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b border-hairline pb-5 lg:mb-7 lg:pb-6">
        <div className="min-w-0 flex-1">
          {subtitle && <p className="mb-1 text-[13px] font-medium tracking-[-0.005em] text-fg-muted">{subtitle}</p>}
          <h1 className="bg-[linear-gradient(180deg,var(--fg)_40%,color-mix(in_oklab,var(--fg)_72%,transparent))] bg-clip-text text-[26px] leading-[1.2] font-semibold tracking-[-0.035em] wrap-anywhere text-transparent lg:text-[30px]">{title}</h1>
        </div>
        <div className="flex max-w-full flex-wrap items-center gap-2">
          {actions}
          <button
            type="button"
            onClick={() => setPalette(true)}
            aria-label={t("shell.search")}
            className="glass grid size-10 place-items-center rounded-xl text-fg-muted transition-transform active:scale-95 lg:hidden"
          >
            <MagnifyingGlass weight="bold" className="size-[18px]" />
          </button>
        </div>
      </motion.header>
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring.gentle, delay: 0.04 }}>
        {children}
      </motion.div>
    </div>
  );
}
