"use client";

import {
  ArrowBendUpRight,
  ArrowCounterClockwise,
  ArrowElbowDownLeft,
  ArrowsDownUp,
  ChartLineUp,
  CheckCircle,
  CurrencyDollar,
  Desktop,
  DownloadSimple,
  FileText,
  Keyboard,
  MagnifyingGlass,
  Moon,
  NotePencil,
  Pause,
  Play,
  PlusCircle,
  Rocket,
  SidebarSimple,
  SlidersHorizontal,
  Sparkle,
  Sun,
  SunHorizon,
  TerminalWindow,
  Translate,
  UsersThree,
  type Icon,
} from "@/components/icons";
import { Command } from "cmdk";
import { AnimatePresence, motion } from "motion/react";
import { usePathname, useRouter } from "next/navigation";
import { Dialog as D } from "radix-ui";
import { useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Badge, Kbd } from "@/components/ui/primitives";
import { useFinance } from "@/features/finance/state";
import { useFocus, useFocusClock } from "@/features/focus/state";
import { openWorkspaceNote } from "@/features/notes/navigation";
import { fromTemplate, TEMPLATE_IDS, type TemplateId } from "@/features/notes/templates";
import { useRollUnfinished } from "@/features/today/rollover";
import { matches, searchNotes, unfinishedToday } from "@/lib/domain";
import { FOCUS_MINUTES, focusToggle, formatClock, remainingMs } from "@/lib/focus";
import { formatDue } from "@/lib/format";
import { useToday } from "@/lib/hooks";
import { translate, useLocale, useT } from "@/lib/i18n";
import type { MessageKey } from "@/lib/locales/en";
import { spring } from "@/lib/motion";
import { readNavUsage, recentModules } from "@/lib/nav-prefs";
import { navigateOffline, promptInstall, useInstallState } from "@/lib/pwa";
import { resolveCapture } from "@/lib/capture";
import { parseCapture, parseSpotlight, searchMarkets, SPOTLIGHT_PREFIXES, type SpotlightMode, type SpotlightPrefix } from "@/lib/spotlight";
import { searchEverywhere, SEARCH_HOME, type SearchHit } from "@/lib/search";
import { copyText, missingValues } from "@/lib/snippets";
import { resolveTheme, useStore } from "@/lib/store";
import { useUI } from "@/lib/ui";
import { writeClipboard } from "@/lib/utils";
import { isActive, NAV, SETTINGS_NAV, type NavItem } from "./nav";

const itemCls =
  "flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 py-1.5 text-sm outline-none select-none transition-colors data-[selected=true]:bg-fill-strong [&_svg]:size-[18px] [&_svg]:shrink-0 [&_svg]:text-fg-muted data-[selected=true]:[&_svg]:text-accent-text";
const groupCls = "[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-2.5 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:tracking-[0.04em] [&_[cmdk-group-heading]]:text-fg-subtle [&_[cmdk-group-heading]]:uppercase";

const MODES: Record<Exclude<SpotlightMode, "search">, { prefix: SpotlightPrefix; icon: Icon; label: MessageKey; placeholder: MessageKey }> = {
  task: { prefix: "+", icon: PlusCircle, label: "palette.mode.task", placeholder: "palette.placeholder.task" },
  finance: { prefix: "$", icon: CurrencyDollar, label: "palette.mode.finance", placeholder: "palette.placeholder.finance" },
  note: { prefix: "/", icon: NotePencil, label: "palette.mode.note", placeholder: "palette.placeholder.note" },
  command: { prefix: ">", icon: TerminalWindow, label: "palette.mode.command", placeholder: "palette.placeholder.command" },
  assistant: { prefix: "?", icon: Sparkle, label: "palette.mode.assistant", placeholder: "palette.placeholder.assistant" },
};
const MODE_ORDER = Object.keys(MODES) as (keyof typeof MODES)[];

const TEMPLATE_ICONS: Record<TemplateId, Icon> = { daily: SunHorizon, meeting: UsersThree, project: Rocket, trade: ChartLineUp };

interface Row {
  key: string;
  icon: ReactNode;
  label: ReactNode;
  meta?: ReactNode;
  /** Extra words the row answers to besides its label. */
  keywords?: string;
  run: () => void;
}

function PaletteBody({ openShortcuts, openNavEditor }: { openShortcuts: () => void; openNavEditor: () => void }) {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  const pathname = usePathname();
  const router = useRouter();
  const install = useInstallState();
  const [input, setInput] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const chooseMode = (prefix: SpotlightPrefix | null) => {
    setInput(prefix ? `${prefix} ` : "");
    inputRef.current?.focus({ preventScroll: true });
  };
  const [navUsage] = useState(readNavUsage);
  const hiddenModules = useStore((s) => s.settings.nav?.hidden);
  const tasks = useStore((s) => s.tasks);
  const notes = useStore((s) => s.notes);
  const projects = useStore((s) => s.projects);
  const theme = useStore((s) => s.settings.theme);
  const customTickers = useFinance((s) => s.custom);
  const focusMode = useFocus((s) => s.mode);
  const focusStatus = useFocus((s) => s.status);
  const rollUnfinished = useRollUnfinished();
  const { setPalette, openCapture, openTask, askAssistant } = useUI.getState();

  const { mode, query: q } = parseSpotlight(input);
  const close = (fn: () => void) => () => {
    setPalette(false);
    fn();
  };
  const show = (label: string) => !q || matches(label, q);
  const go = (href: string) => close(() => {
    if (!navigateOffline(href)) router.push(href);
  });
  const goNote = (id: string) => () => openWorkspaceNote(router, id);
  // The Finance module owns its labels; fall back to the plain name if a key is missing.
  const marketName = (symbol: string, fallback: string) => {
    const key = `finance.asset.${symbol}`;
    const label = translate(locale, key as MessageKey);
    return label === key ? fallback : label;
  };

  const taskRows = (list: typeof tasks): Row[] =>
    list.map((x) => ({
      key: `task-${x.id}`,
      icon: <CheckCircle weight={x.status === "done" ? "fill" : "regular"} />,
      label: <span className={x.status === "done" ? "truncate text-fg-subtle line-through" : "truncate"}>{x.title}</span>,
      run: () => openTask(x.id),
    }));
  const noteRows = (list: typeof notes): Row[] =>
    list.map((n) => ({
      key: `note-${n.id}`,
      icon: <FileText />,
      label: <span className="truncate">{n.title || t("notes.untitled")}</span>,
      meta: n.tags.length > 0 ? `#${n.tags[0]}` : undefined,
      run: goNote(n.id),
    }));
  const marketRows = (query: string): Row[] =>
    searchMarkets(query, customTickers.map((x) => ({ symbol: x.id, name: x.name }))).map((m) => ({
      key: `market-${m.symbol}`,
      icon: <ChartLineUp />,
      label: <span className="truncate">{marketName(m.symbol, m.name)}</span>,
      meta: <span className="font-mono">{m.symbol}</span>,
      run: go(`/finance?symbol=${m.symbol}`),
    }));

  const moduleNav = (href: string) => NAV.find((n) => n.href === href)!;
  // Snippets act in place: Enter copies one that needs no blanks filled; the rest jump to their record.
  const copySnippet = (id: string, href: string) => close(async () => {
    const snippet = useStore.getState().snippets.find((x) => x.id === id);
    if (!snippet) return;
    if (missingValues(snippet.body, {}).length > 0) {
      if (!navigateOffline(href)) router.push(href);
      toast(t("snip.fillFirst"));
      return;
    }
    if (!(await writeClipboard(copyText(snippet)))) return void toast.error(t("snip.copyFailed"));
    useStore.getState().useSnippet(id);
    toast.success(t("snip.copied"), { description: snippet.title, action: { label: t("common.open"), onClick: () => router.push(href) } });
  });
  const hitRows = (hits: SearchHit[]): Row[] =>
    hits.map((h) => {
      const HitIcon = moduleNav(SEARCH_HOME[h.kind]).icon;
      return {
        key: `${h.kind}-${h.id}`,
        icon: <HitIcon />,
        label: <span className="truncate">{h.title}</span>,
        meta: h.kind === "snippet" ? <Badge className="bg-accent-soft text-accent-text">{t("palette.copy")}</Badge> : h.sub && <span className="block max-w-[180px] truncate">{h.sub}</span>,
        run: h.kind === "snippet" ? copySnippet(h.id, h.href) : go(h.href),
      };
    });

  const templateRows = (): Row[] =>
    TEMPLATE_IDS.map((id) => {
      const TemplateIcon = TEMPLATE_ICONS[id];
      return {
        key: `template-${id}`,
        icon: <TemplateIcon />,
        label: t("palette.fromTemplate", { template: t(`notes.template.${id}`) }),
        keywords: t("palette.templates"),
        run: () => {
          const result = fromTemplate(useStore.getState().notes, id, locale, today);
          if ("existing" in result) openWorkspaceNote(router, result.existing.id);
          else openWorkspaceNote(router, useStore.getState().addNote(result.draft).id, true);
        },
      };
    });

  // One row drives the focus timer: it pauses a running clock, resumes a paused session or starts a fresh 25 minutes.
  const toggle = focusToggle({ mode: focusMode, status: focusStatus });
  const focusRows = (all: boolean): Row[] => [
    {
      key: `focus-${toggle}`,
      icon: toggle === "pause" ? <Pause /> : <Play />,
      label: toggle === "start" ? t("palette.focusStart", { n: FOCUS_MINUTES.focus }) : t(`palette.focus.${toggle}`),
      keywords: `${t("focus.title")} pomodoro`,
      run: close(() => {
        const focus = useFocus.getState();
        if (toggle === "pause") {
          focus.pause();
          toast(t("palette.focusPaused"), { description: formatClock(remainingMs(useFocus.getState(), Date.now())) });
          return;
        }
        if (toggle === "start" && focus.mode !== "focus") focus.setMode("focus");
        useFocus.getState().start();
        const timer = useFocus.getState();
        toast(t(toggle === "resume" ? "palette.focusResumed" : "palette.focusStarted"), { description: formatClock(remainingMs(timer, useFocusClock.getState().now)) });
      }),
    },
    ...(all && focusStatus !== "idle"
      ? [{ key: "focus-reset", icon: <ArrowCounterClockwise />, label: t("focus.reset"), keywords: "pomodoro", run: close(() => useFocus.getState().reset()) }]
      : []),
  ];
  const leftToday = unfinishedToday(tasks, today).length;

  const dark = resolveTheme(theme) === "dark";
  const setTheme = (next: "light" | "dark" | "system") => close(() => useStore.getState().setSettings({ theme: next }));
  const otherLocale = locale === "cs" ? "en" : "cs";
  const commandRows = (all: boolean): Row[] => [
    { key: "new-task", icon: <PlusCircle />, label: t("palette.newTask"), run: () => openCapture("task") },
    { key: "new-note", icon: <NotePencil />, label: t("palette.newNote"), run: () => openCapture("note") },
    // Templates stay out of the first screen; they show up as soon as something is typed.
    ...(all || q ? templateRows() : []),
    ...focusRows(all),
    ...(leftToday > 0
      ? [{ key: "roll-over", icon: <ArrowBendUpRight />, label: t("today.rollOver"), meta: <span className="tabular">{leftToday}</span>, run: close(() => rollUnfinished(today)) }]
      : []),
    ...(all || !dark ? [{ key: "theme-dark", icon: <Moon />, label: t("palette.darkMode"), keywords: t("settings.theme"), run: setTheme("dark") }] : []),
    ...(all || dark ? [{ key: "theme-light", icon: <Sun />, label: t("palette.lightMode"), keywords: t("settings.theme"), run: setTheme("light") }] : []),
    {
      key: "language",
      icon: <Translate />,
      label: t("palette.switchLanguage", { language: otherLocale === "cs" ? "Čeština" : "English" }),
      keywords: "language jazyk english čeština czech",
      run: close(() => useStore.getState().setSettings({ locale: otherLocale })),
    },
    { key: "customize-nav", icon: <SlidersHorizontal />, label: t("nav.customize"), keywords: "sidebar dock pin hide spaces menu", run: openNavEditor },
    { key: "shortcuts", icon: <Keyboard />, label: t("shortcuts.title"), run: openShortcuts, meta: <Kbd>?</Kbd> },
    ...(install === "available" ? [{ key: "install", icon: <DownloadSimple />, label: t("settings.installApp"), run: close(() => void promptInstall()) }] : []),
    ...(all
      ? [
          { key: "theme-system", icon: <Desktop />, label: t("palette.systemTheme"), run: setTheme("system") },
          {
            key: "sidebar",
            icon: <SidebarSimple />,
            label: t("palette.toggleSidebar"),
            run: close(() => useStore.getState().setSettings({ sidebarCollapsed: !useStore.getState().settings.sidebarCollapsed })),
          },
        ]
      : []),
  ];
  const navRows = (items = [...NAV, SETTINGS_NAV]): Row[] => items.map((n) => ({ key: `nav-${n.href}`, icon: <n.icon />, label: t(n.label), run: go(n.href) }));
  const byLabel = (rows: Row[]) => rows.filter((r) => typeof r.label !== "string" || show(r.keywords ? `${r.label} ${r.keywords}` : r.label));

  const groups: { id?: string; heading: string; rows: Row[] }[] = [];
  if (mode === "search") {
    let recent: NavItem[] = [];
    if (q) {
      groups.push({ heading: t("nav.tasks"), rows: taskRows(tasks.filter((x) => matches(x.title, q)).slice(0, 6)) });
      groups.push({ heading: t("nav.notes"), rows: noteRows(searchNotes(notes, q).slice(0, 6)) });
      // Read once per keystroke rather than subscribing to every module while the palette is open.
      for (const hits of searchEverywhere(useStore.getState(), q).slice(0, 8)) {
        groups.push({ id: hits[0].kind, heading: t(moduleNav(SEARCH_HOME[hits[0].kind]).label), rows: hitRows(hits) });
      }
      groups.push({ heading: t("palette.markets"), rows: marketRows(q).slice(0, 4) });
    }
    groups.push({ heading: t("palette.actions"), rows: byLabel(commandRows(false)) });
    if (!q) {
      const active = NAV.find((item) => isActive(pathname, item.href));
      recent = recentModules(NAV, navUsage, [...(hiddenModules ?? []), ...(active ? [active.href] : [])]);
      groups.push({ heading: t("palette.recent"), rows: navRows(recent) });
      groups.push({
        heading: t("palette.modes"),
        rows: MODE_ORDER.map((m) => {
          const M = MODES[m];
          return { key: `mode-${m}`, icon: <M.icon />, label: t(M.label), meta: <Kbd>{M.prefix}</Kbd>, run: () => chooseMode(M.prefix) };
        }),
      });
      // With nothing typed the watchlist is one keystroke away; a query lists its matches above instead.
      groups.push({ heading: t("palette.markets"), rows: marketRows("") });
    }
    groups.push({ heading: t("palette.goTo"), rows: byLabel(navRows([...NAV, SETTINGS_NAV].filter((item) => !recent.includes(item)))) });
  } else if (mode === "task") {
    const parsed = parseCapture(q, today);
    const { title, projectId } = resolveCapture(parsed, projects, useUI.getState().activeProjectId ?? undefined);
    const project = projects.find((p) => p.id === projectId);
    const rows: Row[] = [];
    if (title) {
      rows.push({
        key: "add-task",
        icon: <PlusCircle weight="fill" />,
        label: <span className="truncate">{t("palette.addTask", { title })}</span>,
        meta: (
          <span className="flex items-center gap-1.5">
            {parsed.due && <Badge>{formatDue(locale, parsed.due, today)}{parsed.time && ` ${parsed.time}`}</Badge>}
            {parsed.recurrence !== "none" && <Badge>{t(`recurrence.${parsed.recurrence}`)}</Badge>}
            {parsed.priority > 0 && <Badge>{t(`priority.${parsed.priority}`)}</Badge>}
            {project && <Badge color={project.color}>{project.name}</Badge>}
          </span>
        ),
        run: close(() => {
          const task = useStore.getState().addTask({ title, priority: parsed.priority, due: parsed.due, time: parsed.time, recurrence: parsed.recurrence, projectId: project?.id });
          toast(t("capture.taskSaved"), { description: task.title, action: { label: t("common.open"), onClick: () => openTask(task.id) } });
        }),
      });
    }
    rows.push({ key: "open-capture", icon: <NotePencil />, label: t("palette.openCapture"), run: () => openCapture("task") });
    groups.push({ heading: t("palette.mode.task"), rows });
  } else if (mode === "note") {
    const hits = q ? searchNotes(notes, q) : [...notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    groups.push({ heading: t("nav.notes"), rows: noteRows(hits.slice(0, 8)) });
    if (q) {
      groups.push({
        heading: t("palette.actions"),
        rows: [{ key: "create-note", icon: <NotePencil />, label: <span className="truncate">{t("palette.createNote", { title: q })}</span>, run: () => goNote(useStore.getState().addNote({ title: q }).id)() }],
      });
    }
    groups.push({ heading: t("palette.templates"), rows: byLabel(templateRows()) });
  } else if (mode === "finance") {
    groups.push({ heading: t("palette.markets"), rows: marketRows(q) });
  } else if (mode === "command") {
    groups.push({ heading: t("palette.actions"), rows: byLabel(commandRows(true)) });
    groups.push({ heading: t("palette.goTo"), rows: byLabel(navRows()) });
  } else {
    groups.push({
      heading: t("nav.assistant"),
      rows: [
        q
          ? {
              key: "ask",
              icon: <Sparkle weight="fill" />,
              label: <span className="truncate">{t("palette.ask", { prompt: q })}</span>,
              run: () => {
                askAssistant(q);
                router.push("/assistant");
              },
            }
          : { key: "open-assistant", icon: <Sparkle />, label: t("palette.openAssistant"), run: go("/assistant") },
      ],
    });
  }

  const active = mode === "search" ? null : MODES[mode];
  const ModeIcon = active?.icon ?? MagnifyingGlass;

  return (
    <Command shouldFilter={false} loop label={t("shell.search")}>
      <div className="flex h-14 items-center gap-3 border-b border-hairline px-4">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            key={mode}
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.6, opacity: 0 }}
            transition={spring.snappy}
            className={active ? "icon-tile size-7 shrink-0" : "grid size-7 shrink-0 place-items-center text-fg-subtle"}
          >
            <ModeIcon weight={active ? "fill" : "bold"} className="size-[18px]" />
          </motion.span>
        </AnimatePresence>
        <Command.Input
          ref={inputRef}
          value={input}
          onValueChange={setInput}
          placeholder={active ? `${active.prefix} ${t(active.placeholder)}` : t("palette.placeholder")}
          className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-fg-subtle"
        />
        {active && <Badge className="hidden bg-accent-soft text-accent-text sm:inline-flex">{t(active.label)}</Badge>}
        <span className="hidden sm:inline-flex"><Kbd>esc</Kbd></span>
      </div>
      <Command.List label={t("palette.suggestions")} className="max-h-[min(60dvh,480px)] overflow-y-auto p-2">
        <Command.Empty className="px-3 py-8 text-center text-sm text-fg-muted">{t("palette.empty")}</Command.Empty>
        {groups
          .filter((g) => g.rows.length > 0)
          .map((g) => (
            <Command.Group key={g.id ?? g.heading} heading={g.heading} className={groupCls}>
              {g.rows.map((r) => (
                <Command.Item key={r.key} value={r.key} onSelect={r.run} className={itemCls}>
                  {r.icon}
                  <span className="flex min-w-0 flex-1 items-center">{r.label}</span>
                  {r.meta && <span className="ml-auto shrink-0 text-xs text-fg-subtle">{r.meta}</span>}
                </Command.Item>
              ))}
            </Command.Group>
          ))}
      </Command.List>
      <div className="flex h-10 items-center gap-4 border-t border-hairline px-4 text-[11px] text-fg-subtle">
        <span className="hidden items-center gap-1.5 sm:flex [&_svg]:size-3.5">
          <ArrowElbowDownLeft weight="bold" />
          {t("palette.hint.select")}
        </span>
        <span className="hidden items-center gap-1.5 sm:flex [&_svg]:size-3.5">
          <ArrowsDownUp weight="bold" />
          {t("palette.hint.navigate")}
        </span>
        {/* The prefixes double as tap targets, so phones get the quick modes without typing symbols. */}
        <span className="flex items-center gap-1 sm:ml-auto" role="group" aria-label={t("palette.modes")}>
          {(Object.keys(SPOTLIGHT_PREFIXES) as SpotlightPrefix[]).map((p) => {
            const m = SPOTLIGHT_PREFIXES[p];
            return (
              <button
                key={p}
                type="button"
                title={t(MODES[m].label)}
                aria-label={t(MODES[m].label)}
                aria-pressed={mode === m}
                onKeyDown={(event) => {
                  // Let Enter activate this button, not cmdk's highlighted result.
                  if (event.key === "Enter") event.stopPropagation();
                }}
                onClick={() => chooseMode(mode === m ? null : p)}
                className={
                  mode === m
                    ? "grid h-6 min-w-6 place-items-center rounded-md bg-accent-soft px-1.5 font-mono text-xs font-semibold text-accent-text"
                    : "grid h-6 min-w-6 place-items-center rounded-md border border-hairline bg-fill px-1.5 font-mono text-xs font-medium text-fg-muted hover:bg-fill-strong"
                }
              >
                {p}
              </button>
            );
          })}
        </span>
      </div>
    </Command>
  );
}

export function CommandPalette() {
  const t = useT();
  const open = useUI((s) => s.paletteOpen);
  const setPalette = useUI((s) => s.setPalette);
  const returnFocus = useRef<HTMLElement | null>(null);
  const editorWasOpen = useRef(false);
  return (
    <D.Root open={open} onOpenChange={setPalette}>
      <D.Portal>
        <D.Overlay className="fade-in fixed inset-0 z-50 bg-black/25 backdrop-blur-[3px] dark:bg-black/55" />
        <D.Content
          className="glass-strong spotlight-in fixed top-[max(env(safe-area-inset-top),12px)] left-1/2 z-50 w-[calc(100%-24px)] max-w-[640px] -translate-x-1/2 overflow-hidden rounded-[22px] outline-none sm:top-[14vh]"
          aria-describedby={undefined}
          onOpenAutoFocus={() => {
            const active = document.activeElement;
            returnFocus.current = active instanceof HTMLElement ? active : null;
            editorWasOpen.current = useUI.getState().navEditorOpen;
          }}
          onCloseAutoFocus={(event) => {
            const { captureOpen, taskId, shortcutsOpen, navEditorOpen } = useUI.getState();
            if (shortcutsOpen || (navEditorOpen && !editorWasOpen.current)) {
              event.preventDefault();
              return;
            }
            if (!captureOpen && !taskId && document.activeElement === document.body) {
              returnFocus.current?.focus({ preventScroll: true });
            }
          }}
        >
          <D.Title className="sr-only">{t("shell.search")}</D.Title>
          <PaletteBody openShortcuts={() => useUI.getState().openShortcuts(returnFocus.current)} openNavEditor={() => {
            if (useUI.getState().navEditorOpen) setPalette(false);
            else useUI.getState().setNavEditor(true, returnFocus.current);
          }} />
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
