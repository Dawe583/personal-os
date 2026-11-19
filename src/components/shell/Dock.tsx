"use client";

import { Ellipsis, Plus } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Dialog } from "@/components/ui/overlays";
import { useT } from "@/lib/i18n";
import { useUI } from "@/lib/ui";
import { cn } from "@/lib/utils";
import { isActive, NAV, SETTINGS_NAV } from "./nav";

export function Dock() {
  const t = useT();
  const pathname = usePathname();
  const { moreOpen, setMore, openCapture } = useUI();
  const primary = NAV.filter((n) => n.primary);
  const secondary = [...NAV.filter((n) => !n.primary), SETTINGS_NAV];
  const moreActive = secondary.some((n) => isActive(pathname, n.href));

  const cell = "relative flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl text-[10.5px] font-medium";

  return (
    <>
      {/* The assistant composer occupies the FAB's bottom-right area above the dock. */}
      {pathname !== "/assistant" && <button
        type="button"
        onClick={() => openCapture()}
        aria-label={t("capture.title")}
        className="fixed right-4 z-30 grid size-14 place-items-center rounded-full bg-accent text-accent-fg shadow-[0_1px_0_rgb(255_255_255/0.3)_inset,0_12px_28px_-10px_var(--accent)] transition-transform active:scale-90 lg:hidden"
        style={{ bottom: "calc(var(--dock-h) + env(safe-area-inset-bottom) + 22px)" }}
      >
        <Plus className="size-6" strokeWidth={2.4} />
      </button>}

      <nav
        aria-label={t("shell.navigation")}
        className="glass-strong fixed inset-x-3 z-30 flex h-(--dock-h) items-stretch gap-0.5 rounded-[26px] p-1.5 lg:hidden"
        style={{ bottom: "calc(env(safe-area-inset-bottom) + 10px)" }}
      >
        {primary.map((n) => {
          const active = isActive(pathname, n.href);
          return (
            <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined} className={cn(cell, active ? "text-accent-text" : "text-fg-muted")}>
              {active && <motion.span layoutId="dock-active" className="absolute inset-0 rounded-[20px] bg-fill-strong" transition={{ type: "spring", stiffness: 480, damping: 38 }} />}
              <n.icon className="relative size-[22px]" strokeWidth={active ? 2.2 : 1.8} />
              <span className="relative max-w-full truncate px-1">{t(n.label)}</span>
            </Link>
          );
        })}
        <button type="button" onClick={() => setMore(true)} aria-haspopup="dialog" className={cn(cell, moreActive ? "text-accent-text" : "text-fg-muted")}>
          {moreActive && <motion.span layoutId="dock-active" className="absolute inset-0 rounded-[20px] bg-fill-strong" transition={{ type: "spring", stiffness: 480, damping: 38 }} />}
          <Ellipsis className="relative size-[22px]" strokeWidth={moreActive ? 2.2 : 1.8} />
          <span className="relative">{t("nav.more")}</span>
        </button>
      </nav>

      <Dialog open={moreOpen} onOpenChange={setMore} title={t("nav.more")}>
        <div className="grid grid-cols-3 gap-2.5">
          {secondary.map((n) => {
            const active = isActive(pathname, n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                onClick={() => setMore(false)}
                className={cn("glass-soft flex flex-col items-center gap-2 rounded-2xl px-2 py-4 text-[13px] font-medium", active ? "text-accent-text" : "text-fg")}
              >
                <n.icon className="size-6" strokeWidth={1.8} />
                {t(n.label)}
              </Link>
            );
          })}
        </div>
      </Dialog>
    </>
  );
}
