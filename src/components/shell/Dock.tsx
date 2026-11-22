"use client";

import { DotsThree } from "@/components/icons";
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
  return <motion.span layoutId="dock-active" className="absolute inset-0 rounded-xl bg-accent-soft" transition={spring.indicator} />;
}

export function Dock() {
  const t = useT();
  const pathname = usePathname();
  const { moreOpen, setMore } = useUI();
  const primary = NAV.filter((n) => n.primary);
  const secondary = [...NAV.filter((n) => !n.primary), SETTINGS_NAV];
  const lifeRoutes = new Set(["/journal", "/health", "/learning", "/people"]);
  const groups = [
    { label: t("shell.life"), items: secondary.filter((n) => lifeRoutes.has(n.href)) },
    { label: t("shell.work"), items: secondary.filter((n) => !lifeRoutes.has(n.href) && n.href !== SETTINGS_NAV.href) },
  ];
  const moreActive = secondary.some((n) => isActive(pathname, n.href));

  const link = (n: NavItem) => {
    const active = isActive(pathname, n.href);
    return (
      <ShellLink key={n.href} href={n.href} aria-current={active ? "page" : undefined} className={cn(cell, active ? "text-accent-text" : "text-fg-muted")}>
        {active && <ActivePill />}
        <n.icon aria-hidden weight={active ? "fill" : "duotone"} className="relative size-[22px]" />
        <span className="relative max-w-full truncate px-0.5">{t(n.label)}</span>
      </ShellLink>
    );
  };

  return (
    <>
      <nav
        aria-label={t("shell.navigation")}
        className="glass-strong fixed inset-x-3 z-30 mx-auto flex h-(--dock-h) max-w-lg items-stretch gap-0.5 rounded-[18px] p-1.5 lg:hidden"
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
          <DotsThree className="relative size-[21px]" />
          <span className="relative">{t("nav.more")}</span>
        </motion.button>
      </nav>

      <Dialog open={moreOpen} onOpenChange={setMore} title={t("nav.more")}>
        <div className="space-y-5">
          {groups.map((group) => <section key={group.label}>
            <h3 className="mb-2.5 text-[11px] font-semibold tracking-[0.08em] text-fg-subtle uppercase">{group.label}</h3>
            <div className="grid grid-cols-4 gap-1.5">
              {group.items.map((n) => {
                const active = isActive(pathname, n.href);
                return (
                  <ShellLink
                    key={n.href}
                    href={n.href}
                    onClick={() => setMore(false)}
                    aria-current={active ? "page" : undefined}
                    className={cn("flex min-w-0 flex-col items-center gap-2 rounded-2xl px-1 py-2.5 text-center text-[11px] leading-snug font-medium transition-[background,transform] hover:bg-fill active:scale-95", active ? "bg-accent-soft text-accent-text" : "text-fg")}
                  >
                    <span data-module-tone={n.tone} className="module-tile grid size-11 place-items-center rounded-[14px]"><n.icon aria-hidden weight={active ? "fill" : "duotone"} className="size-6" /></span>
                    {t(n.label)}
                  </ShellLink>
                );
              })}
            </div>
          </section>)}
          <ShellLink href={SETTINGS_NAV.href} onClick={() => setMore(false)} className="flex min-h-11 items-center gap-3 rounded-xl bg-fill px-3 text-sm font-medium"><SETTINGS_NAV.icon aria-hidden weight="duotone" className="size-5 text-fg-muted" />{t(SETTINGS_NAV.label)}</ShellLink>
        </div>
      </Dialog>
    </>
  );
}
