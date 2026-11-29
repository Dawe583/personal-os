"use client";

import { useEffect, useRef } from "react";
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

const heading = "text-[11px] font-semibold tracking-[0.06em] text-fg-subtle uppercase";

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
  const navRef = useRef<HTMLElement>(null);
  const badgeFor = (n: NavItem) => (n.href === "/tasks" ? openTasks : undefined);

  // Modules deep in a long list stay findable: the open one scrolls into view.
  useEffect(() => {
    const nav = navRef.current;
    const row = nav?.querySelector('[aria-current="page"]');
    if (!nav || !row) return;
    const a = nav.getBoundingClientRect(), r = row.getBoundingClientRect();
    if (r.top < a.top + 24 || r.bottom > a.bottom - 32) row.scrollIntoView({ block: "center" });
  }, [pathname]);

  const item = (n: NavItem, badge?: number) => {
    const active = isActive(pathname, n.href);
    const link = (
      <ShellLink
        key={n.href}
        href={n.href}
        aria-label={t(n.label)}
        aria-current={active ? "page" : undefined}
        className={cn(
          "group relative flex h-9 shrink-0 items-center gap-2.5 rounded-[10px] px-2 text-[13px] font-medium transition-colors duration-150",
          active ? "text-fg" : "text-fg-muted hover:bg-fill hover:text-fg",
          collapsed && "h-10 justify-center px-0",
        )}
      >
        {active && (
          <motion.span
            layoutId="sidebar-active"
            transition={spring.indicator}
            className="nav-active absolute inset-0 rounded-[10px]"
          />
        )}
        <span
          data-module-tone={n.tone}
          className={cn("nav-icon relative grid size-7 shrink-0 place-items-center rounded-lg transition-[background,transform] duration-200 group-active:scale-90", active ? "module-tile" : "group-hover:bg-fill")}
        >
          <n.icon aria-hidden weight={active ? "fill" : "duotone"} className="size-[18px]" />
        </span>
        {!collapsed && <span className="relative flex-1 truncate">{t(n.label)}</span>}
        {!collapsed && badge ? <span className={cn("tabular relative min-w-5 rounded-md px-1.5 py-0.5 text-center text-[11px] font-semibold", active ? "bg-accent text-accent-fg" : "bg-fill text-fg-muted")}>{badge}</span> : null}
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
        "workspace-sidebar fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-hairline bg-bg-elevated px-3 pt-3 pb-2 transition-[width] duration-200 lg:flex",
        collapsed ? "w-[68px]" : "w-(--sidebar-w)",
      )}
    >
      <div className={cn("flex h-12 items-center gap-2.5 px-1", collapsed && "justify-center px-0")}>
        <Logo className="size-8 shrink-0 shadow-sm ring-1 ring-white/10" />
        {!collapsed && <div className="min-w-0 flex-1"><p className="truncate text-[15px] font-semibold tracking-tight">Personal OS</p><p className="mt-0.5 truncate text-[11px] font-medium text-fg-subtle">{t("shell.workspace")}</p></div>}
        {!collapsed && (
          <Tip label={t("shell.collapse")} side="right">
            <button
              type="button"
              onClick={() => setSettings({ sidebarCollapsed: true })}
              aria-label={t("shell.collapse")}
              className="grid size-8 place-items-center rounded-lg text-fg-subtle transition-colors hover:bg-fill hover:text-fg"
            >
              <SidebarSimple className="size-[18px]" />
            </button>
          </Tip>
        )}
      </div>

      <div className={cn("mt-3 flex gap-2", collapsed && "flex-col")}>
        <button
          type="button"
          onClick={() => setPalette(true)}
          aria-label={t("shell.search")}
          aria-keyshortcuts="Meta+K Control+K"
          className={cn(
            "flex h-10 min-w-0 flex-1 items-center gap-2 rounded-[10px] border border-hairline bg-glass px-3 text-[13px] text-fg-muted shadow-[inset_0_1px_0_var(--specular)] transition-colors hover:border-hairline-strong hover:text-fg",
            collapsed && "justify-center px-0",
          )}
        >
          <MagnifyingGlass weight="bold" className="size-4 shrink-0" />
          {!collapsed && (
            <>
              <span className="flex-1 truncate text-left">{t("shell.search")}</span>
              <Kbd>⌘ K</Kbd>
            </>
          )}
        </button>
        <Tip label={t("capture.title")} side="right">
          <motion.button
            type="button"
            onClick={() => openCapture()}
            aria-label={t("capture.title")}
            whileTap={{ scale: 0.9 }}
            transition={spring.snappy}
            className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-accent text-accent-fg shadow-accent transition-[filter] hover:brightness-110"
          >
            <Plus weight="bold" className="size-[18px]" />
          </motion.button>
        </Tip>
      </div>

      <nav
        ref={navRef}
        aria-label={t("shell.navigation")}
        className="nav-scroll -mx-3 mt-3 flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pt-2 pb-6 [scrollbar-color:var(--hairline-strong)_transparent] [scrollbar-width:thin]"
      >
        <section aria-label={t("shell.pinned")} className="flex flex-col gap-0.5">
          {!collapsed && (
            <div className="flex h-7 items-center justify-between pr-0.5 pl-2">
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
          const holdsActive = space.items.some((n) => isActive(pathname, n.href));
          return (
            <section key={space.id} aria-label={t(SPACE_LABEL[space.id])} className="flex flex-col gap-0.5">
              {collapsed ? <div className="mx-3 my-2.5 border-t border-hairline" /> : (
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setSettings({ nav: toggleFolded(resolvePrefs(NAV, stored), space.id) })}
                  className="group/space mt-4 flex h-7 items-center gap-1.5 rounded-lg pr-1.5 pl-2 text-left transition-colors hover:bg-fill"
                >
                  <span className={cn(heading, "transition-colors group-hover/space:text-fg-muted")}>{t(SPACE_LABEL[space.id])}</span>
                  <motion.span animate={{ rotate: open ? 0 : -90 }} transition={spring.snappy} className="grid text-fg-subtle opacity-0 transition-opacity group-hover/space:opacity-100 group-focus-visible/space:opacity-100 data-[folded=true]:opacity-100" data-folded={!open}>
                    <CaretDown weight="bold" className="size-2.5" />
                  </motion.span>
                  <span className="flex-1" />
                  <AnimatePresence initial={false}>
                    {!open && (
                      <motion.span
                        key="peek"
                        initial={{ opacity: 0, x: 6 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: 6 }}
                        transition={spring.snappy}
                        className="flex items-center gap-1.5"
                      >
                        <span aria-hidden className="flex -space-x-1.5">
                          {space.items.slice(0, 3).map((n) => (
                            <span key={n.href} data-module-tone={n.tone} className="module-tile grid size-5 place-items-center rounded-[6px] ring-2 ring-bg-elevated">
                              <n.icon weight="fill" className="size-3" />
                            </span>
                          ))}
                        </span>
                        <span className={cn("tabular min-w-4 text-right text-[11px] font-medium", holdsActive ? "text-accent-text" : "text-fg-subtle")}>{space.items.length}</span>
                      </motion.span>
                    )}
                  </AnimatePresence>
                </button>
              )}
              <AnimatePresence initial={false}>
                {open && (
                  <motion.div
                    key="items"
                    initial={{ height: 0, opacity: 0, filter: "blur(2px)" }}
                    animate={{ height: "auto", opacity: 1, filter: "blur(0px)" }}
                    exit={{ height: 0, opacity: 0, filter: "blur(2px)" }}
                    transition={spring.gentle}
                    className="-mx-1 flex flex-col gap-0.5 overflow-hidden px-1"
                  >
                    {space.items.map((n) => item(n, badgeFor(n)))}
                  </motion.div>
                )}
              </AnimatePresence>
            </section>
          );
        })}
        {!collapsed && stale > 0 && (
          <button type="button" onClick={() => setNavEditor(true)} data-testid="nav-stale-nudge" className="mt-5 flex items-center gap-2 rounded-[10px] border border-dashed border-hairline-strong px-3 py-2 text-left text-[12px] text-fg-muted transition-colors hover:border-solid hover:bg-fill hover:text-fg">
            <span className="size-1.5 shrink-0 rounded-full bg-warning" />
            <span className="flex-1">{t("nav.staleCount", { count: stale })}</span>
            <span className="font-medium text-accent-text">{t("nav.review")}</span>
          </button>
        )}
      </nav>

      <div className="flex flex-col gap-0.5 border-t border-hairline pt-2">
        {collapsed && (
          <Tip label={t("shell.expand")} side="right">
            <button
              type="button"
              onClick={() => setSettings({ sidebarCollapsed: false })}
              aria-label={t("shell.expand")}
              className="grid h-10 place-items-center rounded-[10px] text-fg-subtle transition-colors hover:bg-fill hover:text-fg"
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
