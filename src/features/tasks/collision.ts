import { closestCorners, pointerWithin, type CollisionDetection } from "@dnd-kit/core";

export const boardCollision: CollisionDetection = (args) => {
  if (!args.pointerCoordinates) return closestCorners(args);
  const hits = pointerWithin(args);
  return closestCorners({ ...args, droppableContainers: args.droppableContainers.filter((container) => hits.some((hit) => hit.id === container.id)) });
};
