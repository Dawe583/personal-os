"use client";

import { CalendarCheck, CalendarDots, CheckCircle, CheckSquareOffset, DotsThree, Flag, FolderPlus, FunnelSimple, FunnelX, Kanban, ListBullets, ListChecks, PencilSimple, Plus, Repeat, Trash, Tray, WarningCircle } from "@/components/icons";
import { motion } from "motion/react";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Page } from "@/components/shell/Page";
import { Dialog, Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/overlays";
import { Button, Card, EmptyState, Field, Input, ProgressBar, Segmented, Stat } from "@/components/ui/primitives";
import { CalendarExportButton } from "@/components/ui/CalendarExportButton";
import { PALETTE } from "@/lib/accents";
import { addDays, dayKey } from "@/lib/dates";
import { useToday } from "@/lib/hooks";
import { plural, useLocale, useT } from "@/lib/i18n";
import { spring } from "@/lib/motion";
import { useStore } from "@/lib/store";
import type { DayKey, ID, Project, Settings, Task, TaskStatus } from "@/lib/types";
import { useUI } from "@/lib/ui";
import { cn } from "@/lib/utils";
import { KanbanBoard } from "./KanbanBoard";
import { CalendarView } from "./CalendarView";
import { TaskRow } from "./TaskRow";
import { matchesQuickFilter, QUICK_FILTERS, quickFilterCounts, type QuickFilter } from "./filters";

type View = Settings["tasksView"];
type Filter = "all" | "inbox" | ID;

const QUICK_ICON: Record<QuickFilter, ReactNode> = {
  all: null,
  high: <Flag weight="fill" className="text-danger" />,
  recurring: <Repeat />,
  subtasks: <ListChecks />,
  overdue: <WarningCircle />,
};

const GROUPS = ["overdue", "today", "upcoming", "later", "none"] as const;

function dueGroup(due: DayKey | undefined, today: DayKey, through: DayKey): (typeof GROUPS)[number] {
  if (!due) return "none";
  if (due < today) return "overdue";
  if (due === today) return "today";
  return due <= through ? "upcoming" : "later";
}

function ListView({ tasks, today, showProject }: { tasks: Task[]; today: DayKey; showProject: boolean }) {
  const t = useT();
  const [showDone, setShowDone] = useState(false);
  const open = tasks.filter((x) => x.status !== "done");
  const done = tasks.filter((x) => x.status === "done").sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
  const sorted = [...open].sort((a, b) => (a.due ?? "~").localeCompare(b.due ?? "~") || b.priority - a.priority || a.order - b.order);
  const through = addDays(today, 7);

  if (tasks.length === 0) return <EmptyState icon={<CheckSquareOffset />} title={t("tasks.empty")} hint={t("tasks.emptyHint")} />;
  return (
    <div className="flex flex-col gap-6">
      {open.length === 0 && <p className="px-2.5 py-2 text-sm text-fg-muted">{t("tasks.allDone")}</p>}
      {GROUPS.map((group) => {
        const items = sorted.filter((x) => dueGroup(x.due, today, through) === group);
        if (items.length === 0) return null;
        return (
          <section key={group}>
            <h2 className={cn("mb-1 flex items-center gap-2 px-2.5 text-xs font-semibold tracking-wide uppercase", group === "overdue" ? "text-danger" : "text-fg-subtle")}>
              {t(`tasks.group.${group}`)}
              <span className="tabular font-medium opacity-70">{items.length}</span>
              <span aria-hidden className="h-px flex-1 bg-hairline" />
            </h2>
            {items.map((x) => (
              <TaskRow key={x.id} task={x} today={today} showProject={showProject} />
            ))}
          </section>
        );
      })}
      {done.length > 0 && (
        <section>
          <button type="button" onClick={() => setShowDone((v) => !v)} aria-expanded={showDone} className="mb-1 flex items-center gap-2 rounded-lg px-2.5 py-1 text-xs font-semibold tracking-wide text-fg-subtle uppercase hover:text-fg">
            {t("status.done")}
            <span className="tabular font-medium opacity-70">{done.length}</span>
            <span className="font-medium normal-case">{showDone ? t("common.hide") : t("common.show")}</span>
          </button>
          {showDone && done.map((x) => <TaskRow key={x.id} task={x} today={today} showProject={showProject} showFocus={false} />)}
        </section>
      )}
    </div>
  );
}

function ProjectDialog({ project, open, onClose }: { project?: Project; open: boolean; onClose: () => void }) {
  const t = useT();
  const nameInput = useRef<HTMLInputElement>(null);
  const { addProject, updateProject } = useStore.getState();
  const [name, setName] = useState(project?.name ?? "");
  const [color, setColor] = useState(project?.color ?? PALETTE[0]);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()} title={project ? t("projects.edit") : t("projects.new")} onOpenAutoFocus={(e) => { e.preventDefault(); nameInput.current?.focus(); }}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          if (project) updateProject(project.id, { name: name.trim(), color });
          else addProject(name, color);
          onClose();
        }}
      >
        <Field label={t("projects.name")}>
          <Input ref={nameInput} autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={t("projects.namePlaceholder")} />
        </Field>
        <ColorPicker value={color} onChange={setColor} label={t("common.color")} />
        <Button type="submit" variant="primary" disabled={!name.trim()} className="self-end">
          {t("common.save")}
        </Button>
      </form>
    </Dialog>
  );
}

export function ColorPicker({ value, onChange, label }: { value: string; onChange: (c: string) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2.5">
      {PALETTE.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value === c}
          aria-label={c}
          onClick={() => onChange(c)}
          className={cn("size-8 rounded-full transition-transform", value === c && "scale-110 ring-2 ring-fg ring-offset-2 ring-offset-bg-elevated")}
          style={{ background: c }}
        />
      ))}
    </div>
  );
}

function TasksOverview({ tasks, today }: { tasks: Task[]; today: DayKey }) {
  const t = useT();
  const open = tasks.filter((task) => task.status !== "done");
  const dueToday = open.filter((task) => task.due === today).length;
  const overdue = open.filter((task) => task.due && task.due < today).length;
  const doneToday = tasks.filter((task) => task.completedAt && dayKey(new Date(task.completedAt)) === today).length;
  if (tasks.length === 0) return null;
  const metrics = [
    { icon: <ListChecks weight="duotone" />, label: t("tasks.overview.open"), value: open.length, sub: t("tasks.overview.openSub") },
    { icon: <CalendarCheck weight="duotone" />, label: t("tasks.overview.today"), value: dueToday, sub: t("tasks.overview.todaySub") },
    { icon: <WarningCircle weight="duotone" />, label: t("tasks.overview.overdue"), value: overdue, sub: t("tasks.overview.overdueSub") },
    { icon: <CheckCircle weight="duotone" />, label: t("tasks.overview.doneToday"), value: doneToday, sub: t("tasks.overview.doneTodaySub") },
  ];
  return (
    <div className="compact-overview mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="tasks-overview">
      {metrics.map((metric) => (
        <Card key={metric.label} className="p-3 sm:p-4">
          <Stat icon={metric.icon} label={metric.label} value={metric.value} sub={metric.sub} wrapSub />
        </Card>
      ))}
    </div>
  );
}

export function TasksView() {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  const tasks = useStore((s) => s.tasks);
  const projects = useStore((s) => s.projects);
  const { addTask, deleteProject, restoreProject, setSettings } = useStore.getState();
  const view = useStore((s) => s.settings.tasksView);
  const [filter, setFilter] = useState<Filter>("all");
  const [quick, setQuick] = useState<QuickFilter>("all");
  const allFilter = useRef<HTMLButtonElement>(null);
  const [draft, setDraft] = useState("");
  const [projectDialog, setProjectDialog] = useState<{ open: boolean; project?: Project }>({ open: false });
  const requestedTask = useSearchParams().get("task");
  const openedRequestedTask = useRef<string | null>(null);

  const activeProject = projects.find((p) => p.id === filter);
  const effective: Filter = filter === "all" || filter === "inbox" || activeProject ? filter : "all";
  /** Tasks of the project on screen. The quick filter narrows these further into `visible`. */
  const scoped = useMemo(
    () => tasks.filter((x) => (effective === "all" ? true : effective === "inbox" ? !x.projectId : x.projectId === effective)),
    [tasks, effective],
  );
  const visible = useMemo(() => (quick === "all" ? scoped : scoped.filter((x) => matchesQuickFilter(x, quick, today))), [scoped, quick, today]);
  const noMatch = scoped.length > 0 && visible.length === 0;
  const quickCounts = useMemo(() => quickFilterCounts(scoped, today), [scoped, today]);
  const openCount = visible.filter((x) => x.status !== "done").length;
  const scopedOpen = scoped.filter((x) => x.status !== "done").length;
  const projectId = activeProject?.id;

  useEffect(() => {
    if (!requestedTask || openedRequestedTask.current === requestedTask) return;
    if (tasks.some((task) => task.id === requestedTask)) {
      openedRequestedTask.current = requestedTask;
      useUI.getState().openLinkedTask(requestedTask);
    }
  }, [requestedTask, tasks]);

  // Quick Capture reads this to file a new task under the project on screen.
  useEffect(() => {
    useUI.getState().setActiveProject(projectId ?? null);
    return () => useUI.getState().setActiveProject(null);
  }, [projectId]);
  const add = (title: string, status: TaskStatus = "todo", due?: DayKey) => {
    const task = addTask({ title, status, projectId, due });
    // Reveal the saved task without changing its priority, date, or project to fit the filter.
    if (!matchesQuickFilter(task, quick, today)) {
      setQuick("all");
      toast(t("tasks.filter.revealed", { filter: t(`tasks.filter.${quick}`) }));
    }
  };

  const chip = (id: Filter, label: string, opts: { color?: string; icon?: React.ReactNode; count: number }) => (
    <button
      key={id}
      type="button"
      role="tab"
      aria-selected={effective === id}
      onClick={() => setFilter(id)}
      className={cn(
        "relative flex h-10 shrink-0 items-center rounded-xl border px-3.5 text-[13px] font-semibold transition-colors [&_svg]:size-3.5",
        effective === id ? "border-transparent text-accent-text" : "border-transparent text-fg-muted hover:bg-fill hover:text-fg",
      )}
    >
      {effective === id && <motion.span layoutId="tasks-list-filter" aria-hidden className="absolute inset-0 rounded-xl bg-accent-soft shadow-[inset_0_1px_0_var(--specular),0_1px_2px_rgb(0_0_0/0.04)]" transition={spring.indicator} />}
      <span className="relative flex items-center gap-2">
        {opts.color && <span className="size-2 rounded-full" style={{ background: opts.color, boxShadow: `0 0 0 3px color-mix(in oklab, ${opts.color} 18%, transparent)` }} />}
        {opts.icon}
        {label}
        <span className="tabular text-xs text-fg-subtle">{opts.count}</span>
      </span>
    </button>
  );
  const countOpen = (pred: (x: Task) => boolean) => tasks.filter((x) => x.status !== "done" && pred(x)).length;

  return (
    <Page
      wide={view !== "list"}
      title={activeProject?.name ?? (effective === "inbox" ? t("tasks.inbox") : t("nav.tasks"))}
      subtitle={`${openCount} ${plural(locale, openCount, [t("tasks.open.one"), t("tasks.open.few"), t("tasks.open.many")])}`}
      actions={
        <>
        {view === "calendar" && <CalendarExportButton />}
        <Segmented<View>
          label={t("tasks.view")}
          value={view}
          onChange={(tasksView) => setSettings({ tasksView })}
          className="[&>button]:flex-none"
          options={[
            { value: "list", label: <span className="hidden sm:inline">{t("tasks.view.list")}</span>, icon: <ListBullets />, title: t("tasks.view.list") },
            { value: "board", label: <span className="hidden sm:inline">{t("tasks.view.board")}</span>, icon: <Kanban />, title: t("tasks.view.board") },
            { value: "calendar", label: <span className="hidden sm:inline">{t("tasks.view.calendar")}</span>, icon: <CalendarDots />, title: t("tasks.view.calendar") },
          ]}
        />
        </>
      }
    >
      <div className="task-project-bar scrollbar-none scroll-fade-x mb-3 flex items-center gap-1 overflow-x-auto lg:flex-wrap lg:[mask-image:none]">
        <div role="tablist" aria-label={t("tasks.projects")} className="flex shrink-0 items-center gap-1 lg:shrink lg:flex-wrap">
          {chip("all", t("common.all"), { count: countOpen(() => true) })}
          {chip("inbox", t("tasks.inbox"), { icon: <Tray />, count: countOpen((x) => !x.projectId) })}
          {projects.map((p) => chip(p.id, p.name, { color: p.color, count: countOpen((x) => x.projectId === p.id) }))}
        </div>
        <button type="button" onClick={() => setProjectDialog({ open: true })} className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-dashed border-hairline-strong px-3.5 text-[13px] font-medium text-fg-muted hover:border-accent hover:text-accent-text">
          <FolderPlus className="size-3.5" />
          {t("projects.new")}
        </button>
      </div>

      <div role="group" aria-label={t("tasks.filter")} className="task-quickbar scrollbar-none scroll-fade-x -mx-4 mb-4 flex items-center gap-1.5 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-wrap lg:px-0 lg:[mask-image:none]">
        <FunnelSimple aria-hidden className="mr-0.5 size-4 shrink-0 text-fg-subtle" />
        {QUICK_FILTERS.map((id) => {
          const on = quick === id;
          return (
            <button
              key={id}
              type="button"
              ref={id === "all" ? allFilter : undefined}
              aria-pressed={on}
              data-filter={id}
              onClick={() => setQuick(on ? "all" : id)}
              className={cn(
                "relative flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-medium transition-[background,border-color,color,box-shadow] [&_svg]:size-3.5",
                on ? "border-transparent text-accent-text" : "border-hairline bg-bg-elevated/72 text-fg-muted shadow-[inset_0_1px_0_var(--specular)] hover:bg-fill hover:text-fg",
              )}
            >
              {on && <motion.span layoutId="tasks-quick-filter" aria-hidden className="absolute inset-0 rounded-full bg-accent-soft shadow-[inset_0_1px_0_var(--specular)]" transition={spring.indicator} />}
              <span className="relative flex items-center gap-1.5">
                {QUICK_ICON[id]}
                {t(`tasks.filter.${id}`)}
                <span className={cn("tabular text-[11.5px]", on ? "opacity-80" : "text-fg-subtle")}>{quickCounts[id]}</span>
              </span>
            </button>
          );
        })}
      </div>

      <TasksOverview tasks={scoped} today={today} />

      {activeProject && (
        <Card className="mb-4 flex items-center gap-4 py-4">
          <span className="size-3 shrink-0 rounded-full" style={{ background: activeProject.color }} />
          <div className="min-w-0 flex-1">
            <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[13px]">
              <span className="font-medium text-fg-muted">{t("projects.progress")}</span>
              <span className="tabular text-fg-subtle">
                {scoped.length - scopedOpen}/{scoped.length}
              </span>
            </div>
            <ProgressBar label={activeProject.name} value={scoped.length ? (scoped.length - scopedOpen) / scoped.length : 0} color={activeProject.color} />
          </div>
          <Menu>
            <MenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={t("projects.actions")}>
                <DotsThree />
              </Button>
            </MenuTrigger>
            <MenuContent align="end">
              <MenuItem onSelect={() => setProjectDialog({ open: true, project: activeProject })}>
                <PencilSimple />
                {t("common.edit")}
              </MenuItem>
              <MenuItem
                danger
                onSelect={() => {
                  const project = activeProject;
                  const index = projects.indexOf(project);
                  const taskIds = tasks.filter((x) => x.projectId === project.id).map((x) => x.id);
                  deleteProject(project.id);
                  setFilter("all");
                  toast(t("projects.deleted"), {
                    description: project.name,
                    action: {
                      label: t("common.undo"),
                      onClick: () => {
                        restoreProject(project, taskIds, index);
                        setFilter(project.id);
                      },
                    },
                  });
                }}
              >
                <Trash />
                {t("common.delete")}
              </MenuItem>
            </MenuContent>
          </Menu>
        </Card>
      )}

      {/* Keep the current view mounted: the board and calendar own their drafts and selected day. */}
      {noMatch && (
        <Card data-testid="tasks-no-match" className="mb-4 flex flex-wrap items-center gap-3 p-3 sm:p-4">
          <FunnelX aria-hidden className="size-5 shrink-0 text-fg-muted" />
          <div role="status" className="min-w-0 flex-[1_1_10rem]">
            <p className="text-sm font-semibold">{t("tasks.filter.empty")}</p>
            <p className="text-[13px] text-fg-muted">{t("tasks.filter.emptyHint", { filter: t(`tasks.filter.${quick}`) })}</p>
          </div>
          <Button variant="primary" size="sm" onClick={() => { setQuick("all"); allFilter.current?.focus(); }}>
            {t("tasks.filter.reset")}
          </Button>
        </Card>
      )}
      {view === "list" ? (
        <Card className="task-list-card px-2.5 sm:px-4">
          <form
            className={cn("task-composer flex gap-2", !noMatch && "mb-4")}
            onSubmit={(e) => {
              e.preventDefault();
              if (!draft.trim()) return;
              add(draft);
              setDraft("");
            }}
          >
            <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t("tasks.addPlaceholder")} aria-label={t("tasks.addPlaceholder")} className="task-composer-input" />
            <Button type="submit" variant="primary" size="icon" aria-label={t("common.add")} disabled={!draft.trim()}>
              <Plus />
            </Button>
          </form>
          {!noMatch && <ListView tasks={visible} today={today} showProject={!activeProject} />}
        </Card>
      ) : view === "board" ? (
        <KanbanBoard tasks={visible} today={today} onAdd={add} />
      ) : (
        <CalendarView tasks={visible} today={today} showProject={!activeProject} onAdd={(title, due) => add(title, "todo", due)} />
      )}

      {projectDialog.open && <ProjectDialog key={projectDialog.project?.id ?? "new"} open project={projectDialog.project} onClose={() => setProjectDialog({ open: false })} />}
    </Page>
  );
}
