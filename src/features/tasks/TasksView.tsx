"use client";

import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, TouchSensor, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { CalendarDots, CheckSquareOffset, DotsThree, Flag, FolderPlus, Kanban, ListBullets, PencilSimple, Plus, Trash, Tray } from "@phosphor-icons/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Page } from "@/components/shell/Page";
import { Dialog, Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/overlays";
import { Badge, Button, Card, EmptyState, Field, Input, ProgressBar, Segmented } from "@/components/ui/primitives";
import { PALETTE } from "@/lib/accents";
import { dueLabelKind } from "@/lib/dates";
import { useToday } from "@/lib/hooks";
import { plural, useLocale, useT } from "@/lib/i18n";
import type { MessageKey } from "@/lib/locales/en";
import { useStore } from "@/lib/store";
import type { DayKey, ID, Project, Task, TaskStatus } from "@/lib/types";
import { useUI } from "@/lib/ui";
import { cn } from "@/lib/utils";
import { CalendarView } from "./CalendarView";
import { DueBadge, PRIORITY_COLOR, TaskRow, useTaskCompletionToast } from "./TaskRow";
import { boardCollision } from "./collision";
import { useTasksView } from "./viewState";

type View = "list" | "board" | "calendar";
type Filter = "all" | "inbox" | ID;

const STATUSES: TaskStatus[] = ["todo", "doing", "done"];

function BoardCard({ task, today, overlay }: { task: Task; today: DayKey; overlay?: boolean }) {
  const project = useStore((s) => (task.projectId ? s.projects.find((p) => p.id === task.projectId) : undefined));
  const openTask = useUI((s) => s.openTask);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id, data: { status: task.status } });
  return (
    <div
      ref={overlay ? undefined : setNodeRef}
      style={overlay ? undefined : { transform: CSS.Transform.toString(transform), transition }}
      {...(overlay ? {} : attributes)}
      {...(overlay ? {} : listeners)}
      onClick={() => openTask(task.id)}
      className={cn(
        "glass-strong cursor-grab touch-manipulation rounded-2xl p-3 text-left !shadow-(--shadow-glass) select-none active:cursor-grabbing",
        isDragging && !overlay && "opacity-30",
        overlay && "rotate-[1.5deg] !shadow-(--shadow-float)",
      )}
    >
      <p className={cn("text-[14px] leading-snug", task.status === "done" && "text-fg-subtle line-through")}>{task.title}</p>
      {(task.priority > 0 || project || task.due) && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {task.priority > 0 && <Flag className="size-3.5" style={{ color: PRIORITY_COLOR[task.priority] }} weight="fill" />}
          {project && <Badge color={project.color}>{project.name}</Badge>}
          <DueBadge due={task.due} today={today} done={task.status === "done"} />
        </div>
      )}
    </div>
  );
}

function BoardColumn({ status, tasks, today, onAdd }: { status: TaskStatus; tasks: Task[]; today: DayKey; onAdd: (title: string) => void }) {
  const t = useT();
  const { setNodeRef, isOver } = useDroppable({ id: `col-${status}`, data: { status } });
  const [draft, setDraft] = useState("");
  return (
    <section className={cn("glass flex w-[78vw] max-w-[340px] shrink-0 snap-center flex-col rounded-(--radius-card) p-3 transition-colors md:w-auto md:max-w-none md:shrink", isOver && "!border-accent")}>
      <header className="flex h-8 items-center justify-between px-1.5">
        <h2 className="text-[13px] font-semibold tracking-wide text-fg-muted uppercase">{t(`status.${status}`)}</h2>
        <span className="tabular text-xs text-fg-subtle">{tasks.length}</span>
      </header>
      <SortableContext items={tasks.map((x) => x.id)} strategy={verticalListSortingStrategy}>
        <div ref={setNodeRef} className="mt-2 flex min-h-24 flex-1 flex-col gap-2">
          {tasks.map((x) => (
            <BoardCard key={x.id} task={x} today={today} />
          ))}
          {tasks.length === 0 && <p className="grid flex-1 place-items-center rounded-2xl border border-dashed border-hairline-strong py-6 text-xs text-fg-subtle">{t("tasks.dropHere")}</p>}
        </div>
      </SortableContext>
      {status !== "done" && (
        <form
          className="mt-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!draft.trim()) return;
            onAdd(draft);
            setDraft("");
          }}
        >
          <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t("tasks.addPlaceholder")} aria-label={t("tasks.addPlaceholder")} className="h-9 text-[13px]" />
        </form>
      )}
    </section>
  );
}

function Board({ tasks, today, onAdd }: { tasks: Task[]; today: DayKey; onAdd: (title: string, status: TaskStatus) => void }) {
  const moveTask = useStore((s) => s.moveTask);
  const notifyCompletion = useTaskCompletionToast();
  const [activeId, setActiveId] = useState<ID | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const columns = useMemo(
    () => Object.fromEntries(STATUSES.map((s) => [s, tasks.filter((x) => x.status === s).sort((a, b) => a.order - b.order)])) as Record<TaskStatus, Task[]>,
    [tasks],
  );
  const active = tasks.find((x) => x.id === activeId);

  const onDragEnd = (e: DragEndEvent) => {
    setActiveId(null);
    const { active: a, over } = e;
    if (!over || a.id === over.id) return;
    const status = over.data.current?.status as TaskStatus | undefined;
    if (!status) return;
    const overId = String(over.id);
    // Indexes are positions within the visible (filtered) column; map them onto the full column order.
    const all = useStore.getState().tasks.filter((x) => x.status === status && x.id !== a.id).sort((x, y) => x.order - y.order);
    const index = overId.startsWith("col-") ? all.length : Math.max(0, all.findIndex((x) => x.id === overId));
    const from = columns[status].findIndex((x) => x.id === a.id);
    const to = columns[status].findIndex((x) => x.id === overId);
    moveTask(String(a.id), status, from !== -1 && to > from ? index + 1 : index);
    const task = tasks.find((x) => x.id === a.id);
    if (task) notifyCompletion(task, status);
  };

  return (
    <DndContext sensors={sensors} collisionDetection={boardCollision} onDragStart={(e: DragStartEvent) => setActiveId(String(e.active.id))} onDragEnd={onDragEnd} onDragCancel={() => setActiveId(null)}>
      <div className="scrollbar-none -mx-4 flex snap-x snap-mandatory items-start gap-3 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6 md:mx-0 md:grid md:grid-cols-3 md:overflow-visible md:px-0">
        {STATUSES.map((s) => (
          <BoardColumn key={s} status={s} tasks={columns[s]} today={today} onAdd={(title) => onAdd(title, s)} />
        ))}
      </div>
      <DragOverlay dropAnimation={{ duration: 180 }}>{active && <BoardCard task={active} today={today} overlay />}</DragOverlay>
    </DndContext>
  );
}

const GROUPS: { id: string; label: MessageKey; match: (kind: ReturnType<typeof dueLabelKind>) => boolean }[] = [
  { id: "overdue", label: "tasks.group.overdue", match: (k) => k === "overdue" },
  { id: "today", label: "tasks.group.today", match: (k) => k === "today" },
  { id: "upcoming", label: "tasks.group.upcoming", match: (k) => k === "tomorrow" || k === "later" },
  { id: "none", label: "tasks.group.none", match: (k) => k === "none" },
];

function ListView({ tasks, today, showProject }: { tasks: Task[]; today: DayKey; showProject: boolean }) {
  const t = useT();
  const [showDone, setShowDone] = useState(false);
  const open = tasks.filter((x) => x.status !== "done");
  const done = tasks.filter((x) => x.status === "done").sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
  const sorted = [...open].sort((a, b) => (a.due ?? "~").localeCompare(b.due ?? "~") || b.priority - a.priority || a.order - b.order);

  if (tasks.length === 0) return <EmptyState icon={<CheckSquareOffset />} title={t("tasks.empty")} hint={t("tasks.emptyHint")} />;
  return (
    <div className="flex flex-col gap-4">
      {open.length === 0 && <p className="px-2.5 py-2 text-sm text-fg-muted">{t("tasks.allDone")}</p>}
      {GROUPS.map((g) => {
        const items = sorted.filter((x) => g.match(dueLabelKind(x.due, today)));
        if (items.length === 0) return null;
        return (
          <section key={g.id}>
            <h3 className={cn("mb-1 flex items-center gap-2 px-2.5 text-xs font-semibold tracking-wide uppercase", g.id === "overdue" ? "text-danger" : "text-fg-subtle")}>
              {t(g.label)}
              <span className="tabular font-medium opacity-70">{items.length}</span>
            </h3>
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

export function TasksView() {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  const tasks = useStore((s) => s.tasks);
  const projects = useStore((s) => s.projects);
  const { addTask, deleteProject, restoreProject, setSettings } = useStore.getState();
  const layout = useStore((s) => s.settings.tasksView);
  const calendar = useTasksView((s) => s.calendar);
  const view: View = calendar ? "calendar" : layout;
  const setView = (next: View) => {
    useTasksView.getState().setCalendar(next === "calendar");
    if (next !== "calendar") setSettings({ tasksView: next });
  };
  const [filter, setFilter] = useState<Filter>("all");
  const [draft, setDraft] = useState("");
  const [projectDialog, setProjectDialog] = useState<{ open: boolean; project?: Project }>({ open: false });

  const activeProject = projects.find((p) => p.id === filter);
  const effective: Filter = filter === "all" || filter === "inbox" || activeProject ? filter : "all";
  const visible = useMemo(
    () => tasks.filter((x) => (effective === "all" ? true : effective === "inbox" ? !x.projectId : x.projectId === effective)),
    [tasks, effective],
  );
  const openCount = visible.filter((x) => x.status !== "done").length;
  const projectId = activeProject?.id;

  // Quick Capture reads this to file a new task under the project on screen.
  useEffect(() => {
    useUI.getState().setActiveProject(projectId ?? null);
    return () => useUI.getState().setActiveProject(null);
  }, [projectId]);
  const add = (title: string, status: TaskStatus = "todo") => addTask({ title, status, projectId });

  const chip = (id: Filter, label: string, opts: { color?: string; icon?: React.ReactNode; count: number }) => (
    <button
      key={id}
      type="button"
      role="tab"
      aria-selected={effective === id}
      onClick={() => setFilter(id)}
      className={cn(
        "flex h-9 shrink-0 items-center gap-2 rounded-full border px-3.5 text-[13px] font-medium transition-colors [&_svg]:size-3.5",
        effective === id ? "glass-strong border-transparent text-fg !shadow-(--shadow-glass)" : "border-hairline text-fg-muted hover:bg-fill",
      )}
    >
      {opts.color && <span className="size-2 rounded-full" style={{ background: opts.color }} />}
      {opts.icon}
      {label}
      <span className="tabular text-xs text-fg-subtle">{opts.count}</span>
    </button>
  );
  const countOpen = (pred: (x: Task) => boolean) => tasks.filter((x) => x.status !== "done" && pred(x)).length;

  return (
    <Page
      wide={view !== "list"}
      title={activeProject?.name ?? (effective === "inbox" ? t("tasks.inbox") : t("nav.tasks"))}
      subtitle={`${openCount} ${plural(locale, openCount, [t("tasks.open.one"), t("tasks.open.few"), t("tasks.open.many")])}`}
      actions={
        <Segmented<View>
          label={t("tasks.view")}
          value={view}
          onChange={setView}
          className="[&>button]:flex-none"
          options={[
            { value: "list", label: <span className="hidden sm:inline">{t("tasks.view.list")}</span>, icon: <ListBullets />, title: t("tasks.view.list") },
            { value: "board", label: <span className="hidden sm:inline">{t("tasks.view.board")}</span>, icon: <Kanban />, title: t("tasks.view.board") },
            { value: "calendar", label: <span className="hidden sm:inline">{t("tasks.view.calendar")}</span>, icon: <CalendarDots />, title: t("tasks.view.calendar") },
          ]}
        />
      }
    >
      <div role="tablist" aria-label={t("tasks.projects")} className="scrollbar-none -mx-4 mb-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-wrap lg:px-0">
        {chip("all", t("common.all"), { count: countOpen(() => true) })}
        {chip("inbox", t("tasks.inbox"), { icon: <Tray />, count: countOpen((x) => !x.projectId) })}
        {projects.map((p) => chip(p.id, p.name, { color: p.color, count: countOpen((x) => x.projectId === p.id) }))}
        <button type="button" onClick={() => setProjectDialog({ open: true })} className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-dashed border-hairline-strong px-3.5 text-[13px] font-medium text-fg-muted hover:border-accent hover:text-accent-text">
          <FolderPlus className="size-3.5" />
          {t("projects.new")}
        </button>
      </div>

      {activeProject && (
        <Card className="mb-4 flex items-center gap-4 py-4">
          <span className="size-3 shrink-0 rounded-full" style={{ background: activeProject.color }} />
          <div className="min-w-0 flex-1">
            <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[13px]">
              <span className="font-medium text-fg-muted">{t("projects.progress")}</span>
              <span className="tabular text-fg-subtle">
                {visible.length - openCount}/{visible.length}
              </span>
            </div>
            <ProgressBar value={visible.length ? (visible.length - openCount) / visible.length : 0} color={activeProject.color} />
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

      {view === "list" ? (
        <Card className="px-2.5 sm:px-4">
          <form
            className="mb-3 flex gap-2 px-1"
            onSubmit={(e) => {
              e.preventDefault();
              if (!draft.trim()) return;
              add(draft);
              setDraft("");
            }}
          >
            <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t("tasks.addPlaceholder")} aria-label={t("tasks.addPlaceholder")} />
            <Button type="submit" variant="primary" size="icon" aria-label={t("common.add")} disabled={!draft.trim()}>
              <Plus />
            </Button>
          </form>
          <ListView tasks={visible} today={today} showProject={!activeProject} />
        </Card>
      ) : view === "board" ? (
        <Board tasks={visible} today={today} onAdd={add} />
      ) : (
        <CalendarView tasks={visible} today={today} showProject={!activeProject} onAdd={(title, due) => addTask({ title, due, projectId })} />
      )}

      {projectDialog.open && <ProjectDialog key={projectDialog.project?.id ?? "new"} open project={projectDialog.project} onClose={() => setProjectDialog({ open: false })} />}
    </Page>
  );
}
