"use client";

import { CaretDown, MagnifyingGlass, Plus, SidebarSimple, SlidersHorizontal } from "@/components/icons";
import { AnimatePresence, motion } from "motion/react";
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
import { resolvePrefs, toggleFolded } from "@/lib/nav-prefs";
import { useStaleModules } from "./CustomizeNav";
import { isActive, NAV, SETTINGS_NAV, SPACE_LABEL, useNavLayout, type NavItem } from "./nav";

export function Sidebar() {
  const t = useT();
  const pathname = usePathname();
  const collapsed = useStore((s) => s.settings.sidebarCollapsed);
  const setSettings = useStore((s) => s.setSettings);
  const openTasks = useStore((s) => s.tasks.filter((x) => x.status !== "done").length);
  const { setPalette, openCapture, setNavEditor } = useUI();
  const layout = useNavLayout();
  const stored = useStore((s) => s.settings.nav);
  const folded = stored?.folded ?? [];
  const stale = useStaleModules().length;
  const badgeFor = (n: NavItem) => (n.href === "/tasks" ? openTasks : undefined);
  const heading = "text-[10px] font-semibold tracking-[0.12em] text-fg-subtle uppercase";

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
        <section aria-label={t("shell.pinned")} className="flex flex-col gap-1">
        {!collapsed && (
          <div className="flex items-center justify-between pb-1 pl-3">
            <p className={heading}>{t("shell.pinned")}</p>
            <Tip label={t("nav.customize")} side="right">
              <button type="button" onClick={() => setNavEditor(true)} aria-label={t("nav.customize")} className="relative grid size-6 place-items-center rounded-md text-fg-subtle transition-colors hover:bg-fill hover:text-fg">
                <SlidersHorizontal weight="bold" className="size-3.5" />
                {stale > 0 && <span className="absolute top-0.5 right-0.5 size-1.5 rounded-full bg-warning" />}
              </button>
            </Tip>
          </div>
        )}
        {layout.pinned.map((n) => item(n, badgeFor(n)))}
        </section>
        {layout.spaces.filter((s) => s.items.length > 0).map((space) => {
          const open = collapsed || !folded.includes(space.id);
          return (
            <section key={space.id} aria-label={t(SPACE_LABEL[space.id])} className="flex flex-col gap-1">
              {collapsed ? <div className="mx-3 my-2 border-t border-hairline" /> : (
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setSettings({ nav: toggleFolded(resolvePrefs(NAV, stored), space.id) })}
                  className="group/space mt-4 flex h-6 items-center gap-1.5 rounded-md px-3 text-left hover:text-fg"
                >
                  <span className={cn(heading, "flex-1 group-hover/space:text-fg-muted")}>{t(SPACE_LABEL[space.id])}</span>
                  {!open && <span className="tabular text-[10px] text-fg-subtle">{space.items.length}</span>}
                  <CaretDown weight="bold" className={cn("size-3 text-fg-subtle transition-transform duration-200", !open && "-rotate-90")} />
                </button>
              )}
              <AnimatePresence initial={false}>
                {open && (
                  <motion.div key="items" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring.snappy} className="flex flex-col gap-1 overflow-hidden">
                    {space.items.map((n) => item(n, badgeFor(n)))}
                  </motion.div>
                )}
              </AnimatePresence>
            </section>
          );
        })}
        {!collapsed && stale > 0 && (
          <button type="button" onClick={() => setNavEditor(true)} data-testid="nav-stale-nudge" className="mx-1 mt-4 flex items-center gap-2 rounded-xl border border-dashed border-hairline-strong px-3 py-2 text-left text-[12px] text-fg-muted transition-colors hover:border-solid hover:bg-fill hover:text-fg">
            <span className="size-1.5 shrink-0 rounded-full bg-warning" />
            <span className="flex-1">{t("nav.staleCount", { count: stale })}</span>
            <span className="font-medium text-accent-text">{t("nav.review")}</span>
          </button>
        )}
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
