"use client";

import { MagnifyingGlass, Plus, SidebarSimple } from "@phosphor-icons/react";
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
        aria-current={active ? "page" : undefined}
        className={cn(
          "relative flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors",
          active ? "text-fg" : "text-fg-muted hover:bg-fill hover:text-fg",
          collapsed && "justify-center px-0",
        )}
      >
        {active && (
          <motion.span
            layoutId="sidebar-active"
            className="glass-pill absolute inset-0 rounded-xl"
            transition={spring.indicator}
          />
        )}
        <n.icon weight={active ? "duotone" : "regular"} className={cn("relative size-5 shrink-0", active && "text-accent-text")} />
        {!collapsed && <span className="relative flex-1 truncate">{t(n.label)}</span>}
        {!collapsed && badge ? <span className="tabular relative text-xs text-fg-subtle">{badge}</span> : null}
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
        "glass-strong fixed top-3 bottom-3 left-3 z-30 hidden flex-col rounded-[26px] p-3 transition-[width] duration-300 ease-[cubic-bezier(0.3,1.2,0.4,1)] lg:flex",
        collapsed ? "w-[68px]" : "w-(--sidebar-w)",
      )}
    >
      <div className={cn("flex h-11 items-center gap-2.5 px-1.5", collapsed && "justify-center px-0")}>
        <Logo className="size-8 shrink-0" />
        {!collapsed && <span className="flex-1 truncate text-[15px] font-semibold tracking-tight">Personal OS</span>}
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

      <div className={cn("mt-3 flex gap-2", collapsed && "flex-col")}>
        <button
          type="button"
          onClick={() => setPalette(true)}
          aria-label={t("shell.search")}
          aria-keyshortcuts="Meta+K Control+K"
          className={cn(
            "flex h-10 flex-1 items-center gap-2.5 rounded-xl border border-hairline bg-fill px-3 text-sm text-fg-subtle hover:bg-fill-strong hover:text-fg-muted",
            collapsed && "justify-center px-0",
          )}
        >
          <MagnifyingGlass weight="bold" className="size-4 shrink-0" />
          {!collapsed && (
            <>
              <span className="flex-1 text-left">{t("shell.search")}</span>
              <Kbd>⌘/Ctrl+K</Kbd>
            </>
          )}
        </button>
        <motion.button
          type="button"
          onClick={() => openCapture()}
          aria-label={t("capture.title")}
          whileTap={{ scale: 0.92 }}
          transition={spring.snappy}
          className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-accent-fg shadow-[0_1px_0_rgb(255_255_255/0.28)_inset,0_6px_16px_-8px_var(--accent)] hover:brightness-105"
        >
          <Plus weight="bold" className="size-[18px]" />
        </motion.button>
      </div>

      <nav aria-label={t("shell.navigation")} className="mt-4 flex flex-1 flex-col gap-0.5 overflow-y-auto scrollbar-none">
        {NAV.map((n) => item(n, n.href === "/tasks" ? openTasks : undefined))}
      </nav>

      <div className="flex flex-col gap-0.5">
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
