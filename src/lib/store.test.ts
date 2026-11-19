import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { set } from "idb-keyval";
import { emptyData } from "./seed";
import { DB_KEY, startPersistence, useStore } from "./store";

vi.mock("idb-keyval", () => ({ get: vi.fn(), set: vi.fn().mockResolvedValue(undefined), del: vi.fn() }));

beforeEach(() => {
  useStore.setState({ ...emptyData(), hydrated: false });
  vi.clearAllMocks();
});

afterEach(() => vi.unstubAllGlobals());

describe("task recovery", () => {
  it("restores to Inbox when the original project was deleted", () => {
    const store = useStore.getState();
    const project = store.addProject("Work", "blue");
    const task = store.addTask({ title: "Recover me", projectId: project.id });
    store.deleteTask(task.id);
    store.deleteProject(project.id);
    store.restoreTask(task);
    expect(useStore.getState().tasks[0]).toEqual({ ...task, projectId: undefined });
  });

  it("preserves an existing project and does not duplicate restored tasks", () => {
    const store = useStore.getState();
    const project = store.addProject("Work", "blue");
    const task = store.addTask({ title: "Recover me", projectId: project.id });
    store.deleteTask(task.id);
    store.restoreTask(task);
    store.restoreTask(task);
    expect(useStore.getState().tasks).toEqual([task]);
  });

  it("restores a task without a project into an empty workspace", () => {
    const store = useStore.getState();
    const task = store.addTask({ title: "Inbox" });
    store.deleteTask(task.id);
    store.restoreTask(task);
    expect(useStore.getState().tasks).toEqual([task]);
  });

  it("rejects blank title updates while accepting other edits", () => {
    const store = useStore.getState();
    const task = store.addTask({ title: "Keep me" });
    store.updateTask(task.id, { title: " \n ", priority: 2 });
    expect(useStore.getState().tasks[0]).toMatchObject({ title: "Keep me", priority: 2 });
    store.updateTask(task.id, { title: "" });
    expect(useStore.getState().tasks[0].title).toBe("Keep me");
    store.updateTask(task.id, { title: "New title" });
    expect(useStore.getState().tasks[0].title).toBe("New title");
    store.updateTask("missing", { title: "Ignored" });
    expect(useStore.getState().tasks).toHaveLength(1);
  });
});

describe("persistence lifecycle", () => {
  function browser() {
    const window = Object.assign(new EventTarget(), { matchMedia: () => new EventTarget() });
    const document = Object.assign(new EventTarget(), { visibilityState: "visible" });
    vi.stubGlobal("window", window);
    vi.stubGlobal("document", document);
    useStore.setState({ hydrated: true });
    return { window, document };
  }

  it("writes immediately and flushes on pagehide and hidden, removing listeners on cleanup", () => {
    const { window, document } = browser();
    const stop = startPersistence();
    const task = useStore.getState().addTask({ title: "Save now" });
    expect(set).toHaveBeenLastCalledWith(DB_KEY, expect.objectContaining({ tasks: [task] }));
    expect(set).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(set).toHaveBeenCalledTimes(1);
    document.visibilityState = "hidden";
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("pagehide"));
    expect(set).toHaveBeenCalledTimes(3);
    stop();
    vi.mocked(set).mockClear();
    window.dispatchEvent(new Event("pagehide"));
    document.dispatchEvent(new Event("visibilitychange"));
    useStore.getState().addTask({ title: "Stopped" });
    expect(set).not.toHaveBeenCalled();
  });

  it("does not write unhydrated data", () => {
    const { window } = browser();
    useStore.setState({ hydrated: false });
    const stop = startPersistence();
    useStore.getState().addTask({ title: "Not hydrated" });
    window.dispatchEvent(new Event("pagehide"));
    stop();
    expect(set).not.toHaveBeenCalled();
  });

  it("tolerates storage rejection when flushing an empty workspace", async () => {
    const { window } = browser();
    vi.mocked(set).mockRejectedValueOnce(new Error("Storage blocked"));
    const stop = startPersistence();
    window.dispatchEvent(new Event("pagehide"));
    await Promise.resolve();
    expect(set).toHaveBeenCalledWith(DB_KEY, expect.objectContaining({ tasks: [] }));
    stop();
  });
});
