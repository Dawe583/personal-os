"use client";

import { DotsThreeOutline, Plus } from "@phosphor-icons/react";
import { motion } from "motion/react";
import { usePathname } from "next/navigation";
import { Dialog } from "@/components/ui/overlays";
import { useT } from "@/lib/i18n";
import { spring } from "@/lib/motion";
import { useUI } from "@/lib/ui";
import { cn } from "@/lib/utils";
import { ShellLink } from "./ShellLink";
import { isActive, NAV, SETTINGS_NAV, type NavItem } from "./nav";

const cell = "relative flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl text-[10.5px] font-medium transition-colors";

function ActivePill() {
  return <motion.span layoutId="dock-active" className="glass-pill absolute inset-0 rounded-[20px]" transition={spring.indicator} />;
}

export function Dock() {
  const t = useT();
  const pathname = usePathname();
  const { moreOpen, setMore, openCapture } = useUI();
  const primary = NAV.filter((n) => n.primary);
  const secondary = [...NAV.filter((n) => !n.primary), SETTINGS_NAV];
  const moreActive = secondary.some((n) => isActive(pathname, n.href));
  const half = Math.ceil(primary.length / 2);

  const link = (n: NavItem) => {
    const active = isActive(pathname, n.href);
    return (
      <ShellLink key={n.href} href={n.href} aria-current={active ? "page" : undefined} className={cn(cell, active ? "text-accent-text" : "text-fg-muted")}>
        {active && <ActivePill />}
        <motion.span className="relative grid place-items-center" animate={{ scale: active ? 1.08 : 1, y: active ? -1 : 0 }} transition={spring.snappy}>
          <n.icon weight={active ? "fill" : "regular"} className="size-[22px]" />
        </motion.span>
        <span className="relative max-w-full truncate px-0.5">{t(n.label)}</span>
      </ShellLink>
    );
  };

  return (
    <>
      <nav
        aria-label={t("shell.navigation")}
        className="glass-strong fixed inset-x-3 z-30 flex h-(--dock-h) items-stretch gap-0.5 rounded-[26px] p-1.5 lg:hidden"
        style={{ bottom: "calc(env(safe-area-inset-bottom) + 10px)" }}
      >
        {primary.slice(0, half).map(link)}
        {/* Capture sits in the centre of the dock, so it never covers page content. */}
        <div className="grid w-14 shrink-0 place-items-center">
          <motion.button
            type="button"
            onClick={() => openCapture()}
            aria-label={t("capture.title")}
            whileTap={{ scale: 0.88 }}
            transition={spring.bouncy}
            className="grid size-12 place-items-center rounded-full bg-accent text-accent-fg shadow-[0_1px_0_rgb(255_255_255/0.32)_inset,0_10px_22px_-8px_var(--accent)]"
          >
            <Plus weight="bold" className="size-[22px]" />
          </motion.button>
        </div>
        {primary.slice(half).map(link)}
        <button type="button" onClick={() => setMore(true)} aria-haspopup="dialog" className={cn(cell, moreActive ? "text-accent-text" : "text-fg-muted")}>
          {moreActive && <ActivePill />}
          <DotsThreeOutline weight={moreActive ? "fill" : "regular"} className="relative size-[22px]" />
          <span className="relative max-w-full truncate px-0.5">{t("nav.more")}</span>
        </button>
      </nav>

      <Dialog open={moreOpen} onOpenChange={setMore} title={t("nav.more")}>
        <div className="grid grid-cols-3 gap-2.5">
          {secondary.map((n) => {
            const active = isActive(pathname, n.href);
            return (
              <ShellLink
                key={n.href}
                href={n.href}
                onClick={() => setMore(false)}
                className={cn("glass-soft flex flex-col items-center gap-2 rounded-2xl px-2 py-4 text-[13px] font-medium transition-transform active:scale-95", active ? "text-accent-text" : "text-fg")}
              >
                <n.icon weight={active ? "fill" : "duotone"} className="size-7" />
                {t(n.label)}
              </ShellLink>
            );
          })}
        </div>
      </Dialog>
    </>
  );
}
