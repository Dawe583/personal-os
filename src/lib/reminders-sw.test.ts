import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

function worker(clients: { url: string; focus: () => Promise<void> }[] = []) {
  const handlers: Record<string, (event: unknown) => void> = {};
  const openWindow = vi.fn().mockResolvedValue(undefined);
  runInNewContext(readFileSync("public/sw.js", "utf8"), {
    URL,
    self: {
      location: new URL("https://personal.example/sw.js"),
      addEventListener: (type: string, handler: (event: unknown) => void) => { handlers[type] = handler; },
      clients: { matchAll: vi.fn().mockResolvedValue(clients), openWindow },
    },
  });
  const click = async (data?: { url: string }) => {
    const close = vi.fn();
    let pending;
    handlers.notificationclick({ notification: { data, close }, waitUntil: (promise: Promise<void>) => { pending = promise; } });
    await pending;
    expect(close).toHaveBeenCalledOnce();
  };
  return { click, openWindow };
}

describe("reminder notification clicks", () => {
  it("focuses an existing app client", async () => {
    const focus = vi.fn().mockResolvedValue(undefined);
    const { click, openWindow } = worker([{ url: "https://personal.example/tasks", focus }]);
    await click();
    expect(focus).toHaveBeenCalledOnce();
    expect(openWindow).not.toHaveBeenCalled();
  });

  it("opens the app or a same-origin notification target when no window exists", async () => {
    const { click, openWindow } = worker();
    await click();
    expect(openWindow).toHaveBeenLastCalledWith("https://personal.example/");
    await click({ url: "/tasks" });
    expect(openWindow).toHaveBeenLastCalledWith("https://personal.example/tasks");
    await click({ url: "https://other.example/" });
    expect(openWindow).toHaveBeenLastCalledWith("https://personal.example/");
  });
});
