"use client";

import { CaretRight, MagnifyingGlass, Plus } from "@/components/icons";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import type { ReactNode } from "react";
import { spring } from "@/lib/motion";
import { useT } from "@/lib/i18n";
import { useUI } from "@/lib/ui";
import { cn } from "@/lib/utils";
import { isActive, NAV, SETTINGS_NAV, EXTRA_NAV, SPACE_LABEL, WORKSPACE_SUBPAGE_LABEL } from "./nav";
import { ShellLink } from "./ShellLink";

const headerTool = "grid size-11 shrink-0 place-items-center rounded-xl transition-colors";

/** Standard page frame: large title, optional subtitle and actions, then content. */
export function Page({
  title,
  subtitle,
  actions,
  mobileActions,
  hideActionsOnMobile,
  hideCaptureOnMobile,
  children,
  wide,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  /** Compact actions that stay in the mobile title row beside search and capture. */
  mobileActions?: ReactNode;
  /** Hide the secondary action row on phones when mobileActions carries the essential action. */
  hideActionsOnMobile?: boolean;
  /** Hide the global quick-capture button on phones when module actions already provide the primary creation action. */
  hideCaptureOnMobile?: boolean;
  children: ReactNode;
  wide?: boolean;
  className?: string;
}) {
  const t = useT();
  const setPalette = useUI((s) => s.setPalette);
  const openCapture = useUI((s) => s.openCapture);
  const pathname = usePathname() ?? "/";
  const current = [...NAV, ...EXTRA_NAV, SETTINGS_NAV].find((item) => isActive(pathname, item.href));
  const childLabel = WORKSPACE_SUBPAGE_LABEL[pathname];
  const currentLabel = current ? t(current.label) : t("shell.workspace");
  const PageIcon = current?.icon;
  return (
    <div data-module-tone={current?.tone} className={cn("workspace-page mx-auto w-full px-4 pt-[calc(env(safe-area-inset-top)+12px)] sm:px-6 sm:pt-[calc(env(safe-area-inset-top)+18px)] lg:px-9 lg:pt-7", wide ? "max-w-[1480px]" : "max-w-[1280px]", className)}>
      <nav aria-label={t("shell.breadcrumb")} className="mb-5 hidden border-b border-hairline pb-3 text-xs font-medium text-fg-subtle lg:block">
        <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {pathname !== "/" && (
            <li><ShellLink href="/" className="transition-colors hover:text-fg">Personal OS</ShellLink></li>
          )}
          <li className="flex items-center gap-2">
            {pathname !== "/" && <CaretRight aria-hidden className="size-3.5" />}
            {current && childLabel
              ? <ShellLink href={current.href} className="transition-colors hover:text-fg">{currentLabel}</ShellLink>
              : <span aria-current="page" className="text-fg-muted">{pathname === "/" ? `Personal OS · ${currentLabel}` : currentLabel}</span>}
          </li>
          {childLabel && (
            <li className="flex items-center gap-2 text-fg-muted"><CaretRight aria-hidden className="size-3.5" /><span aria-current="page">{t(childLabel)}</span></li>
          )}
        </ol>
      </nav>
      <motion.header initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={spring.gentle} className="page-heading mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 sm:mb-6 sm:gap-4 lg:mb-8">
        <div className="page-heading-title flex min-w-0 flex-1 items-center gap-2.5 sm:min-w-[200px] sm:gap-3.5">
          {PageIcon && <span className="page-icon hidden size-10 shrink-0 place-items-center rounded-[11px] min-[380px]:grid sm:size-13 sm:rounded-[17px]"><PageIcon aria-hidden weight="duotone" className="size-5 sm:size-7" /></span>}
          <div className="min-w-0">
            {current && pathname !== "/" && <p className="page-eyebrow mb-1.5 flex items-center gap-2 text-[10px] font-semibold tracking-[0.12em] uppercase">{t(SPACE_LABEL[current.space])}</p>}
            <h1 className="text-[22px] leading-[1.2] font-semibold tracking-[-0.045em] wrap-anywhere text-fg sm:text-[27px] lg:text-[32px]">{title}</h1>
            {subtitle && <p className="mt-1 text-xs leading-relaxed font-medium wrap-anywhere text-fg-muted sm:mt-1.5 sm:text-[13px]">{subtitle}</p>}
          </div>
          <div className={cn("ml-auto flex shrink-0 items-center gap-1.5 self-start", pathname === "/" ? "lg:self-center" : "lg:hidden")}>
            <button type="button" onClick={() => setPalette(true)} aria-label={t("shell.search")} title={t("shell.search")} className={cn(headerTool, "glass text-fg-muted hover:text-fg lg:hidden")}>
              <MagnifyingGlass aria-hidden weight="bold" className="size-[18px]" />
            </button>
            {mobileActions && <div className="contents sm:hidden">{mobileActions}</div>}
            <button type="button" onClick={() => openCapture()} aria-label={t("capture.title")} title={t("capture.title")} className={cn(headerTool, "bg-accent text-accent-fg shadow-accent hover:brightness-110", hideCaptureOnMobile && "max-sm:hidden", pathname === "/" && "lg:flex lg:w-auto lg:items-center lg:gap-2 lg:px-3 lg:text-sm lg:font-semibold")}>
              <Plus aria-hidden weight="bold" className="size-[18px]" />
              <span className={cn("hidden", pathname === "/" && "lg:inline")}>{t("capture.title")}</span>
            </button>
          </div>
        </div>
        <div className={cn("page-heading-actions flex max-w-full min-w-0 flex-wrap items-center gap-2 empty:hidden max-sm:w-full max-sm:justify-end", hideActionsOnMobile && "max-sm:hidden")}>
          {actions}
        </div>
      </motion.header>
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring.gentle, delay: 0.04 }}>
        {children}
      </motion.div>
    </div>
  );
}
