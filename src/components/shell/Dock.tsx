"use client";

import { CaretDown, DotsThree, MagnifyingGlass, SlidersHorizontal, X } from "@/components/icons";
import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { usePathname } from "next/navigation";
import { Dialog } from "@/components/ui/overlays";
import { matches } from "@/lib/domain";
import { resolvePrefs } from "@/lib/nav-prefs";
import { useStore } from "@/lib/store";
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
  const moreTrigger = useRef<HTMLButtonElement>(null);
  const layout = useNavLayout();
  const primary = layout.dock;
  const moreActive = !primary.some((n) => isActive(pathname, n.href)) && [...NAV, SETTINGS_NAV].some((n) => isActive(pathname, n.href));

  const link = (n: NavItem) => {
    const active = isActive(pathname, n.href);
    return (
      <ShellLink key={n.href} href={n.href} aria-current={active ? "page" : undefined} className={cn(cell, active ? "text-accent-text" : "text-fg-muted")}>
        {active && <ActivePill />}
        <n.icon aria-hidden weight={active ? "fill" : "duotone"} className="relative size-5 sm:size-[22px]" />
        <span className="relative max-w-full px-0.5 text-center leading-tight wrap-anywhere">{t(n.label)}</span>
      </ShellLink>
    );
  };

  return (
    <>
      <nav
        aria-label={t("shell.navigation")}
        className="workspace-dock glass-strong fixed inset-x-3 z-30 mx-auto flex h-(--dock-h) max-w-lg items-stretch gap-1 rounded-[22px] p-1.5 sm:rounded-[24px] lg:hidden"
        style={{ bottom: "calc(env(safe-area-inset-bottom) + 10px)" }}
      >
        {primary.map(link)}
        <motion.button
          ref={moreTrigger}
          type="button"
          onClick={() => setMore(true)}
          aria-label={t("nav.more")}
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          whileTap={{ scale: 0.96 }}
          transition={spring.snappy}
          className={cn(cell, moreActive ? "text-accent-text" : "text-fg-muted")}
        >
          {moreActive && <ActivePill />}
          <DotsThree aria-hidden className="relative size-[21px]" />
          <span className="relative">{t("nav.more")}</span>
        </motion.button>
      </nav>

      <Dialog open={moreOpen} onOpenChange={setMore} title={t("nav.more")} description={t("nav.menuHint")} className="mobile-nav-dialog h-[90dvh] sm:max-w-xl" bodyClassName="flex flex-col overflow-hidden p-0 sm:p-0" onCloseAutoFocus={(event) => {
        event.preventDefault();
        if (!useUI.getState().navEditorOpen) moreTrigger.current?.focus();
      }}>
        <MoreNavigation onNavigate={() => setMore(false)} onCustomize={() => { setMore(false); setNavEditor(true, moreTrigger.current); }} />
      </Dialog>
    </>
  );
}

/** A searchable module drawer with persistent search and footer actions. */
function MoreNavigation({ onNavigate, onCustomize }: { onNavigate: () => void; onCustomize: () => void }) {
  const t = useT();
  const pathname = usePathname();
  const layout = useNavLayout();
  const [query, setQuery] = useState("");
  const prefs = resolvePrefs(NAV, useStore((s) => s.settings.nav));
  const [space, setSpace] = useState("all");
  const [showHidden, setShowHidden] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    const dialog = scroller.current?.closest<HTMLElement>('[role="dialog"]');
    if (!viewport || !dialog) return;
    const sync = () => {
      dialog.style.setProperty("--nav-visual-height", `${viewport.height}px`);
      dialog.style.setProperty("--nav-visual-bottom", `${Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)}px`);
      dialog.toggleAttribute("data-compact-viewport", viewport.height < 480);
      dialog.toggleAttribute("data-tiny-viewport", viewport.height < 300);
    };
    sync();
    viewport.addEventListener("resize", sync);
    viewport.addEventListener("scroll", sync);
    return () => {
      viewport.removeEventListener("resize", sync);
      viewport.removeEventListener("scroll", sync);
      dialog.style.removeProperty("--nav-visual-height");
      dialog.style.removeProperty("--nav-visual-bottom");
      dialog.removeAttribute("data-compact-viewport");
      dialog.removeAttribute("data-tiny-viewport");
    };
  }, []);
  const groups = [
    { id: "pinned", label: t("shell.pinned"), items: layout.pinned },
    ...layout.spaces.map((s) => ({ id: s.id, label: t(SPACE_LABEL[s.id]), items: s.items })),
  ].filter((g) => g.items.length > 0 || layout.hidden.some((n) => prefs.spaces[n.href] === g.id));
  const filtered = groups.filter((g) => space === "all" || g.id === space)
    .map((g) => ({ ...g, items: g.items.filter((n) => matches(t(n.label), query.trim())) })).filter((g) => g.items.length > 0);
  const hidden = layout.hidden.filter((n) => (space === "all" || prefs.spaces[n.href] === space) && matches(t(n.label), query.trim()));
  const count = filtered.reduce((n, g) => n + g.items.length, 0) + (showHidden ? hidden.length : 0);
  const resetScroll = () => {
    const results = scroller.current;
    results?.scrollTo({ top: 0 });
    if (results?.closest("[data-tiny-viewport]")) results.parentElement?.scrollTo({ top: 0 });
  };
  const tile = (n: NavItem) => {
    const active = isActive(pathname, n.href);
    return <ShellLink key={n.href} href={n.href} onClick={onNavigate} aria-current={active ? "page" : undefined} className={cn("mobile-nav-tile flex min-h-[72px] min-w-0 items-center gap-2.5 rounded-2xl border border-hairline p-2.5 text-[13px] leading-snug font-medium transition-[background,box-shadow,transform] hover:bg-fill-strong active:translate-y-px", active ? "border-accent/40 bg-accent-soft text-accent-text" : "bg-fill/40 text-fg")}>
      <span data-module-tone={n.tone} className="module-tile grid size-10 shrink-0 place-items-center rounded-xl"><n.icon aria-hidden weight={active ? "fill" : "duotone"} className="size-[22px]" /></span>
      <span className="min-w-0 flex-1 wrap-anywhere">{t(n.label)}</span>
      {active && <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-accent" />}
    </ShellLink>;
  };
  return <>
    <div className="shrink-0 px-4 pt-3 sm:px-5">
      <div className="relative">
        <MagnifyingGlass aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-fg-muted" />
        <input ref={search} type="text" inputMode="search" enterKeyHint="search" autoComplete="off" spellCheck={false} aria-label={t("nav.searchModules")} placeholder={t("nav.searchModules")} value={query} onChange={(e) => { setQuery(e.target.value); resetScroll(); }} className="workspace-field h-12 w-full rounded-xl border border-hairline bg-fill pl-10 pr-12 text-base outline-none focus:border-accent" />
        {query && <button type="button" aria-label={t("nav.clearSearch")} onClick={() => { setQuery(""); resetScroll(); search.current?.focus(); }} className="absolute top-0 right-0 grid size-12 place-items-center rounded-xl text-fg-muted hover:text-fg"><X aria-hidden className="size-4" /></button>}
      </div>
    </div>
    <div ref={scroller} className="mobile-nav-results min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-5 sm:px-5" data-testid="mobile-nav-results">
      <div role="group" aria-label={t("nav.spaces")} className="mobile-nav-filters scroll-fade-x -mx-4 flex gap-1.5 overflow-x-auto px-4 py-3 sm:-mx-5 sm:px-5">
        {[{ id: "all", label: t("nav.allSpaces") }, ...groups].map((g) => <button key={g.id} type="button" aria-pressed={space === g.id} onClick={() => { setSpace(g.id); resetScroll(); }} className={cn("mobile-nav-filter min-h-11 shrink-0 rounded-xl border px-3.5 text-[13px] font-medium transition-colors", space === g.id ? "border-hairline-strong bg-bg-elevated text-fg" : "border-transparent text-fg-muted hover:bg-fill")}>{g.label}</button>)}
      </div>
      <p role="status" className="sr-only">{t("nav.searchResults", { n: count })}</p>
      {filtered.map((group) => <section key={group.id} className="mb-5">
        <h3 className="mb-2 flex items-center gap-2 text-[11px] font-semibold tracking-[0.08em] text-fg-muted uppercase">{group.label}<span className="tabular font-normal tracking-normal">{group.items.length}</span></h3>
        <div className="grid grid-cols-2 gap-2">{group.items.map(tile)}</div>
      </section>)}
      {count === 0 && <p className="rounded-2xl border border-dashed border-hairline-strong px-5 py-8 text-center text-sm text-fg-muted">{t("nav.noModules")}</p>}
      {hidden.length > 0 && <section className="border-t border-hairline pt-2">
        <button type="button" aria-expanded={showHidden} onClick={() => setShowHidden(!showHidden)} className="flex min-h-11 w-full items-center gap-2 text-left text-[13px] font-medium text-fg-muted">
          {t("shell.hidden")} <span className="tabular">{hidden.length}</span><CaretDown aria-hidden weight="bold" className={cn("ml-auto size-4 transition-transform", !showHidden && "-rotate-90")} />
        </button>
        {showHidden && <div className="grid grid-cols-2 gap-2 pt-2">{hidden.map(tile)}</div>}
      </section>}
    </div>
    <div className="mobile-nav-footer grid shrink-0 grid-cols-2 gap-2 border-t border-hairline bg-bg-elevated/65 p-3 sm:px-5">
      <button type="button" onClick={onCustomize} className="mobile-nav-action flex min-h-[52px] min-w-0 items-center gap-2.5 rounded-xl border border-hairline bg-fill px-3 text-left text-[13px] leading-snug font-medium hover:bg-fill-strong"><SlidersHorizontal aria-hidden weight="bold" className="size-5 shrink-0 text-fg-muted" /><span>{t("nav.customize")}</span></button>
      <ShellLink href={SETTINGS_NAV.href} onClick={onNavigate} aria-current={isActive(pathname, SETTINGS_NAV.href) ? "page" : undefined} className="mobile-nav-action flex min-h-[52px] min-w-0 items-center gap-2.5 rounded-xl border border-hairline bg-fill px-3 text-[13px] leading-snug font-medium hover:bg-fill-strong"><SETTINGS_NAV.icon aria-hidden weight="duotone" className="size-5 shrink-0 text-fg-muted" /><span>{t(SETTINGS_NAV.label)}</span></ShellLink>
    </div>
  </>;
}
