import type { CollisionDetection } from "@dnd-kit/core";
import { describe, expect, it } from "vitest";
import { boardCollision } from "./collision";

type Args = Parameters<CollisionDetection>[0];
const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height });

function args(pointerCoordinates: Args["pointerCoordinates"], left = 10, top = 10): Args {
  const droppableRects: Args["droppableRects"] = new Map([
    ["col-todo", rect(0, 0, 100, 300)],
    ["first", rect(0, 0, 100, 50)],
    ["second", rect(0, 60, 100, 50)],
    ["col-done", rect(120, 0, 100, 300)],
  ]);
  return {
    active: { id: "moving", data: { current: {} }, rect: { current: { initial: null, translated: null } } },
    collisionRect: rect(left, top, 80, 40),
    droppableRects,
    droppableContainers: [...droppableRects].map(([id, value]) => ({ id, key: id, disabled: false, data: { current: {} }, node: { current: null }, rect: { current: value } })),
    pointerCoordinates,
  };
}

describe("board collision", () => {
  it("ignores blank space below the board even if the dragged rectangle overlaps Done", () => {
    expect(boardCollision(args({ x: 160, y: 320 }, 130, 280))).toEqual([]);
  });

  it("ignores gaps between columns", () => {
    expect(boardCollision(args({ x: 110, y: 100 }))).toEqual([]);
  });

  it("targets cards for within-column reordering", () => {
    expect(boardCollision(args({ x: 40, y: 80 }, 10, 65))[0].id).toBe("second");
  });

  it("targets empty column space for cross-column moves", () => {
    expect(boardCollision(args({ x: 160, y: 180 }, 130, 160))[0].id).toBe("col-done");
  });

  it("keeps keyboard collision detection available without a pointer", () => {
    expect(boardCollision(args(null, 10, 65))[0].id).toBe("second");
    expect(boardCollision(args(null, 130, 160))[0].id).toBe("col-done");
  });

  it("handles no droppable targets", () => {
    expect(boardCollision({ ...args({ x: 10, y: 10 }), droppableContainers: [] })).toEqual([]);
  });
});
