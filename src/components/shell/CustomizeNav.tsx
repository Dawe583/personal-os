"use client";

import { useEffect, useState, type ReactNode } from "react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, horizontalListSortingStrategy, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { AnimatePresence, motion } from "motion/react";
import { usePathname } from "next/navigation";
import { ArrowCounterClockwise, DeviceMobile, DotsSixVertical, Eye, EyeSlash, Plus, PushPin, X } from "@/components/icons";
import { Button } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/overlays";
import { useT } from "@/lib/i18n";
import { spring } from "@/lib/motion";
import { DOCK_SLOTS, NAV_USAGE_KEY, SPACES, STALE_DAYS, moveToSpace, readNavUsage, recordNavVisit, reorder, resolvePrefs, staleModules, toggleDock, toggleHidden, togglePin, type NavPrefs, type SpaceId } from "@/lib/nav-prefs";
import { useStore } from "@/lib/store";
import { useUI } from "@/lib/ui";
import { cn } from "@/lib/utils";
import { NAV, SPACE_LABEL, isActive, useNavLayout, type NavItem } from "./nav";

function usePrefs(): [NavPrefs, (next: NavPrefs) => void] {
  const stored = useStore((s) => s.settings.nav);
  const setSettings = useStore((s) => s.setSettings);
  return [resolvePrefs(NAV, stored), (nav) => setSettings({ nav })];
}

/** Records which module is open, so modules left alone for weeks can be suggested for hiding. */
export function NavUsageAgent() {
  const pathname = usePathname();
  useEffect(() => {
    const item = NAV.find((n) => isActive(pathname, n.href));
    if (item) recordNavVisit([item.href]);
  }, [pathname]);
  return null;
}

export function useStaleModules(): NavItem[] {
  const [prefs] = usePrefs();
  const [usage, setUsage] = useState(readNavUsage);
  useEffect(() => {
    const sync = () => setUsage(readNavUsage());
    window.addEventListener(NAV_USAGE_KEY, sync);
    return () => window.removeEventListener(NAV_USAGE_KEY, sync);
  }, []);
  return staleModules(prefs, usage, new Date()).map((h) => NAV.find((n) => n.href === h)!);
}

function Sortable({ ids, horizontal, onMove, children }: { ids: string[]; horizontal?: boolean; onMove: (href: string, over: string) => void; children: ReactNode }) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const end = ({ active, over }: DragEndEvent) => over && active.id !== over.id && onMove(String(active.id), String(over.id));
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={end}>
      <SortableContext items={ids} strategy={horizontal ? horizontalListSortingStrategy : verticalListSortingStrategy}>{children}</SortableContext>
    </DndContext>
  );
}

const iconBtn = "grid size-8 shrink-0 place-items-center rounded-lg text-fg-subtle transition-colors hover:bg-fill-strong hover:text-fg disabled:opacity-35 disabled:hover:bg-transparent";

function ModuleRow({ item, prefs, save }: { item: NavItem; prefs: NavPrefs; save: (p: NavPrefs) => void }) {
  const t = useT();
  const name = t(item.label);
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: item.href });
  const pinned = prefs.pinned.includes(item.href);
  const docked = prefs.dock.includes(item.href);
  const dockFull = !docked && prefs.dock.length >= DOCK_SLOTS;
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      data-testid={`nav-row-${item.href}`}
      className={cn("nav-editor-row flex items-center gap-1.5 rounded-xl py-1 pr-1 pl-0.5 transition-[background,box-shadow]", isDragging ? "relative z-10 bg-bg-elevated shadow-lg ring-1 ring-hairline-strong" : "hover:bg-fill")}
    >
      <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={t("nav.reorderModule", { name })} className={cn(iconBtn, "cursor-grab touch-none active:cursor-grabbing")}>
        <DotsSixVertical weight="bold" className="size-4" />
      </button>
      <span data-module-tone={item.tone} className="module-tile grid size-8 shrink-0 place-items-center rounded-[10px]"><item.icon aria-hidden weight="duotone" className="size-[18px]" /></span>
      <span className="nav-editor-label min-w-0 flex-1 truncate text-[13px] font-medium">{name}</span>
      <select
        aria-label={t("nav.moveModule", { name })}
        value={prefs.spaces[item.href]}
        onChange={(e) => save(moveToSpace(prefs, item.href, e.target.value as SpaceId))}
        className="h-8 max-w-32 shrink rounded-lg border border-hairline bg-fill px-1.5 text-[12px] text-fg-muted hover:border-hairline-strong"
      >
        {SPACES.map((s) => <option key={s} value={s}>{t(SPACE_LABEL[s])}</option>)}
      </select>
      <button type="button" aria-pressed={pinned} aria-label={t(pinned ? "nav.unpinModule" : "nav.pinModule", { name })} title={t(pinned ? "nav.unpinModule" : "nav.pinModule", { name })} onClick={() => save(togglePin(prefs, item.href))} className={cn(iconBtn, pinned && "text-accent-text")}>
        <PushPin weight={pinned ? "fill" : "regular"} className="size-4" />
      </button>
      <button type="button" aria-pressed={docked} disabled={dockFull} aria-label={t(docked ? "nav.undockModule" : "nav.dockModule", { name })} title={dockFull ? t("nav.dockFull") : t(docked ? "nav.undockModule" : "nav.dockModule", { name })} onClick={() => save(toggleDock(prefs, item.href))} className={cn(iconBtn, docked && "text-accent-text")}>
        <DeviceMobile weight={docked ? "fill" : "regular"} className="size-4" />
      </button>
      <button type="button" aria-label={t("nav.hideModule", { name })} title={t("nav.hideModule", { name })} onClick={() => save(toggleHidden(prefs, item.href))} className={iconBtn}>
        <EyeSlash className="size-4" />
      </button>
    </li>
  );
}

function Section({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-1.5 flex items-center gap-2 px-1 text-[11px] font-semibold tracking-[0.08em] text-fg-subtle uppercase">
        {title}
        {count !== undefined && <span className="tabular rounded-md bg-fill px-1.5 py-px text-[10px] tracking-normal">{count}</span>}
      </h3>
      {children}
    </section>
  );
}

function DockPreview({ prefs, save }: { prefs: NavPrefs; save: (p: NavPrefs) => void }) {
  const t = useT();
  const dock = useNavLayout().dock;
  return (
    <Section title={t("nav.dock")}>
      <p className="mb-2 px-1 text-[12px] text-fg-muted">{t("nav.dockHint")}</p>
      <Sortable ids={prefs.dock} horizontal onMove={(h, o) => save(reorder(prefs, "dock", h, o))}>
        <ol data-testid="dock-preview" className="glass-strong flex h-28 items-stretch gap-1 rounded-[18px] p-1.5 lg:h-[68px]">
          {dock.map((n) => <DockSlot key={n.href} item={n} onRemove={() => save(toggleDock(prefs, n.href))} />)}
          {Array.from({ length: DOCK_SLOTS - dock.length }, (_, i) => (
            <li key={`free-${i}`} className="flex flex-1 flex-col items-center justify-center gap-0.5 rounded-xl border border-dashed border-hairline-strong text-[10px] text-fg-subtle">
              <Plus aria-hidden className="size-4" />
              {t("nav.dockEmpty")}
            </li>
          ))}
          <li aria-hidden className="flex w-14 flex-col items-center justify-center gap-0.5 text-[10px] text-fg-subtle"><span className="text-lg leading-none">···</span>{t("nav.more")}</li>
        </ol>
      </Sortable>
    </Section>
  );
}

function DockSlot({ item, onRemove }: { item: NavItem; onRemove: () => void }) {
  const t = useT();
  const name = t(item.label);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.href });
  return (
    <motion.li layout transition={spring.snappy} ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={cn("group relative flex min-w-0 flex-1 max-lg:flex-col", isDragging && "z-10")}>
      <button type="button" {...attributes} {...listeners} aria-label={t("nav.reorderModule", { name })} className={cn("flex min-w-0 flex-1 cursor-grab touch-none flex-col items-center justify-center gap-0.5 rounded-xl bg-accent-soft text-[10.5px] font-medium text-accent-text active:cursor-grabbing", isDragging && "shadow-lg")}>
        <item.icon aria-hidden weight="fill" className="size-5" />
        <span className="max-w-full px-1 text-center leading-tight wrap-anywhere lg:truncate">{name}</span>
      </button>
      <button type="button" onClick={onRemove} aria-label={t("nav.undockModule", { name })} className="grid h-11 w-full shrink-0 place-items-center rounded-lg text-fg-muted hover:bg-fill hover:text-fg lg:absolute lg:-top-1.5 lg:-right-1 lg:size-5 lg:rounded-full lg:bg-bg-elevated lg:shadow lg:ring-1 lg:ring-hairline">
        <X weight="bold" className="size-4 lg:size-2.5" />
      </button>
    </motion.li>
  );
}

function StaleSuggestion({ prefs, save }: { prefs: NavPrefs; save: (p: NavPrefs) => void }) {
  const t = useT();
  const stale = useStaleModules();
  return (
    <AnimatePresence initial={false}>
      {stale.length > 0 && (
        <motion.section initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={spring.snappy} className="overflow-hidden" data-testid="nav-stale">
          <div className="nav-stale-panel rounded-2xl border border-warning/25 bg-warning/8 p-3">
            <div className="flex flex-wrap items-start gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold">{t("nav.staleTitle", { days: STALE_DAYS })}</p>
                <p className="mt-0.5 text-[12px] text-fg-muted">{t("nav.staleHint")}</p>
              </div>
              <Button size="sm" onClick={() => save(stale.reduce((p, n) => toggleHidden(p, n.href), prefs))}><EyeSlash />{t("nav.hideAll")}</Button>
            </div>
            <ul className="mt-2.5 flex flex-wrap gap-1.5">
              {stale.map((n) => (
                <motion.li layout key={n.href} className="flex items-center gap-1 rounded-full bg-bg-elevated py-0.5 pr-0.5 pl-2 text-[12px] font-medium ring-1 ring-hairline">
                  <n.icon aria-hidden weight="duotone" className="size-3.5 text-fg-muted" />
                  {t(n.label)}
                  {/* Keeping counts as a visit, so it is not suggested again for another month. */}
                  <button type="button" onClick={() => recordNavVisit([n.href])} aria-label={t("nav.keep", { name: t(n.label) })} title={t("nav.keep", { name: t(n.label) })} className="grid size-5 place-items-center rounded-full text-fg-subtle hover:bg-fill hover:text-fg"><X weight="bold" className="size-2.5" /></button>
                  <button type="button" onClick={() => save(toggleHidden(prefs, n.href))} aria-label={t("nav.hideModule", { name: t(n.label) })} title={t("nav.hideModule", { name: t(n.label) })} className="grid size-5 place-items-center rounded-full text-fg-subtle hover:bg-fill hover:text-fg"><EyeSlash className="size-3" /></button>
                </motion.li>
              ))}
            </ul>
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );
}

export function CustomizeNav() {
  const t = useT();
  const { navEditorOpen, navEditorReturnToMore, setNavEditor } = useUI();
  const [prefs, save] = usePrefs();
  const layout = useNavLayout();
  const list = (items: NavItem[], key: "order" | "pinned") => (
    <Sortable ids={items.map((n) => n.href)} onMove={(h, o) => save(reorder(prefs, key, h, o))}>
      <ul className="space-y-0.5">{items.map((n) => <ModuleRow key={n.href} item={n} prefs={prefs} save={save} />)}</ul>
    </Sortable>
  );
  return (
    <Dialog open={navEditorOpen} onOpenChange={setNavEditor} title={t("nav.customize")} description={t("nav.customizeHint")} className="sm:max-w-xl" onCloseAutoFocus={(event) => {
      if (!navEditorReturnToMore) return;
      const trigger = document.querySelector<HTMLButtonElement>('.workspace-dock button[aria-haspopup="dialog"]');
      if (trigger?.getClientRects().length) { event.preventDefault(); trigger.focus(); }
    }}>
      <div className="space-y-5">
        <StaleSuggestion prefs={prefs} save={save} />
        <DockPreview prefs={prefs} save={save} />
        {layout.pinned.length > 0 && <Section title={t("shell.pinned")} count={layout.pinned.length}>{list(layout.pinned, "pinned")}</Section>}
        {layout.spaces.map((s) => (
          <Section key={s.id} title={t(SPACE_LABEL[s.id])} count={s.items.length}>{list(s.items, "order")}</Section>
        ))}
        {layout.hidden.length > 0 && (
          <Section title={t("shell.hidden")} count={layout.hidden.length}>
            <p className="mb-1.5 px-1 text-[12px] text-fg-muted">{t("nav.hiddenHint")}</p>
            <ul className="flex flex-wrap gap-1.5" data-testid="nav-hidden">
              {layout.hidden.map((n) => (
                <li key={n.href}>
                  <button type="button" onClick={() => save(toggleHidden(prefs, n.href))} aria-label={t("nav.showModule", { name: t(n.label) })} className="flex min-h-11 items-center gap-1.5 rounded-full border border-dashed border-hairline-strong px-2.5 text-[12px] font-medium text-fg-muted transition-colors hover:border-solid hover:bg-fill hover:text-fg lg:min-h-8">
                    <n.icon aria-hidden weight="duotone" className="size-4" />
                    {t(n.label)}
                    <Eye aria-hidden className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          </Section>
        )}
        <div className="flex justify-end border-t border-hairline pt-4">
          <Button size="sm" variant="ghost" onClick={() => useStore.getState().setSettings({ nav: undefined })}><ArrowCounterClockwise />{t("nav.reset")}</Button>
        </div>
      </div>
    </Dialog>
  );
}
