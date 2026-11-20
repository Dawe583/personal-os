import { closestCorners, getFirstCollision, KeyboardCode, type DroppableContainer, type KeyboardCoordinateGetter } from "@dnd-kit/core";

const ARROWS: string[] = [KeyboardCode.Down, KeyboardCode.Right, KeyboardCode.Up, KeyboardCode.Left];

/**
 * Arrow keys for a card picked up with the keyboard. Up and down step through the cards of the column, left and right jump
 * to the nearest card of the column on that side. A column is a target of its own only while it is empty; otherwise its
 * cards are, so the card always lands next to one of them.
 */
export const boardKeyboardCoordinates: KeyboardCoordinateGetter = (event, { context: { active, droppableRects, droppableContainers, collisionRect } }) => {
  if (!ARROWS.includes(event.code)) return undefined;
  event.preventDefault();
  if (!active || !collisionRect) return undefined;

  const candidates: DroppableContainer[] = [];
  for (const entry of droppableContainers.getEnabled()) {
    const rect = droppableRects.get(entry.id);
    if (!rect) continue;
    if (entry.data.current?.type === "column" && !entry.data.current.empty) continue;
    const sameColumn = rect.left < collisionRect.left + collisionRect.width && rect.left + rect.width > collisionRect.left;
    const beside =
      event.code === KeyboardCode.Down
        ? sameColumn && collisionRect.top < rect.top
        : event.code === KeyboardCode.Up
          ? sameColumn && collisionRect.top > rect.top
          : event.code === KeyboardCode.Left
            ? collisionRect.left >= rect.left + rect.width
            : collisionRect.left + collisionRect.width <= rect.left;
    if (beside) candidates.push(entry);
  }

  const closest = getFirstCollision(closestCorners({ active, collisionRect, droppableRects, droppableContainers: candidates, pointerCoordinates: null }), "id");
  const rect = closest == null ? undefined : droppableContainers.get(closest)?.rect.current;
  return rect ? { x: rect.left, y: rect.top } : undefined;
};
