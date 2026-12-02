"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowRight, Bell, CalendarCheck, Check, CheckCircle, Pulse, type Icon } from "@/components/icons";
import { NAV } from "@/components/shell/nav";
import { ShellLink } from "@/components/shell/ShellLink";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger } from "@/components/ui/overlays";
import { Button, Card, CardHeader, EmptyState, Segmented } from "@/components/ui/primitives";
import { addDays, diffDays } from "@/lib/dates";
import { formatDue } from "@/lib/format";
import { useLocale, useT } from "@/lib/i18n";
import type { MessageKey } from "@/lib/locales/en";
import { spring } from "@/lib/motion";
import { RADAR_DONE, RADAR_HORIZON, RADAR_SOON, isHidden, radarCounts, radarItems, type RadarItem, type RadarModule, type RadarUrgency } from "@/lib/radar";
import { validRadarTaskSource } from "@/lib/radar-task";
import { useStore } from "@/lib/store";
import type { DayKey } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useRadarHidden } from "./radar-hidden";
import { RadarPlanDialog } from "./RadarPlanDialog";

type Filter = RadarUrgency | "all";
const COLLAPSED = 6;
const SNOOZE_DAYS = [1, 3, 7] as const;
const MODULE_HREF: Record<RadarModule, string> = { invoices: "/invoices", subscriptions: "/subscriptions", documents: "/documents", taxes: "/taxes", records: "/records", assets: "/assets", people: "/people", contracts: "/contracts", offers: "/offers", sites: "/status", budget: "/budget", cashflow: "/cashflow" };
const URGENCY_TONE: Record<RadarUrgency, string> = { now: "bg-danger", soon: "bg-warning", later: "bg-accent" };

function moduleNav(module: RadarModule): { icon: Icon; tone: string; label: MessageKey } {
  const item = NAV.find((n) => n.href === MODULE_HREF[module])!;
  return { icon: item.icon, tone: item.tone, label: item.label };
}

/** Radar items not hidden or snoozed for `today`, from the live store. */
export function useRadarItems(today: DayKey): RadarItem[] {
  const invoices = useStore((s) => s.invoices);
  const jobs = useStore((s) => s.jobs);
  const budget = useStore((s) => s.budget);
  const expenses = useStore((s) => s.expenses);
  const documents = useStore((s) => s.documents);
  const taxYears = useStore((s) => s.taxYears);
  const paperwork = useStore((s) => s.paperwork);
  const assets = useStore((s) => s.assets);
  const people = useStore((s) => s.people);
  const contracts = useStore((s) => s.contracts);
  const offers = useStore((s) => s.offers);
  const sites = useStore((s) => s.sites);
  const cashflow = useStore((s) => s.cashflow);
  const hidden = useRadarHidden((s) => s.hidden);

  return useMemo(
    () => radarItems({ invoices, jobs, budget, expenses, documents, taxYears, paperwork, assets, people, contracts, offers, sites, cashflow }, today).filter((item) => !isHidden(hidden, item.id, today)),
    [invoices, jobs, budget, expenses, documents, taxYears, paperwork, assets, people, contracts, offers, sites, cashflow, today, hidden],
  );
}

/** Cross-module radar: what is overdue, due this week or coming up in the next month, with one-tap actions. */
export function SmartRadar({ today }: { today: DayKey }) {
  const t = useT();
  const locale = useLocale();
  const reduce = useReducedMotion();
  const visible = useRadarItems(today);
  const [filter, setFilter] = useState<Filter>("all");
  const [expanded, setExpanded] = useState(false);
  const [focus, setFocus] = useState<string | null>(null);
  const [planning, setPlanning] = useState<RadarItem | null>(null);
  const tasks = useStore((s) => s.tasks);
  const planned = new Set(tasks.flatMap((task) => validRadarTaskSource(task.radarSource) ? [task.radarSource.id] : []));

  const counts = radarCounts(visible);
  const filtered = filter === "all" ? visible : visible.filter((item) => item.urgency === filter);
  const shown = expanded ? filtered : filtered.slice(0, COLLAPSED);

  const title = (item: RadarItem) => (item.titleKey ? t(item.titleKey) : item.title);
  const when = (item: RadarItem) => {
    if (item.kind === "siteDown" || item.kind === "siteSlow") return t(item.kind === "siteDown" ? "radar.when.down" : "radar.when.slow");
    if (item.kind === "quote") return t("radar.when.sent", { n: diffDays(today, item.date!) });
    const days = diffDays(item.date!, today);
    return days < 0 ? t("radar.when.overdue", { n: -days }) : formatDue(locale, item.date!, today);
  };

  const hide = (item: RadarItem, until: DayKey, message: string) => {
    const store = useRadarHidden.getState();
    store.hide(item.id, until, today);
    toast(message, { action: { label: t("common.undo"), onClick: () => useRadarHidden.getState().unhide(item.id) } });
  };

  const done = (item: RadarItem) => {
    const store = useStore.getState();
    if (item.action === "paid") {
      store.setInvoicePaid(item.ref!, today);
      toast(t("radar.toast.paid", { title: item.title }), { action: { label: t("common.undo"), onClick: () => useStore.getState().setInvoicePaid(item.ref!, undefined) } });
    } else if (item.action === "touch") {
      const before = new Set(store.people.find((p) => p.id === item.ref)?.touches.map((x) => x.id));
      store.logTouch(item.ref!, { kind: "message", on: today });
      const added = useStore.getState().people.find((p) => p.id === item.ref)?.touches.find((x) => !before.has(x.id));
      toast(t("radar.toast.touch", { title: item.title }), added && { action: { label: t("common.undo"), onClick: () => useStore.getState().deleteTouch(item.ref!, added.id) } });
    } else {
      hide(item, RADAR_DONE, t("radar.toast.done", { title: title(item) }));
    }
  };

  const filters: { value: Filter; label: string }[] = (["all", "now", "soon", "later"] as const).map((value) => ({ value, label: `${t(`radar.filter.${value}`)} ${counts[value]}` }));

  return (
    <Card className="lg:col-span-12" aria-label={t("radar.title")} data-testid="smart-radar">
      <CardHeader
        title={t("radar.title")}
        icon={<Pulse weight="duotone" />}
        action={visible.length > 0 && <Segmented value={filter} onChange={(v) => { setFilter(v); setExpanded(false); }} options={filters} label={t("radar.filterLabel")} />}
      />

      {visible.length === 0 ? (
        <EmptyState icon={<CheckCircle weight="duotone" />} title={t("radar.empty")} hint={t("radar.emptyHint")} className="py-6" />
      ) : (
        <>
          <RadarLane items={visible} filter={filter} focus={focus} today={today} onFilter={setFilter} labels={{ now: t("radar.filter.now"), soon: t("radar.filter.soon"), later: t("radar.lane.later", { n: RADAR_HORIZON }) }} />

          <motion.ul layout={!reduce} className="mt-4 flex flex-col gap-1.5" aria-live="polite">
            <AnimatePresence initial={false} mode="popLayout">
              {shown.map((item) => {
                const nav = moduleNav(item.module);
                const ModuleIcon = nav.icon;
                const canPlan = validRadarTaskSource(item) && !planned.has(item.id);
                return (
                  <motion.li
                    key={item.id}
                    layout={!reduce}
                    initial={reduce ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduce ? { opacity: 0 } : { opacity: 0, x: 24, transition: { duration: 0.18 } }}
                    transition={spring.gentle}
                    onPointerEnter={() => setFocus(item.id)}
                    onPointerLeave={() => setFocus(null)}
                    onFocus={() => setFocus(item.id)}
                    onBlur={() => setFocus(null)}
                    data-testid="radar-item"
                    data-urgency={item.urgency}
                    className="group flex items-center gap-2.5 rounded-2xl sm:gap-3 border border-transparent px-2 py-2 transition-colors hover:border-hairline hover:bg-fill"
                  >
                    <span data-module-tone={nav.tone} className="module-tile relative grid size-9 shrink-0 place-items-center rounded-[11px]">
                      <ModuleIcon aria-hidden weight="duotone" className="size-[18px]" />
                      <span aria-hidden className={cn("absolute -top-0.5 -right-0.5 size-2.5 rounded-full ring-2 ring-bg-elevated", URGENCY_TONE[item.urgency])} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-sm font-medium text-fg sm:truncate">{title(item)}</p>
                      <p className="text-xs text-fg-muted sm:truncate">
                        {t(`radar.kind.${item.kind}`)} · <span className={cn(item.urgency === "now" && "font-medium text-danger")}>{when(item)}</span>
                      </p>
                    </div>
                    <div className="-mr-1 flex shrink-0 items-center sm:mr-0 sm:gap-0.5">
                      {canPlan && <Button variant="ghost" size="icon-sm" className="size-8 sm:size-9" aria-label={t("radar.plan.action", { title: title(item) })} onPress={() => setPlanning(item)}>
                        <CalendarCheck weight="duotone" />
                      </Button>}
                      <Button variant="ghost" size="icon-sm" className="size-8 sm:size-9" aria-label={t(item.action === "paid" ? "radar.markPaid" : item.action === "touch" ? "radar.logTouch" : "radar.done", { title: title(item) })} onPress={() => done(item)}>
                        <Check weight="bold" />
                      </Button>
                      <Menu>
                        <MenuTrigger asChild>
                          <button type="button" aria-label={t("radar.snooze", { title: title(item) })} className="grid size-8 place-items-center rounded-lg text-fg-muted sm:size-9 transition-colors hover:bg-fill hover:text-fg data-[state=open]:bg-fill-strong data-[state=open]:text-fg">
                            <Bell weight="duotone" className="size-4" />
                          </button>
                        </MenuTrigger>
                        <MenuContent align="end">
                          <MenuLabel>{t("radar.snoozeUntil")}</MenuLabel>
                          {SNOOZE_DAYS.map((n) => (
                            <MenuItem key={n} onSelect={() => hide(item, addDays(today, n), t("radar.toast.snoozed", { title: title(item), date: formatDue(locale, addDays(today, n), today) }))}>
                              {formatDue(locale, addDays(today, n), today)}
                            </MenuItem>
                          ))}
                        </MenuContent>
                      </Menu>
                      <ShellLink href={item.href} aria-label={t("radar.open", { module: t(nav.label) })} className="grid size-8 place-items-center rounded-xl text-fg-muted sm:size-9 transition-colors hover:bg-fill-strong hover:text-fg">
                        <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" />
                      </ShellLink>
                    </div>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </motion.ul>

          {filtered.length === 0 && <p className="py-4 text-center text-sm text-fg-muted">{t("radar.emptyFilter")}</p>}
          {filtered.length > COLLAPSED && (
            <button type="button" onClick={() => setExpanded((v) => !v)} className="mt-2 w-full rounded-xl py-2 text-[13px] font-medium text-accent-text hover:bg-fill">
              {expanded ? t("radar.less") : t("radar.more", { n: filtered.length - COLLAPSED })}
            </button>
          )}
        </>
      )}
      {planning && <RadarPlanDialog item={planning} title={title(planning)} today={today} onClose={() => setPlanning(null)} />}
    </Card>
  );
}

/** The next month as a lane: overdue on the left edge, this week in the middle band, later to the right. */
function RadarLane({ items, filter, focus, today, onFilter, labels }: { items: RadarItem[]; filter: Filter; focus: string | null; today: DayKey; onFilter: (f: Filter) => void; labels: Record<RadarUrgency, string> }) {
  const reduce = useReducedMotion();
  // Piecewise scale so the short "now" and "this week" bands stay readable on a phone.
  const zones: { urgency: RadarUrgency; from: number; to: number }[] = [
    { urgency: "now", from: 0, to: 14 },
    { urgency: "soon", from: 14, to: 44 },
    { urgency: "later", from: 44, to: 100 },
  ];
  const left = (item: RadarItem) => {
    if (!item.date || item.urgency === "now") return 3 + (hash(item.id) % 8);
    const days = Math.min(diffDays(item.date, today), RADAR_HORIZON);
    return item.urgency === "soon" ? 17 + ((days - 1) / (RADAR_SOON - 1)) * 24 : 47 + ((days - RADAR_SOON - 1) / (RADAR_HORIZON - RADAR_SOON - 1)) * 49;
  };
  return (
    <div aria-hidden className="relative h-14 overflow-hidden rounded-2xl border border-hairline bg-fill/60" data-testid="radar-lane">
      {zones.map((z) => (
        <button
          key={z.urgency}
          type="button"
          tabIndex={-1}
          onClick={() => onFilter(filter === z.urgency ? "all" : z.urgency)}
          className={cn("absolute inset-y-0 border-r border-hairline text-left transition-colors last:border-r-0", filter === z.urgency ? "bg-fill-strong" : "hover:bg-fill")}
          style={{ left: `${z.from}%`, width: `${z.to - z.from}%` }}
        >
          <span className="absolute bottom-1.5 left-2 text-[10.5px] font-semibold tracking-wide whitespace-nowrap text-fg-subtle uppercase">{labels[z.urgency]}</span>
        </button>
      ))}
      {items.map((item, i) => {
        const dim = filter !== "all" && filter !== item.urgency;
        const hot = focus === item.id;
        return (
          <motion.span
            key={item.id}
            className={cn("pointer-events-none absolute size-2.5 -translate-x-1/2 rounded-full", URGENCY_TONE[item.urgency])}
            style={{ left: `${left(item)}%`, top: `${18 + (hash(item.id) % 3) * 9}%` }}
            initial={reduce ? false : { scale: 0, opacity: 0 }}
            animate={{ scale: hot ? 1.8 : 1, opacity: dim ? 0.2 : 1, boxShadow: hot ? "0 0 0 4px color-mix(in oklab, currentColor 20%, transparent)" : "0 0 0 0px transparent" }}
            transition={reduce ? { duration: 0 } : { ...spring.bouncy, delay: hot ? 0 : Math.min(i, 12) * 0.03 }}
          />
        );
      })}
    </div>
  );
}

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}
