"use client";

import { CaretDown, DotsThree, SlidersHorizontal } from "@/components/icons";
import { useState } from "react";
import { motion } from "motion/react";
import { usePathname } from "next/navigation";
import { Dialog } from "@/components/ui/overlays";
import { useT } from "@/lib/i18n";
import { spring } from "@/lib/motion";
import { useUI } from "@/lib/ui";
import { cn } from "@/lib/utils";
import { ShellLink } from "./ShellLink";
import { isActive, NAV, SETTINGS_NAV, SPACE_LABEL, useNavLayout, type NavItem } from "./nav";

const cell = "relative flex h-full min-h-[44px] min-w-11 grow basis-auto flex-col items-center justify-center gap-1 rounded-xl text-[10.5px] sm:rounded-2xl sm:text-[11px] font-medium transition-colors";

function ActivePill() {
  return <motion.span layoutId="dock-active" className="dock-active absolute inset-0 rounded-xl bg-accent-soft" transition={spring.indicator} />;
}

export function Dock() {
  const t = useT();
  const pathname = usePathname();
  const { moreOpen, setMore, setNavEditor } = useUI();
  const [showHidden, setShowHidden] = useState(false);
  const layout = useNavLayout();
  const primary = layout.dock;
  const docked = new Set(primary.map((n) => n.href));
  const groups = [
    { label: t("shell.pinned"), items: layout.pinned.filter((n) => !docked.has(n.href)) },
    ...layout.spaces.map((s) => ({ label: t(SPACE_LABEL[s.id]), items: s.items })),
  ].filter((g) => g.items.length > 0);
  const moreActive = !primary.some((n) => isActive(pathname, n.href)) && [...NAV, SETTINGS_NAV].some((n) => isActive(pathname, n.href));

  const link = (n: NavItem) => {
    const active = isActive(pathname, n.href);
    return (
      <ShellLink key={n.href} href={n.href} aria-current={active ? "page" : undefined} className={cn(cell, active ? "text-accent-text" : "text-fg-muted")}>
        {active && <ActivePill />}
        <n.icon aria-hidden weight={active ? "fill" : "duotone"} className="relative size-5 sm:size-[22px]" />
        <span className="relative max-w-full truncate px-0.5">{t(n.label)}</span>
      </ShellLink>
    );
  };

  const tile = (n: NavItem) => {
    const active = isActive(pathname, n.href);
    return (
      <ShellLink
        key={n.href}
        href={n.href}
        onClick={() => setMore(false)}
        aria-current={active ? "page" : undefined}
        className={cn("flex min-w-0 flex-col items-center gap-2 rounded-2xl px-1 py-2.5 text-center text-[11px] leading-snug font-medium transition-[background,transform] hover:bg-fill active:scale-95", active ? "bg-accent-soft text-accent-text" : "text-fg")}
      >
        <span data-module-tone={n.tone} className="module-tile grid size-10 place-items-center rounded-[11px] sm:size-11 sm:rounded-[14px]"><n.icon aria-hidden weight={active ? "fill" : "duotone"} className="size-5 sm:size-6" /></span>
        {t(n.label)}
      </ShellLink>
    );
  };

  return (
    <>
      <nav
        aria-label={t("shell.navigation")}
        className="workspace-dock glass-strong fixed inset-x-3 z-30 mx-auto flex h-(--dock-h) max-w-lg items-stretch gap-0.5 rounded-[16px] p-1.5 sm:rounded-[18px] lg:hidden"
        style={{ bottom: "calc(env(safe-area-inset-bottom) + 10px)" }}
      >
        {primary.map(link)}
        <motion.button
          type="button"
          onClick={() => setMore(true)}
          aria-label={t("nav.more")}
          aria-haspopup="dialog"
          whileTap={{ scale: 0.96 }}
          transition={spring.snappy}
          className={cn(cell, moreActive ? "text-accent-text" : "text-fg-muted")}
        >
          {moreActive && <ActivePill />}
          <DotsThree aria-hidden className="relative size-[21px]" />
          <span className="relative">{t("nav.more")}</span>
        </motion.button>
      </nav>

      <Dialog open={moreOpen} onOpenChange={setMore} title={t("nav.more")}>
        <div className="space-y-5">
          {groups.map((group) => <section key={group.label}>
            <h3 className="mb-2.5 text-[11px] font-semibold tracking-[0.08em] text-fg-subtle uppercase">{group.label}</h3>
            <div className="grid grid-cols-4 gap-1.5">{group.items.map(tile)}</div>
          </section>)}
          {layout.hidden.length > 0 && <section>
            <button type="button" aria-expanded={showHidden} onClick={() => setShowHidden(!showHidden)} className="mb-2.5 flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.08em] text-fg-subtle uppercase">
              {t("shell.hidden")} <span className="tabular">{layout.hidden.length}</span>
              <CaretDown weight="bold" className={cn("size-3 transition-transform", !showHidden && "-rotate-90")} />
            </button>
            {showHidden && <div className="grid grid-cols-4 gap-1.5 opacity-75">{layout.hidden.map(tile)}</div>}
          </section>}
          <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => setNavEditor(true)} className="flex min-h-11 items-center gap-3 rounded-xl bg-fill px-3 text-sm font-medium"><SlidersHorizontal aria-hidden weight="bold" className="size-5 text-fg-muted" />{t("nav.customize")}</button>
          <ShellLink href={SETTINGS_NAV.href} onClick={() => setMore(false)} className="flex min-h-11 items-center gap-3 rounded-xl bg-fill px-3 text-sm font-medium"><SETTINGS_NAV.icon aria-hidden weight="duotone" className="size-5 text-fg-muted" />{t(SETTINGS_NAV.label)}</ShellLink>
          </div>
        </div>
      </Dialog>
    </>
  );
}
