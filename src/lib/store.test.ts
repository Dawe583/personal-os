import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { get, set } from "idb-keyval";
import { emptyData } from "./seed";
import { DB_KEY, JOURNAL_KEY, startPersistence, useStore } from "./store";

vi.mock("idb-keyval", () => ({ get: vi.fn(), set: vi.fn().mockResolvedValue(undefined), del: vi.fn() }));

beforeEach(() => {
  useStore.setState({ ...emptyData(), hydrated: false });
  vi.clearAllMocks();
});

afterEach(() => vi.unstubAllGlobals());

describe("project recovery", () => {
  it("brings a deleted project back in place with the tasks it held", () => {
    const store = useStore.getState();
    const work = store.addProject("Work", "blue");
    const home = store.addProject("Home", "green");
    const kept = store.addTask({ title: "Stays in Work", projectId: work.id });
    const moved = store.addTask({ title: "Re-filed after delete", projectId: work.id });
    const inbox = store.addTask({ title: "Always in Inbox" });

    store.deleteProject(work.id);
    store.updateTask(moved.id, { projectId: home.id });
    store.restoreProject(work, [kept.id, moved.id], 0);
    store.restoreProject(work, [kept.id, moved.id], 0);

    const state = useStore.getState();
    expect(state.projects.map((p) => p.id)).toEqual([work.id, home.id]);
    expect(state.tasks.find((t) => t.id === kept.id)?.projectId).toBe(work.id);
    expect(state.tasks.find((t) => t.id === moved.id)?.projectId).toBe(home.id);
    expect(state.tasks.find((t) => t.id === inbox.id)?.projectId).toBeUndefined();
  });
});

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
    const document = Object.assign(new EventTarget(), {
      visibilityState: "visible",
      documentElement: { dataset: {}, style: { setProperty: vi.fn() } },
      querySelector: () => null,
    });
    vi.stubGlobal("window", window);
    vi.stubGlobal("document", document);
    vi.stubGlobal("BroadcastChannel", undefined);
    const storage = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    });
    useStore.setState({ hydrated: true });
    return { window, document };
  }

  it("flushes on pagehide and hidden, journaling pending changes and removing listeners on cleanup", () => {
    const { window, document } = browser();
    const stop = startPersistence();
    const task = useStore.getState().addTask({ title: "Save now" });
    expect(set).not.toHaveBeenCalled();
    document.visibilityState = "hidden";
    document.dispatchEvent(new Event("visibilitychange"));
    expect(set).toHaveBeenLastCalledWith(DB_KEY, expect.objectContaining({ tasks: [task] }));
    const second = useStore.getState().addTask({ title: "Reload now" });
    window.dispatchEvent(new Event("pagehide"));
    expect(set).toHaveBeenCalledTimes(2);
    expect(JSON.parse(localStorage.getItem(JOURNAL_KEY)!).data.tasks).toEqual([task, second]);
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
    useStore.getState().clearAll();
    window.dispatchEvent(new Event("pagehide"));
    await Promise.resolve();
    expect(set).toHaveBeenCalledWith(DB_KEY, expect.objectContaining({ tasks: [] }));
    stop();
  });

  it("recovers a journal after reload but does not overwrite a newer saved workspace", async () => {
    const { window } = browser();
    const stop = startPersistence();
    const task = useStore.getState().addTask({ title: "Recover after reload" });
    window.dispatchEvent(new Event("pagehide"));
    const journal = localStorage.getItem(JOURNAL_KEY)!;
    const base = JSON.parse(journal).base;
    stop();
    await Promise.resolve();
    localStorage.setItem(JOURNAL_KEY, journal);
    useStore.setState({ ...emptyData(), hydrated: false });
    vi.mocked(get).mockResolvedValueOnce({ ...emptyData(), stamp: base });
    await useStore.getState().hydrate();
    expect(useStore.getState().tasks).toEqual([task]);
    localStorage.setItem(JOURNAL_KEY, journal);
    useStore.setState({ ...emptyData(), hydrated: false });
    vi.mocked(get).mockResolvedValueOnce({ ...emptyData(), stamp: "newer-tab-save" });
    await useStore.getState().hydrate();
    expect(useStore.getState().tasks).toEqual([]);
  });

  it("migrates the old Calendar flag once and does not override later restored layouts", async () => {
    const { window } = browser();
    const data = emptyData();
    const legacyKey = "personal-os:tasks:view:v1";
    const stop = startPersistence();
    localStorage.setItem(legacyKey, JSON.stringify({ state: { calendar: true }, version: 0 }));
    useStore.setState({ hydrated: false });
    vi.mocked(get).mockResolvedValueOnce(data);
    await useStore.getState().hydrate();
    expect(useStore.getState().settings.tasksView).toBe("calendar");
    window.dispatchEvent(new Event("pagehide"));
    expect(set).toHaveBeenCalledWith(DB_KEY, expect.objectContaining({ settings: { ...data.settings, tasksView: "calendar" } }));
    await Promise.resolve();
    expect(localStorage.getItem(legacyKey)).toBeNull();
    useStore.getState().replaceData(data);
    window.dispatchEvent(new Event("pagehide"));
    await Promise.resolve();
    stop();
    useStore.setState({ hydrated: false });
    vi.mocked(get).mockResolvedValueOnce(data);
    await useStore.getState().hydrate();
    expect(useStore.getState().settings.tasksView).toBe(data.settings.tasksView);
  });
});

describe("repeating tasks and subtasks", () => {
  it("files the next occurrence from every way of completing a task, and undo removes it", () => {
    const store = useStore.getState();
    const ids = ["toggle", "status", "move"].map((title) => store.addTask({ title, due: "2026-11-19", recurrence: "daily" }).id);
    const next = [store.toggleTask(ids[0]), store.setStatus(ids[1], "done"), store.moveTask(ids[2], "done", 0)];
    expect(next.map((t) => t?.title)).toEqual(["toggle", "status", "move"]);
    expect(next.every((t) => t?.status === "todo" && t.recurrence === "daily" && t.due! > "2026-11-19")).toBe(true);
    expect(useStore.getState().tasks).toHaveLength(6);
    expect(store.toggleTask(ids[0])).toBeUndefined();
    expect(store.toggleTask(ids[0])).toBeUndefined();
    expect(useStore.getState().tasks).toHaveLength(6);

    const original = { ...useStore.getState().tasks.find((t) => t.id === ids[1])!, status: "todo" as const, completedAt: undefined, recurrence: "daily" as const };
    store.undoCompletion(original, next[1]!.id);
    const state = useStore.getState();
    expect(state.tasks).toHaveLength(5);
    expect(state.tasks.find((t) => t.id === ids[1])).toMatchObject({ status: "todo", recurrence: "daily" });
  });

  it("edits a task's checklist", () => {
    const store = useStore.getState();
    const task = store.addTask({ title: "Pack" });
    store.addSubtask(task.id, "Passport");
    store.addSubtask(task.id, "Charger");
    const [passport, charger] = useStore.getState().tasks[0].subtasks!;
    store.updateSubtask(task.id, passport.id, { done: true });
    store.deleteSubtask(task.id, charger.id);
    expect(useStore.getState().tasks[0].subtasks).toEqual([{ id: passport.id, title: "Passport", done: true }]);
  });
});
