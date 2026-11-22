"use client";

import { MagnifyingGlass, Plus, SidebarSimple } from "@/components/icons";
import { motion } from "motion/react";
import { usePathname } from "next/navigation";
import { Kbd } from "@/components/ui/primitives";
import { Tip } from "@/components/ui/overlays";
import { useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import { spring } from "@/lib/motion";
import { useUI } from "@/lib/ui";
import { cn } from "@/lib/utils";
import { Logo } from "./Logo";
import { ShellLink } from "./ShellLink";
import { isActive, NAV, SETTINGS_NAV, type NavItem } from "./nav";

export function Sidebar() {
  const t = useT();
  const pathname = usePathname();
  const collapsed = useStore((s) => s.settings.sidebarCollapsed);
  const setSettings = useStore((s) => s.setSettings);
  const openTasks = useStore((s) => s.tasks.filter((x) => x.status !== "done").length);
  const { setPalette, openCapture } = useUI();

  const item = (n: NavItem, badge?: number) => {
    const active = isActive(pathname, n.href);
    const link = (
      <ShellLink
        key={n.href}
        href={n.href}
        aria-label={t(n.label)}
        aria-current={active ? "page" : undefined}
        className={cn(
          "group relative flex h-10 shrink-0 items-center gap-3 rounded-xl px-3 text-[13px] font-medium transition-colors",
          active ? "text-accent-text" : "text-fg-muted hover:bg-fill hover:text-fg",
          collapsed && "justify-center px-0",
        )}
      >
        {active && (
          <motion.span
            layoutId="sidebar-active"
            transition={spring.indicator}
            className="absolute inset-0 rounded-[10px] bg-accent-soft shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--accent)_14%,transparent)]"
          >
            <span className="absolute top-1/2 left-0 h-5 w-[3px] -translate-y-1/2 rounded-full bg-accent" />
          </motion.span>
        )}
        <span data-module-tone={n.tone} className={cn("nav-icon relative grid size-7 shrink-0 place-items-center rounded-lg transition-colors", active ? "bg-accent/15" : "group-hover:bg-fill-strong")}>
          <n.icon aria-hidden weight="duotone" className="size-5" />
        </span>
        {!collapsed && <span className="relative flex-1 truncate">{t(n.label)}</span>}
        {!collapsed && badge ? <span className="tabular relative min-w-5 rounded-md bg-fill px-1.5 py-0.5 text-center text-[11px] text-fg-muted">{badge}</span> : null}
      </ShellLink>
    );
    return collapsed ? (
      <Tip key={n.href} label={t(n.label)} side="right">
        {link}
      </Tip>
    ) : (
      link
    );
  };

  return (
    <aside
      className={cn(
        "workspace-sidebar fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-hairline bg-bg-elevated p-3 transition-[width] duration-200 lg:flex",
        collapsed ? "w-[68px]" : "w-(--sidebar-w)",
      )}
    >
      <div className={cn("flex h-14 items-center gap-2.5 px-1.5", collapsed && "justify-center px-0")}>
        <Logo className="size-8 shrink-0 shadow-sm ring-1 ring-white/10" />
        {!collapsed && <div className="min-w-0 flex-1"><p className="truncate text-[15px] font-semibold tracking-tight">Personal OS</p><p className="mt-0.5 truncate text-[10px] font-medium text-fg-subtle">{t("shell.workspace")}</p></div>}
        {!collapsed && (
          <button
            type="button"
            onClick={() => setSettings({ sidebarCollapsed: true })}
            aria-label={t("shell.collapse")}
            className="grid size-8 place-items-center rounded-lg text-fg-subtle hover:bg-fill hover:text-fg"
          >
            <SidebarSimple className="size-[18px]" />
          </button>
        )}
      </div>

      <div className="mt-4 flex flex-col gap-2">
        <button
          type="button"
          onClick={() => setPalette(true)}
          aria-label={t("shell.search")}
          aria-keyshortcuts="Meta+K Control+K"
          className={cn(
            "flex h-10 items-center gap-2 rounded-[10px] border border-hairline bg-glass px-3 text-[13px] text-fg-muted shadow-[inset_0_1px_0_var(--specular)] transition-colors hover:border-hairline-strong hover:text-fg",
            collapsed && "justify-center px-0",
          )}
        >
          <MagnifyingGlass weight="bold" className="size-4 shrink-0" />
          {!collapsed && (
            <>
              <span className="flex-1 text-left">{t("shell.search")}</span>
              <Kbd>⌘ K</Kbd>
            </>
          )}
        </button>
        <motion.button
          type="button"
          onClick={() => openCapture()}
          aria-label={t("capture.title")}
          whileTap={{ scale: 0.92 }}
          transition={spring.snappy}
          className="flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-accent px-2 text-[13px] font-semibold text-accent-fg shadow-accent transition-[filter] hover:brightness-110"
        >
          <Plus weight="bold" className="size-[18px]" />
          {!collapsed && <span className="truncate">{t("capture.title")}</span>}
        </motion.button>
      </div>

      <nav aria-label={t("shell.navigation")} className="mt-5 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto [scrollbar-gutter:stable] [scrollbar-color:var(--fg-subtle)_transparent]">
        {!collapsed && <p className="px-3 pb-1 text-[10px] font-semibold tracking-[0.12em] text-fg-subtle uppercase">{t("shell.everyday")}</p>}
        {NAV.filter((n) => n.primary).map((n) => item(n, n.href === "/tasks" ? openTasks : undefined))}
        {collapsed ? <div className="mx-3 my-2 border-t border-hairline" /> : <p className="px-3 pt-5 pb-1 text-[10px] font-semibold tracking-[0.12em] text-fg-subtle uppercase">{t("shell.explore")}</p>}
        {NAV.filter((n) => !n.primary).map((n) => item(n))}
      </nav>

      <div className="mt-3 flex flex-col gap-0.5 border-t border-hairline pt-3">
        {collapsed && (
          <Tip label={t("shell.expand")} side="right">
            <button
              type="button"
              onClick={() => setSettings({ sidebarCollapsed: false })}
              aria-label={t("shell.expand")}
              className="grid h-10 place-items-center rounded-xl text-fg-subtle hover:bg-fill hover:text-fg"
            >
              <SidebarSimple weight="fill" className="size-[18px]" />
            </button>
          </Tip>
        )}
        {item(SETTINGS_NAV)}
      </div>
    </aside>
  );
}
