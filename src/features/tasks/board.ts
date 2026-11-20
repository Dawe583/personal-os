import type { ID, Task, TaskStatus } from "@/lib/types";

export const STATUSES: TaskStatus[] = ["todo", "doing", "done"];

/** Card ids per column, top to bottom. While a card is dragged this is the layout on screen, not yet the stored one. */
export type BoardLayout = Record<TaskStatus, ID[]>;

export const COLUMN_PREFIX = "col-";
export const columnId = (status: TaskStatus) => `${COLUMN_PREFIX}${status}`;

export function layoutOf(tasks: Task[]): BoardLayout {
  const column = (status: TaskStatus) => tasks.filter((t) => t.status === status).sort((a, b) => a.order - b.order).map((t) => t.id);
  return { todo: column("todo"), doing: column("doing"), done: column("done") };
}

/** The column a card or a column drop zone belongs to. */
export function columnOf(layout: BoardLayout, id: string): TaskStatus | undefined {
  if (id.startsWith(COLUMN_PREFIX)) return STATUSES.find((s) => columnId(s) === id);
  return STATUSES.find((s) => layout[s].includes(id));
}

/**
 * Layout while card `id` hovers over `overId` (a card or a column) in another column: the card leaves its column and
 * takes the hovered card's place, or the next one when `below` is set. Hovering inside its own column changes
 * nothing; the sortable list shifts the cards there and the drop settles the order.
 */
export function hoverLayout(layout: BoardLayout, id: ID, overId: string, below = false): BoardLayout {
  const from = columnOf(layout, id);
  const to = columnOf(layout, overId);
  if (!from || !to || from === to) return layout;
  const target = layout[to];
  const at = overId.startsWith(COLUMN_PREFIX) ? target.length : target.indexOf(overId) + (below ? 1 : 0);
  return { ...layout, [from]: layout[from].filter((x) => x !== id), [to]: [...target.slice(0, at), id, ...target.slice(at)] };
}

/** Layout after the card is dropped on `overId`: a card of its own column moves it to that card's position. */
export function dropLayout(layout: BoardLayout, id: ID, overId: string | null): BoardLayout {
  const status = columnOf(layout, id);
  if (!status || !overId || overId === id || overId.startsWith(COLUMN_PREFIX) || columnOf(layout, overId) !== status) return layout;
  const ids = layout[status].filter((x) => x !== id);
  ids.splice(layout[status].indexOf(overId), 0, id);
  return { ...layout, [status]: ids };
}

/**
 * Where card `id` of `layout` lands in the stored column. The board may show only some tasks (a project or a filter),
 * so the card is placed right after the visible card above it, or before the one below it, among all tasks of that status.
 */
export function dropTarget(layout: BoardLayout, id: ID, tasks: Task[]): { status: TaskStatus; index: number } | null {
  const status = columnOf(layout, id);
  if (!status) return null;
  const visible = layout[status];
  const at = visible.indexOf(id);
  const column = tasks.filter((t) => t.status === status && t.id !== id).sort((a, b) => a.order - b.order).map((t) => t.id);
  const above = column.indexOf(visible[at - 1]);
  const below = column.indexOf(visible[at + 1]);
  return { status, index: above !== -1 ? above + 1 : below !== -1 ? below : column.length };
}

/** True when dropping `layout` would leave card `id` exactly where the stored tasks already have it. */
export function isSamePlace(layout: BoardLayout, id: ID, tasks: Task[]): boolean {
  const status = columnOf(layout, id);
  const task = tasks.find((t) => t.id === id);
  if (!status || !task || task.status !== status) return false;
  const before = layoutOf(tasks)[status].filter((x) => layout[status].includes(x));
  return before.join("\n") === layout[status].join("\n");
}

/** The status one column to the left (`-1`) or right (`1`), or `undefined` at the edge of the board. */
export function neighbourStatus(status: TaskStatus, step: -1 | 1): TaskStatus | undefined {
  return STATUSES[STATUSES.indexOf(status) + step];
}
