"use client";

import { DndContext, DragOverlay, KeyboardSensor, MeasuringStrategy, MouseSensor, TouchSensor, useDroppable, useSensor, useSensors, type Announcements, type DragEndEvent, type DragOverEvent, type DragStartEvent } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowsLeftRight, CheckCircle, Circle, CircleHalf, Flag, PencilSimple, type Icon } from "@/components/icons";
import { AnimatePresence, motion } from "motion/react";
import { useMemo, useState, type KeyboardEvent } from "react";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@/components/ui/overlays";
import { Badge, Input, Kbd } from "@/components/ui/primitives";
import { isRecurring, subtaskProgress } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import type { DayKey, ID, Task, TaskStatus } from "@/lib/types";
import { useUI } from "@/lib/ui";
import { cn } from "@/lib/utils";
import { RecurrenceBadge, SubtaskBadge } from "./Subtasks";
import { DueBadge, PRIORITY_COLOR, useTaskCompletionToast } from "./TaskRow";
import { columnId, columnOf, dropLayout, dropTarget, hoverLayout, isSamePlace, layoutOf, neighbourStatus, STATUSES, type BoardLayout } from "./board";
import { boardCollision } from "./collision";
import { boardKeyboardCoordinates } from "./keyboard";

const STATUS_ICON: Record<TaskStatus, Icon> = { todo: Circle, doing: CircleHalf, done: CheckCircle };

function focusCard(id: ID) {
  document.querySelector<HTMLElement>(`[data-task-card="${window.CSS.escape(id)}"]`)?.focus({ preventScroll: true });
}

function CardFace({ task, today }: { task: Task; today: DayKey }) {
  const project = useStore((s) => (task.projectId ? s.projects.find((p) => p.id === task.projectId) : undefined));
  return (
    <>
      <p className={cn("pr-7 text-[14px] leading-snug wrap-anywhere", task.status === "done" && "text-fg-subtle line-through")}>{task.title}</p>
      {(task.priority > 0 || project || task.due || isRecurring(task) || subtaskProgress(task)) && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {task.priority > 0 && <Flag className="size-3.5" style={{ color: PRIORITY_COLOR[task.priority] }} weight="fill" />}
          {project && <Badge color={project.color}>{project.name}</Badge>}
          <DueBadge due={task.due} time={task.time} today={today} done={task.status === "done"} />
          <RecurrenceBadge task={task} />
          <SubtaskBadge task={task} />
        </div>
      )}
    </>
  );
}

const cardCls = "glass-strong rounded-2xl p-3 text-left !shadow-(--shadow-glass) select-none";

function BoardCard({ task, column, today, onMove }: { task: Task; column: TaskStatus; today: DayKey; onMove: (task: Task, status: TaskStatus) => void }) {
  const t = useT();
  const openTask = useUI((s) => s.openTask);
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: task.id, data: { status: column } });

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    // Shift + arrow sends the card one column over without picking it up.
    if (e.shiftKey && !isDragging && e.target === e.currentTarget && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      e.preventDefault();
      const to = neighbourStatus(task.status, e.key === "ArrowRight" ? 1 : -1);
      if (to) onMove(task, to);
      return;
    }
    listeners?.onKeyDown?.(e);
  };

  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className="group/card relative">
      <div
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        onKeyDown={onKeyDown}
        onClick={() => openTask(task.id)}
        data-task-card={task.id}
        aria-keyshortcuts="Shift+ArrowLeft Shift+ArrowRight"
        className={cn(
          "cursor-grab touch-manipulation transition-[background,border-color,box-shadow,translate] duration-150 active:cursor-grabbing",
          // While it is dragged the card turns into the slot it will land in.
          isDragging ? "rounded-2xl border-[1.5px] border-dashed border-accent/70 bg-accent-soft p-3" : cn(cardCls, "hover:-translate-y-px hover:border-hairline-strong hover:!shadow-(--shadow-lift)"),
        )}
      >
        <div className={cn(isDragging && "invisible")}>
          <CardFace task={task} today={today} />
        </div>
      </div>
      {!isDragging && (
        <Menu>
          <MenuTrigger asChild>
            <button
              type="button"
              aria-label={t("tasks.board.moveTask", { title: task.title })}
              title={t("tasks.board.move")}
              className="absolute top-1.5 right-1.5 grid size-7 place-items-center rounded-lg text-fg-subtle opacity-0 transition-[opacity,background,color] group-hover/card:opacity-100 hover:bg-fill-strong hover:text-fg focus-visible:opacity-100 data-[state=open]:bg-fill-strong data-[state=open]:opacity-100 [@media(hover:none)]:opacity-100"
            >
              <ArrowsLeftRight className="size-4" />
            </button>
          </MenuTrigger>
          <MenuContent align="end">
            <MenuLabel>{t("tasks.board.moveTo")}</MenuLabel>
            {STATUSES.filter((s) => s !== task.status).map((s) => {
              const StatusIcon = STATUS_ICON[s];
              return (
                <MenuItem key={s} onSelect={() => onMove(task, s)}>
                  <StatusIcon />
                  {t(`status.${s}`)}
                </MenuItem>
              );
            })}
            <MenuSeparator />
            <MenuItem onSelect={() => openTask(task.id)}>
              <PencilSimple />
              {t("tasks.edit")}
            </MenuItem>
          </MenuContent>
        </Menu>
      )}
    </div>
  );
}

function BoardColumn({
  status,
  tasks,
  today,
  dragging,
  target,
  onAdd,
  onMove,
}: {
  status: TaskStatus;
  tasks: Task[];
  today: DayKey;
  /** A card is in the air somewhere on the board. */
  dragging: boolean;
  /** The card in the air would land in this column. */
  target: boolean;
  onAdd: (title: string) => void;
  onMove: (task: Task, status: TaskStatus) => void;
}) {
  const t = useT();
  const { setNodeRef } = useDroppable({ id: columnId(status), data: { status, type: "column", empty: tasks.length === 0 } });
  const [draft, setDraft] = useState("");
  return (
    <section
      data-column={status}
      data-drop-target={target || undefined}
      className={cn(
        "glass relative isolate flex w-[78vw] max-w-[340px] shrink-0 snap-center flex-col rounded-(--radius-card) p-3 transition-[border-color,box-shadow] duration-200 md:w-auto md:max-w-none md:shrink",
        target && "!border-accent/70 !shadow-[0_0_0_4px_var(--accent-soft),var(--shadow-glass)]",
      )}
    >
      <AnimatePresence>
        {target && (
          <motion.span
            aria-hidden
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="pointer-events-none absolute inset-0 -z-10 rounded-[inherit] bg-accent-soft"
          />
        )}
      </AnimatePresence>
      <header className="flex h-8 items-center justify-between px-1.5">
        <h2 className={cn("text-[13px] font-semibold tracking-wide uppercase transition-colors", target ? "text-accent-text" : "text-fg-muted")}>{t(`status.${status}`)}</h2>
        <span className="tabular text-xs text-fg-subtle">{tasks.length}</span>
      </header>
      <SortableContext items={tasks.map((x) => x.id)} strategy={verticalListSortingStrategy}>
        <div ref={setNodeRef} className="mt-2 flex min-h-24 flex-1 flex-col gap-2">
          {tasks.map((x) => (
            <BoardCard key={x.id} task={x} column={status} today={today} onMove={onMove} />
          ))}
          {tasks.length === 0 && (
            <p className={cn("grid flex-1 place-items-center rounded-2xl border border-dashed py-6 text-xs transition-colors", dragging ? "border-accent/50 text-accent-text" : "border-hairline-strong text-fg-subtle")}>
              {t("tasks.dropHere")}
            </p>
          )}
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

/**
 * Kanban board. Cards are dragged between and inside columns with a pointer, touch (press and hold) or the keyboard
 * (Space, arrows, Space). Without dragging, Shift + arrow or the card's move menu sends a card to another column.
 */
export function KanbanBoard({ tasks, today, onAdd }: { tasks: Task[]; today: DayKey; onAdd: (title: string, status: TaskStatus) => void }) {
  const t = useT();
  const moveTask = useStore((s) => s.moveTask);
  const notifyCompletion = useTaskCompletionToast();
  const [activeId, setActiveId] = useState<ID | null>(null);
  /** Columns as shown while a card is in the air; `null` when nothing is dragged. */
  const [dragLayout, setDragLayout] = useState<BoardLayout | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const sensors = useSensors(
    // Mouse and touch are separate sensors: a pointer sensor would claim a finger first and lose it to scrolling.
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: boardKeyboardCoordinates }),
  );
  const byId = useMemo(() => new Map(tasks.map((x) => [x.id, x])), [tasks]);
  const stored = useMemo(() => layoutOf(tasks), [tasks]);
  const layout = dragLayout ?? stored;
  const active = activeId ? byId.get(activeId) : undefined;
  const targetStatus = activeId ? columnOf(layout, activeId) : undefined;

  const stop = () => {
    setActiveId(null);
    setDragLayout(null);
  };

  const onDragOver = ({ active: a, over }: DragOverEvent) => {
    if (!over) return;
    const moved = a.rect.current.translated;
    const below = !!moved && moved.top > over.rect.top + over.rect.height / 2;
    setDragLayout((current) => current && hoverLayout(current, String(a.id), String(over.id), below));
  };

  const onDragEnd = ({ active: a, over }: DragEndEvent) => {
    const id = String(a.id);
    // The slot on screen is where the card lands, also when it is released outside a column.
    const final = dropLayout(dragLayout ?? stored, id, over ? String(over.id) : null);
    stop();
    const all = useStore.getState().tasks;
    const task = all.find((x) => x.id === id);
    const target = dropTarget(final, id, all);
    if (!task || !target || isSamePlace(final, id, tasks)) return;
    notifyCompletion(task, target.status, moveTask(id, target.status, target.index));
  };

  /** Keyboard and menu fallback: the card goes to the end of the other column. */
  const moveTo = (task: Task, status: TaskStatus) => {
    if (task.status === status) return;
    const end = useStore.getState().tasks.filter((x) => x.status === status).length;
    notifyCompletion(task, status, moveTask(task.id, status, end));
    setAnnouncement(t("tasks.board.moved", { title: task.title, column: t(`status.${status}`) }));
    // The card is rendered again in its new column; give it the focus back once the menu has let go of it.
    window.setTimeout(() => focusCard(task.id), 60);
  };

  const title = (id: string | number) => byId.get(String(id))?.title ?? "";
  const columnName = (status: unknown) => (STATUSES.some((s) => s === status) ? t(`status.${status as TaskStatus}`) : "");
  const announcements: Announcements = {
    onDragStart: ({ active: a }) => t("tasks.board.picked", { title: title(a.id) }),
    onDragOver: ({ active: a, over }) => (over ? t("tasks.board.over", { title: title(a.id), column: columnName(over.data.current?.status) }) : undefined),
    onDragEnd: ({ active: a, over }) => t("tasks.board.dropped", { title: title(a.id), column: columnName(over?.data.current?.status ?? a.data.current?.status) }),
    onDragCancel: ({ active: a }) => t("tasks.board.cancelled", { title: title(a.id) }),
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={boardCollision}
      // Cards change column while one is in the air, so their positions are measured again on every move.
      measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
      accessibility={{ announcements, screenReaderInstructions: { draggable: t("tasks.board.instructions") } }}
      onDragStart={({ active: a }: DragStartEvent) => {
        setActiveId(String(a.id));
        setDragLayout(stored);
      }}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={stop}
    >
      <div
        className={cn(
          "scrollbar-none -mx-4 flex snap-x snap-mandatory items-start gap-3 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6 md:mx-0 md:grid md:grid-cols-3 md:items-stretch md:overflow-visible md:px-0",
          // Scroll snapping would fight the automatic scroll that follows a dragged card.
          activeId && "snap-none",
        )}
      >
        {STATUSES.map((s) => (
          <BoardColumn
            key={s}
            status={s}
            tasks={layout[s].flatMap((id) => byId.get(id) ?? [])}
            today={today}
            dragging={activeId !== null}
            target={targetStatus === s}
            onAdd={(text) => onAdd(text, s)}
            onMove={moveTo}
          />
        ))}
      </div>
      <p className="mt-3 hidden flex-wrap items-center gap-1.5 px-1.5 text-xs text-fg-subtle md:flex">
        {t("tasks.board.hint")}
        <Kbd>Shift</Kbd>
        <Kbd>←</Kbd>
        <Kbd>→</Kbd>
      </p>
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <DragOverlay dropAnimation={{ duration: 220, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" }}>
        {active && (
          // The tilt sits on an inner element: the overlay is measured by its first child, which has to keep the card's own box.
          <div>
            <div className={cn(cardCls, "scale-[1.03] rotate-[1.5deg] cursor-grabbing !shadow-(--shadow-float)")}>
              <CardFace task={active} today={today} />
            </div>
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}
