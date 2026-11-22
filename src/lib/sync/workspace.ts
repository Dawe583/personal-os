import { DB_KEY, useStore } from "../store";

export const syncLockSupported = () => typeof navigator !== "undefined" && !!navigator.locks;

export function canTouchWorkspace() {
  const { hydrated, saveStatus, needsWorkspaceChoice } = useStore.getState();
  return hydrated && !needsWorkspaceChoice && saveStatus !== "conflict" && saveStatus !== "readError";
}

export function exclusiveSync<T>(task: () => Promise<T>): Promise<T> {
  return syncLockSupported() ? navigator.locks.request(`${DB_KEY}:sync-lock`, task) as Promise<T> : task();
}
