import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { get, getMany } from "idb-keyval";
import { createBackup, parseBackup } from "./backup";
import { canSendOffer, offerClientText, offerJobScope, offerStage, offerToJob, offerTotals, validOffer } from "./offers";
import { emptyData } from "./seed";
import { isAppData } from "./domain";
import { newCashflowPlan } from "./cashflow";
import { newProfile } from "./paperwork";
import { defaultVoiceProfile } from "./voice";
import { SITES_KEY, DB_KEY, JOURNAL_KEY, JOBS_KEY, domainKey, replaceSavedWorkspace, saveWorkspace, snapshot, startPersistence, useStore } from "./store";

const db = vi.hoisted(() => {
  const data = new Map<string, unknown>();
  const record = (key: string) => ({ get: () => data.get(key), set: (value: unknown) => { data.set(key, value); } });
  const put = vi.fn<(key: string, value: unknown) => Promise<undefined>>(async () => undefined);
  return Object.defineProperties({ data, put }, {
    value: record("personal-os:v1"), jobs: record("personal-os:jobs:v1"), offers: record("personal-os:offers:v1"),
    cashflow: record("personal-os:cashflow:v1"), launches: record("personal-os:launches:v1"), taxes: record("personal-os:taxYears:v1"),
    paperwork: record("personal-os:paperwork:v1"), voice: record("personal-os:voice:v1"),
  }) as { data: Map<string, unknown>; put: typeof put; value: unknown; jobs: unknown; offers: unknown; cashflow: unknown; launches: unknown; taxes: unknown; paperwork: unknown; voice: unknown };
});
const { put } = db;
const saved = (field: string) => db.data.get(domainKey(field));
vi.mock("idb-keyval", () => ({
  get: vi.fn(async (key: string) => db.data.get(key)),
  getMany: vi.fn(async (keys: string[]) => Promise.all(keys.map((key) => get(key)))),
  promisifyRequest: async () => undefined,
  // One transaction: reads see committed data, and any failed put commits none of its writes.
  createStore: () => async (_mode: IDBTransactionMode, callback: (store: unknown) => unknown) => {
    const writes: [string, unknown][] = [];
    const result = await callback({
      get: (key: string) => {
        const request: { result: unknown; onsuccess?: () => void } = { result: db.data.get(key) };
        queueMicrotask(() => request.onsuccess?.());
        return request;
      },
      put: (value: unknown, key: string) => { writes.push([key, value]); },
    });
    for (const [key, value] of writes) await db.put(key, value);
    for (const [key, value] of writes) db.data.set(key, value);
    return result;
  },
}));

beforeEach(() => {
  useStore.setState({ ...emptyData(), hydrated: false, needsWorkspaceChoice: false, recovery: undefined, saveStatus: "loading" });
  db.data.clear();
  db.value = emptyData();
  vi.clearAllMocks();
});

afterEach(() => vi.unstubAllGlobals());

describe("jobs", () => {
  it("preserves baselines, stored rates, one-way decisions and undo", () => {
    const s = useStore.getState();
    const job = s.addJob({ title: " Web ", client: "Studio", currency: "CZK", baselinePriceMinor: 6000000, baselineMinutes: 3000, baselineScope: "Five pages", costRateMinor: 65000 })!;
    s.addJobWork(job.id, [{ date: "2026-11-01", minutes: 60, note: "Build" }]);
    s.updateJob(job.id, { costRateMinor: 90000, remainingMinutes: 1200 });
    s.updateJob(job.id, { baselinePriceMinor: 1, baselineCostRateMinor: 1, baselineMinutes: 1 } as never);
    s.addJobWork(job.id, [{ date: "2026-11-02", minutes: 120, note: "Test" }]);
    s.addJobChange(job.id, { title: "Language", priceMinor: 800000, minutes: 480, delayDays: 3 });
    const id = useStore.getState().jobs[0].changes[0].id;
    s.decideJobChange(job.id, id, "approved", "Client email 2 November");
    s.decideJobChange(job.id, id, "rejected", "Should not overwrite");
    s.deleteJobChange(job.id, id);
    const saved = useStore.getState().jobs[0];
    expect(saved.baselinePriceMinor).toBe(6000000);
    expect(saved.baselineCostRateMinor).toBe(65000);
    expect(saved.baselineMinutes).toBe(3000);
    expect(saved.work.map((w) => w.costRateMinor)).toEqual([65000, 90000]);
    expect(saved.changes[0]).toMatchObject({ status: "approved", decisionNote: "Client email 2 November" });
    expect(saved.estimateUpdatedAt).toBeTruthy();
    expect(parseBackup(JSON.stringify(createBackup(useStore.getState()))).data.jobs).toEqual([saved]);
    s.deleteJob(job.id);
    expect(useStore.getState().jobs).toEqual([]);
    s.restoreJob(saved);
    expect(useStore.getState().jobs).toEqual([saved]);
    s.updateJob(job.id, { status: "completed" });
    s.restoreJob(saved);
    expect(useStore.getState().jobs[0].status).toBe("completed");
  });
  it("rejects invalid entries and missing decision evidence without partial writes", () => {
    const s = useStore.getState();
    const job = s.addJob({ title: "Web", client: "Studio", currency: "CZK", baselinePriceMinor: 100, baselineMinutes: 60, baselineScope: "" })!;
    s.addJobWork(job.id, [{ date: "2026-02-30", minutes: 60, note: "Bad" }]);
    s.updateJob(job.id, { directCostMinor: -10 });
    s.addJobChange(job.id, { title: "Extra", priceMinor: 50, minutes: 60, delayDays: 0 });
    s.decideJobChange(job.id, useStore.getState().jobs[0].changes[0].id, "approved", " ");
    expect(useStore.getState().jobs[0]).toMatchObject({ work: [], directCostMinor: 0, changes: [{ status: "proposed" }] });
  });
});

describe("launch handover", () => {
  it("creates one task per exception and cannot hand over before every check is resolved", () => {
    const s = useStore.getState();
    const run = s.addLaunch({ title: "PRIVATE Web", client: "PRIVATE Client" })!;
    s.handOverLaunch(run.id);
    expect(useStore.getState().launches[0].handedOverAt).toBeUndefined();
    s.assessLaunch(run.id, "form", { result: "waived", note: "PRIVATE Missing email", evidenceUrl: "https://internal.example/proof?token=secret", exceptionReason: "PRIVATE agreement" });
    const task = s.launchExceptionTask(run.id, "form")!;
    expect(s.launchExceptionTask(run.id, "form")?.id).toBe(task.id);
    expect(useStore.getState().tasks).toHaveLength(1);
    expect(task.note).toContain(`/launches?run=${run.id}`);
    expect(JSON.stringify(task)).not.toMatch(/PRIVATE|internal\.example|secret/);
    run.checks.forEach((c) => s.assessLaunch(run.id, c.id, { result: "passed", note: "Verified", evidenceUrl: "", exceptionReason: "" }));
    s.handOverLaunch(run.id);
    const done = useStore.getState().launches[0];
    expect(done.handedOverAt).toBeTruthy();
    s.assessLaunch(run.id, "form", { result: "failed", note: "Changed", evidenceUrl: "", exceptionReason: "" });
    s.handOverLaunch(run.id);
    expect(useStore.getState().launches[0]).toEqual(done);
    s.deleteLaunch(run.id);
    s.restoreLaunch(done);
    s.restoreLaunch(run);
    expect(useStore.getState().launches).toEqual([done]);
    expect(useStore.getState().tasks).toHaveLength(1);
  });
});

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

  it("drops the time when the due date is cleared", () => {
    const store = useStore.getState();
    const task = store.addTask({ title: "Dentist", due: "2026-11-20", time: "10:00" });
    store.updateTask(task.id, { due: undefined });
    expect(useStore.getState().tasks[0].time).toBeUndefined();
  });

  it("updates an anchored monthly series when its due date is explicitly changed", () => {
    const store = useStore.getState();
    const task = store.addTask({ title: "Month end", due: "2027-01-31", recurrence: "monthly" });
    expect(task.recurrenceDay).toBe(31);

    store.updateTask(task.id, { due: "2027-02-27" });
    const edited = useStore.getState().tasks[0];
    expect(edited).toMatchObject({ due: "2027-02-27", recurrence: "monthly", recurrenceDay: 27 });

    store.deleteTask(task.id);
    store.restoreTask(edited);
    expect(useStore.getState().tasks[0]).toMatchObject({ due: "2027-02-27", recurrence: "monthly", recurrenceDay: 27 });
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
  async function browser() {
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
    await useStore.getState().hydrate();
    return { window, document };
  }

  it("saves separately and recovers runs from an older-client workspace", async () => {
    await browser();
    const stop = startPersistence();
    try {
      const s = useStore.getState();
      const run = s.addLaunch({ title: "Web", client: "Client" })!;
      await saveWorkspace();
      expect(db.launches).toEqual([run]);
      const stored = { ...emptyData(), stamp: "older-client" } as Record<string, unknown>;
      delete stored.launches;
      db.value = stored;
      useStore.setState({ ...emptyData(), hydrated: false });
      await useStore.getState().hydrate();
      expect(useStore.getState().launches).toEqual([run]);
      s.clearAll();
      await saveWorkspace();
      expect(db.launches).toEqual([]);
    } finally { stop(); }
  });

  it("recovers jobs after an older tab omits the domain, without resurrecting intentional deletions", async () => {
    await browser();
    const stop = startPersistence();
    try {
      const job = useStore.getState().addJob({ title: "Saved job", client: "Studio", currency: "CZK", baselinePriceMinor: 100, baselineMinutes: 60, baselineScope: "Web" })!;
      await saveWorkspace();
      expect(db.jobs).toEqual([job]);
      const legacy: Record<string, unknown> = { ...snapshot(useStore.getState()), stamp: "old-tab-save" };
      delete legacy.jobs;
      db.value = legacy;
      useStore.setState({ hydrated: false, jobs: [] });
      await useStore.getState().hydrate();
      expect(useStore.getState().jobs[0].id).toBe(job.id);
      expect(get).toHaveBeenCalledWith(JOBS_KEY);
      expect(getMany).toHaveBeenCalledWith(expect.arrayContaining([DB_KEY, JOBS_KEY, SITES_KEY]));
      useStore.getState().deleteJob(job.id);
      await saveWorkspace();
      expect(db.jobs).toEqual([]);
    } finally { stop(); }
  });

  it("recovers cashflow after an older client write and respects an explicit empty restore", async () => {
    await browser();
    const stop = startPersistence();
    try {
      const plan = { ...newCashflowPlan("CZK", "2026-02-01"), balanceMinor: 500000 };
      useStore.getState().saveCashflowPlan(plan);
      expect(await saveWorkspace()).toBe(true);
      expect(db.cashflow).toEqual([plan]);
      const legacy = { ...snapshot(useStore.getState()), stamp: "legacy-cashflow" };
      delete (legacy as Record<string, unknown>).cashflow;
      db.value = legacy;
      useStore.setState({ hydrated: false, cashflow: [] });
      await useStore.getState().hydrate();
      expect(useStore.getState().cashflow).toEqual([plan]);
      expect(await replaceSavedWorkspace(emptyData())).toBe(true);
      expect(db.cashflow).toEqual([]);
      useStore.getState().saveCashflowPlan({ ...plan, reserveMinor: -1 });
      expect(useStore.getState().cashflow).toEqual([]);
    } finally { stop(); }
  });

  it("recovers the voice profile after an older client write and respects an explicit empty restore", async () => {
    await browser();
    const stop = startPersistence();
    try {
      const profile = defaultVoiceProfile("cs");
      useStore.getState().saveVoice(profile);
      expect(await saveWorkspace()).toBe(true);
      expect(db.voice).toEqual([profile]);
      const legacy = { ...snapshot(useStore.getState()), stamp: "legacy-voice" };
      delete (legacy as Record<string, unknown>).voice;
      db.value = legacy;
      useStore.setState({ hydrated: false, voice: [] });
      await useStore.getState().hydrate();
      expect(useStore.getState().voice[0]?.id).toBe(profile.id);
      expect(await replaceSavedWorkspace(emptyData())).toBe(true);
      expect(db.voice).toEqual([]);
    } finally { stop(); }
  });

  it("recovers paperwork after an older client write and respects an explicit empty restore", async () => {
    await browser();
    const stop = startPersistence();
    try {
      const profile = newProfile();
      useStore.getState().savePaperwork(profile);
      expect(await saveWorkspace()).toBe(true);
      expect(db.paperwork).toEqual([profile]);
      const legacy = { ...snapshot(useStore.getState()), stamp: "legacy-paperwork" };
      delete (legacy as Record<string, unknown>).paperwork;
      db.value = legacy;
      useStore.setState({ hydrated: false, paperwork: [] });
      await useStore.getState().hydrate();
      expect(useStore.getState().paperwork).toEqual([profile]);
      expect(await replaceSavedWorkspace(emptyData())).toBe(true);
      expect(db.paperwork).toEqual([]);
    } finally { stop(); }
  });

  it("persists jobs and restores them from storage after hydration", async () => {
    await browser();
    const stop = startPersistence();
    try {
      const job = useStore.getState().addJob({ title: "Durable", client: "Studio", currency: "CZK", baselinePriceMinor: 100, baselineMinutes: 60, baselineScope: "Agreed scope" })!;
      expect(await saveWorkspace()).toBe(true);
      expect(saved("jobs")).toEqual([job]);
      useStore.setState({ hydrated: false, jobs: [] });
      await useStore.getState().hydrate();
      expect(useStore.getState().jobs).toEqual([job]);
    } finally { stop(); }
  });

  it("clears both workspace and protected Jobs when current Settings replaces with empty data", async () => {
    await browser();
    const stop = startPersistence();
    try {
      useStore.getState().addJob({ title: "Private", client: "Studio", currency: "CZK", baselinePriceMinor: 100, baselineMinutes: 60, baselineScope: "Scope" });
      expect(await saveWorkspace()).toBe(true);
      expect(await replaceSavedWorkspace(emptyData())).toBe(true);
      expect(db.jobs).toEqual([]);
      const legacy: Record<string, unknown> = { ...snapshot(useStore.getState()), stamp: "legacy-after-clear" };
      delete legacy.jobs;
      db.value = legacy;
      useStore.setState({ hydrated: false });
      await useStore.getState().hydrate();
      expect(useStore.getState().jobs).toEqual([]);
    } finally { stop(); }
  });

  it.each([false, true])("does not initialize a new workspace until the user chooses sample=%s", async (sample) => {
    db.value = undefined;
    await browser();
    expect(useStore.getState()).toMatchObject({ hydrated: false, needsWorkspaceChoice: true });
    expect(put).not.toHaveBeenCalled();
    useStore.getState().startWorkspace(sample);
    expect(await saveWorkspace()).toBe(true);
    const { tasks, hydrated, needsWorkspaceChoice } = useStore.getState();
    expect(hydrated && !needsWorkspaceChoice).toBe(true);
    expect(tasks.length > 0).toBe(sample);
    useStore.setState({ hydrated: false });
    await useStore.getState().hydrate();
    expect(useStore.getState()).toMatchObject({ hydrated: true, needsWorkspaceChoice: false, tasks });
  });

  it("flushes on pagehide and hidden, journaling pending changes and removing listeners on cleanup", async () => {
    const { window, document } = await browser();
    const stop = startPersistence();
    const task = useStore.getState().addTask({ title: "Save now" });
    expect(put).not.toHaveBeenCalled();
    document.visibilityState = "hidden";
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.waitFor(() => expect(put).toHaveBeenCalledWith(domainKey("tasks"), [task]));
    await saveWorkspace();
    put.mockClear();
    const second = useStore.getState().addTask({ title: "Reload now" });
    window.dispatchEvent(new Event("pagehide"));
    expect(JSON.parse(localStorage.getItem(JOURNAL_KEY)!).data.tasks).toEqual([task, second]);
    await vi.waitFor(() => expect(put.mock.calls.map(([key]) => key)).toEqual([domainKey("tasks"), DB_KEY]));
    await saveWorkspace();
    stop();
    put.mockClear();
    window.dispatchEvent(new Event("pagehide"));
    document.dispatchEvent(new Event("visibilitychange"));
    useStore.getState().addTask({ title: "Stopped" });
    expect(put).not.toHaveBeenCalled();
  });

  it("keeps an offer restored by Undo when the page reloads during the deletion save", async () => {
    const { window } = await browser();
    const stop = startPersistence();
    useStore.setState({ hydrated: true });
    const offer = useStore.getState().addOffer({ title: "Shop", client: "Bakery", currency: "CZK", inquiry: "Need a shop", receivedOn: "2026-11-01" })!;
    await saveWorkspace();
    useStore.getState().deleteOffer(offer.id);
    const deleting = saveWorkspace();
    useStore.getState().restoreOffer(offer);
    window.dispatchEvent(new Event("pagehide"));
    const journal = localStorage.getItem(JOURNAL_KEY)!;
    const { base, inFlight } = JSON.parse(journal);
    expect(inFlight).toBeDefined();
    await deleting;
    await saveWorkspace();
    stop();
    expect(saved("offers")).toEqual([offer]);
    for (const stamp of [base, inFlight]) {
      localStorage.setItem(JOURNAL_KEY, journal);
      useStore.setState({ ...emptyData(), hydrated: false });
      vi.mocked(get).mockResolvedValueOnce({ ...emptyData(), stamp });
      await useStore.getState().hydrate();
      expect(useStore.getState().offers).toEqual([offer]);
    }
  });

  it("does not write unhydrated data", async () => {
    const { window } = await browser();
    useStore.setState({ hydrated: false });
    const stop = startPersistence();
    useStore.getState().addTask({ title: "Not hydrated" });
    window.dispatchEvent(new Event("pagehide"));
    stop();
    expect(put).not.toHaveBeenCalled();
  });

  it("keeps edits pending after rejection and only marks them saved after retry", async () => {
    const { window } = await browser();
    put.mockRejectedValueOnce(new Error("Storage blocked"));
    const stop = startPersistence();
    const task = useStore.getState().addTask({ title: "Keep this edit" });
    expect(useStore.getState().saveStatus).toBe("saving");
    window.dispatchEvent(new Event("pagehide"));
    expect(await saveWorkspace()).toBe(false);
    expect(useStore.getState()).toMatchObject({ tasks: [task], saveStatus: "error" });
    expect(await saveWorkspace()).toBe(true);
    expect(useStore.getState().saveStatus).toBe("saved");
    expect(saved("tasks")).toEqual([task]);
    stop();
  });

  it("recovers a journal after reload but does not overwrite a newer saved workspace", async () => {
    const { window } = await browser();
    const stop = startPersistence();
    const task = useStore.getState().addTask({ title: "Recover after reload" });
    window.dispatchEvent(new Event("pagehide"));
    const journal = localStorage.getItem(JOURNAL_KEY)!;
    const { inFlight } = JSON.parse(journal);
    await saveWorkspace();
    stop();
    localStorage.setItem(JOURNAL_KEY, journal);
    useStore.setState({ ...emptyData(), hydrated: false });
    vi.mocked(get).mockResolvedValueOnce({ ...emptyData(), stamp: inFlight });
    await useStore.getState().hydrate();
    expect(useStore.getState().tasks).toEqual([task]);
    db.value = { ...emptyData(), stamp: inFlight };
    expect(await saveWorkspace()).toBe(true);
    localStorage.setItem(JOURNAL_KEY, journal);
    useStore.setState({ ...emptyData(), hydrated: false });
    vi.mocked(get).mockResolvedValueOnce({ ...emptyData(), stamp: "newer-tab-save" });
    await useStore.getState().hydrate();
    expect(useStore.getState().tasks).toEqual([]);
    expect(useStore.getState().recovery?.tasks).toEqual([task]);
  });

  it("migrates the old Calendar flag once and does not override later restored layouts", async () => {
    const { window } = await browser();
    const data = emptyData();
    const legacyKey = "personal-os:tasks:view:v1";
    const stop = startPersistence();
    localStorage.setItem(legacyKey, JSON.stringify({ state: { calendar: true }, version: 0 }));
    useStore.setState({ hydrated: false });
    vi.mocked(get).mockResolvedValueOnce(data);
    await useStore.getState().hydrate();
    expect(useStore.getState().settings.tasksView).toBe("calendar");
    window.dispatchEvent(new Event("pagehide"));
    await vi.waitFor(() => expect(put).toHaveBeenCalledWith(domainKey("settings"), { ...data.settings, tasksView: "calendar" }));
    await saveWorkspace();
    expect(localStorage.getItem(legacyKey)).toBeNull();
    useStore.getState().replaceData(data);
    window.dispatchEvent(new Event("pagehide"));
    await saveWorkspace();
    stop();
    useStore.setState({ hydrated: false });
    vi.mocked(get).mockResolvedValueOnce(data);
    await useStore.getState().hydrate();
    expect(useStore.getState().settings.tasksView).toBe(data.settings.tasksView);
  });

  it("does not overwrite another tab's saved state and keeps the conflicting local edits", async () => {
    await browser();
    const stop = startPersistence();
    const task = useStore.getState().addTask({ title: "Unsaved here" });
    db.value = { ...emptyData(), stamp: "other-tab" };
    expect(await saveWorkspace()).toBe(false);
    expect(put).not.toHaveBeenCalled();
    expect(useStore.getState()).toMatchObject({ tasks: [task], saveStatus: "conflict" });
    stop();
    // Reloading a tab starts a fresh state and uses the newer saved copy.
    useStore.setState({ hydrated: false });
    await useStore.getState().hydrate();
    expect(useStore.getState().recovery?.tasks).toEqual([task]);
  });

  it("rolls back staged device entries if the replacement cannot commit", async () => {
    await browser();
    const rollback = vi.fn();
    const stop = startPersistence();
    const task = useStore.getState().addTask({ title: "Current workspace" });
    await saveWorkspace();
    put.mockRejectedValueOnce(new Error("Storage blocked"));
    expect(await replaceSavedWorkspace(emptyData(), () => rollback)).toBe(false);
    expect(rollback).toHaveBeenCalledOnce();
    expect(useStore.getState().tasks).toEqual([task]);
    expect(saved("tasks")).toEqual([task]);
    stop();
  });

  it("migrates a whole-workspace record in one write, then saves only the changed domains", async () => {
    const legacy = { ...emptyData(), tasks: [{ id: "old", title: "From the old format", status: "todo", priority: 0, createdAt: "2026-01-01T00:00:00.000Z" }], stamp: "legacy" };
    db.value = legacy;
    await browser();
    const stop = startPersistence();
    try {
      expect(useStore.getState().tasks).toEqual(legacy.tasks);
      put.mockRejectedValueOnce(new Error("Storage blocked"));
      const note = useStore.getState().addNote({ title: "First after update" });
      expect(await saveWorkspace()).toBe(false);
      expect(db.value).toBe(legacy);
      expect(await saveWorkspace()).toBe(true);
      expect(db.value).toEqual({ format: 2, stamp: expect.any(String) });
      // Older clients reject anything that is not a whole workspace, so they cannot overwrite it.
      expect(isAppData(db.value)).toBe(false);
      expect(saved("tasks")).toEqual(legacy.tasks);
      expect(saved("notes")).toEqual([expect.objectContaining({ id: note.id })]);
      expect(saved("settings")).toMatchObject({ locale: legacy.settings.locale });
      put.mockClear();
      const task = useStore.getState().addTask({ title: "Second" });
      expect(await saveWorkspace()).toBe(true);
      expect(put.mock.calls.map(([key]) => key)).toEqual([domainKey("tasks"), DB_KEY]);
      const before = snapshot(useStore.getState());
      useStore.setState({ ...emptyData(), hydrated: false });
      await useStore.getState().hydrate();
      expect(snapshot(useStore.getState())).toEqual(before);
      expect(useStore.getState().tasks.map((t) => t.id)).toEqual(["old", task.id]);
    } finally { stop(); }
  });

  it("refuses to read or overwrite a workspace format it does not know", async () => {
    db.value = { format: 3, stamp: "newer-app" };
    await browser();
    expect(useStore.getState().saveStatus).toBe("readError");
    useStore.setState({ hydrated: true, saveStatus: "saved" });
    const stop = startPersistence();
    try {
      useStore.getState().addTask({ title: "Would overwrite" });
      expect(await saveWorkspace()).toBe(false);
      expect(useStore.getState().saveStatus).toBe("conflict");
      expect(put).not.toHaveBeenCalled();
    } finally { stop(); }
  });

  it("does not hydrate a per-domain workspace with an invalid side record", async () => {
    db.value = { format: 2, stamp: "s" };
    for (const [field, value] of Object.entries(emptyData())) db.data.set(domainKey(field), value);
    db.jobs = [{ id: "broken" }];
    await browser();
    expect(useStore.getState()).toMatchObject({ hydrated: false, saveStatus: "readError" });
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

describe("budget", () => {
  it("saves categories, files transactions and uncategorizes them when a category goes", () => {
    const { saveCategory, addTransactions, updateTransaction, deleteCategory, deleteTransaction, restoreTransaction } = useStore.getState();
    const food = saveCategory({ name: " Food ", color: "#000", limit: 0 });
    expect(food).toEqual({ id: food.id, name: "Food", color: "#000" });
    saveCategory({ ...food, limit: 500 });
    expect(useStore.getState().budget.categories).toEqual([{ ...food, limit: 500 }]);
    const [bread] = addTransactions([{ date: "2026-11-02", amount: -3, description: "Bread", createdAt: "2026-11-02T10:00:00.000Z" }]);
    updateTransaction(bread.id, { categoryId: food.id });
    deleteCategory(food.id);
    expect(useStore.getState().budget).toMatchObject({ categories: [], transactions: [{ id: bread.id, categoryId: undefined }] });
    deleteTransaction(bread.id);
    expect(useStore.getState().budget.transactions).toEqual([]);
    restoreTransaction(bread);
    expect(useStore.getState().budget.transactions).toEqual([bread]);
  });

  it("saves subscriptions in place and uncategorizes them when their category goes", () => {
    const { saveCategory, saveSubscription, deleteCategory, deleteSubscription, restoreSubscription } = useStore.getState();
    const fun = saveCategory({ name: "Fun", color: "#000" });
    const music = saveSubscription({ name: " Music ", amount: -10, currency: "EUR", cycle: "monthly", next: "2026-11-30", categoryId: fun.id });
    expect(music).toMatchObject({ name: "Music", amount: 10 });
    saveSubscription({ name: "Video", amount: 8, currency: "EUR", cycle: "monthly", next: "2026-11-15" });
    const edited = saveSubscription({ ...music, amount: 12 });
    expect(edited.createdAt).toBe(music.createdAt);
    expect(useStore.getState().budget.subscriptions.map((s) => [s.name, s.amount])).toEqual([["Music", 12], ["Video", 8]]);
    deleteCategory(fun.id);
    expect(useStore.getState().budget.subscriptions[0].categoryId).toBeUndefined();
    deleteSubscription(music.id);
    restoreSubscription(music);
    expect(useStore.getState().budget.subscriptions.map((s) => s.name)).toEqual(["Video", "Music"]);
  });
});

describe("journal", () => {
  it("keeps a page written after a delete when the old page's undo comes later", () => {
    const { saveDiaryEntry, deleteDiaryEntry, restoreDiaryEntry } = useStore.getState();
    const old = saveDiaryEntry({ date: "2026-11-20", mood: 2, text: "first" });
    deleteDiaryEntry(old.id);
    const fresh = saveDiaryEntry({ date: "2026-11-20", mood: 5, text: "rewritten" });
    restoreDiaryEntry(old);
    expect(useStore.getState().diary).toEqual([fresh]);
    deleteDiaryEntry(fresh.id);
    restoreDiaryEntry(fresh);
    expect(useStore.getState().diary).toEqual([fresh]);
  });
});

describe("health", () => {
  it("logs sleep, weight and workouts per day and drops a day once it is empty", () => {
    const { logHealth, addWorkout, removeWorkout, restoreWorkout, setHealthGoals } = useStore.getState();
    logHealth("2026-11-20", { sleep: 7.5 });
    logHealth("2026-11-20", { weight: 78.2 });
    const run = addWorkout("2026-11-20", { kind: "run", minutes: 29.6 })!;
    expect(useStore.getState().health.days).toMatchObject([{ date: "2026-11-20", sleep: 7.5, weight: 78.2, workouts: [{ kind: "run", minutes: 30 }] }]);
    removeWorkout("2026-11-20", run.id);
    restoreWorkout("2026-11-20", run);
    expect(useStore.getState().health.days[0].workouts).toEqual([run]);
    removeWorkout("2026-11-20", run.id);
    logHealth("2026-11-20", { sleep: null, weight: null });
    expect(useStore.getState().health.days).toEqual([]);
    setHealthGoals({ sleep: 7 });
    expect(useStore.getState().health.goals).toMatchObject({ sleep: 7, activeMinutes: 150 });
  });

  it("keeps health data within what a backup can restore", () => {
    const { addWorkout, removeWorkout, restoreWorkout, setHealthGoals } = useStore.getState();
    for (let i = 0; i < 50; i++) expect(addWorkout("2026-11-21", { kind: "walk", minutes: 10 })).toBeDefined();
    expect(addWorkout("2026-11-21", { kind: "walk", minutes: 10 })).toBeUndefined();
    const count = () => useStore.getState().health.days.find((d) => d.date === "2026-11-21")?.workouts.length;
    expect(count()).toBe(50);
    // Undoing a delete after the freed slot was refilled must not push the day past the limit.
    const removed = useStore.getState().health.days.find((d) => d.date === "2026-11-21")!.workouts[0];
    removeWorkout("2026-11-21", removed.id);
    addWorkout("2026-11-21", { kind: "run", minutes: 20 });
    restoreWorkout("2026-11-21", removed);
    expect(count()).toBe(50);
    setHealthGoals({ activeMinutes: 15_000 });
    expect(useStore.getState().health.goals.activeMinutes).toBe(10_080);
    const data = useStore.getState();
    expect(() => parseBackup(JSON.stringify(createBackup({ ...emptyData(), health: data.health })))).not.toThrow();
  });
});

describe("learning", () => {
  it("tracks books, articles and flashcard reviews", () => {
    const { addBook, updateBook, addArticle, toggleArticleRead, addCard, reviewCard, setYearlyBooks } = useStore.getState();
    const book = addBook({ title: "  Dune ", author: "Frank Herbert", pages: 600, status: "want" });
    updateBook(book.id, { page: 600 });
    expect(useStore.getState().learning.books[0]).toMatchObject({ title: "Dune", status: "done", page: 600 });
    const article = addArticle({ url: "https://example.com/a", title: "" });
    expect(article.title).toBe("https://example.com/a");
    toggleArticleRead(article.id);
    expect(useStore.getState().learning.articles[0].readOn).toBeDefined();
    toggleArticleRead(article.id);
    expect(useStore.getState().learning.articles[0]).not.toHaveProperty("readOn");
    const card = addCard({ deck: "Spanish", front: "hola", back: "hello" });
    reviewCard(card.id, "good");
    reviewCard(card.id, "good");
    const { cards, reviews } = useStore.getState().learning;
    expect(cards[0]).toMatchObject({ reps: 2, interval: 4 });
    expect(Object.values(reviews)).toEqual([2]);
    setYearlyBooks(0);
    expect(useStore.getState().learning.yearlyBooks).toBe(1);
  });
});

describe("people", () => {
  it("adds contacts, logs touches newest first and keeps empty fields out", () => {
    const { addContact, updateContact, logTouch, deleteTouch, deleteContact, restoreContact } = useStore.getState();
    const eva = addContact({ name: "  Eva ", circle: "friends", every: 14, phone: "  " });
    expect(eva).toMatchObject({ name: "Eva", every: 14 });
    expect(eva).not.toHaveProperty("phone");
    logTouch(eva.id, { kind: "call", on: "2026-01-02" });
    logTouch(eva.id, { kind: "meet", on: "2026-01-09", note: "  coffee " });
    logTouch(eva.id, { kind: "message", on: "2026-01-05" });
    const touches = useStore.getState().people[0].touches;
    expect(touches.map((t) => t.on)).toEqual(["2026-01-09", "2026-01-05", "2026-01-02"]);
    expect(touches[0].note).toBe("coffee");
    const full = { ...useStore.getState().people[0], touches: Array.from({ length: 2000 }, (_, i) => ({ id: `t${i}`, on: "2025-01-01", kind: "call" as const })) };
    restoreContact(full);
    logTouch(eva.id, { kind: "call", on: "2026-01-10" });
    expect(useStore.getState().people[0].touches).toHaveLength(2000);
    expect(useStore.getState().people[0].touches[0].id).toBe("t0");
    restoreContact({ ...full, touches });
    deleteTouch(eva.id, touches[1].id);
    updateContact(eva.id, { every: undefined, birthday: "05-02", name: " " });
    const saved = useStore.getState().people[0];
    expect(saved).toMatchObject({ name: "Eva", birthday: "05-02", touches: [{ on: "2026-01-09" }, { on: "2026-01-02" }] });
    expect(saved).not.toHaveProperty("every");
    deleteContact(eva.id);
    expect(useStore.getState().people).toEqual([]);
    restoreContact(saved);
    expect(useStore.getState().people).toEqual([saved]);
  });
});

describe("documents", () => {
  it("adds, cleans, renews and restores documents", () => {
    const { addDoc, updateDoc, renewDoc, deleteDoc, restoreDoc } = useStore.getState();
    const car = addDoc({ title: "  Car insurance ", kind: "insurance", expires: "2026-05-20", every: 12, provider: "  ", amount: 4900, currency: "CZK" });
    expect(car).toMatchObject({ title: "Car insurance", notice: 30, amount: 4900, currency: "CZK" });
    expect(car).not.toHaveProperty("provider");
    updateDoc(car.id, { amount: 0.004 });
    expect(useStore.getState().documents.find((d) => d.id === car.id)).not.toHaveProperty("currency");
    updateDoc(car.id, { provider: " Allianz ", amount: 0, notice: 9999 });
    let saved = useStore.getState().documents.find((d) => d.id === car.id)!;
    expect(saved).toMatchObject({ provider: "Allianz", notice: 365 });
    expect(saved).not.toHaveProperty("amount");
    expect(saved).not.toHaveProperty("currency");
    renewDoc(car.id, "2026-05-01");
    expect(useStore.getState().documents.find((d) => d.id === car.id)!.expires).toBe("2027-05-20");
    renewDoc(car.id, "2026-05-01", "2028-01-01");
    saved = useStore.getState().documents.find((d) => d.id === car.id)!;
    expect(saved.expires).toBe("2028-01-01");
    deleteDoc(car.id);
    expect(useStore.getState().documents.some((d) => d.id === car.id)).toBe(false);
    restoreDoc(saved);
    expect(useStore.getState().documents.find((d) => d.id === car.id)).toEqual(saved);
  });
});

describe("invoices", () => {
  it("confirms and reverses a bank match without editing the movement, and respects the accounting lock", () => {
    const s = useStore.getState();
    const at = "2026-11-24T12:00:00.000Z";
    const invoice = s.addInvoice({ client: "Acme", number: "2026-17", issued: "2026-10-01", due: "2026-10-15", amount: 250.50, currency: "CZK" })!;
    const [tx] = s.addTransactions([{ date: "2026-11-04", amount: 250.50, description: "Receipt", bankCurrency: "CZK", bankVariableSymbol: "202617", createdAt: at }]);
    const lock = { kind: "lock" as const, id: "lock-nov", from: "2026-11-01", to: "2026-11-30", label: "November", lockedAt: at, updatedAt: at };
    s.savePaperwork(lock);
    expect(s.matchInvoicePayment(invoice.id, tx.id)).toBe(false);
    s.deletePaperwork(lock.id);
    expect(s.matchInvoicePayment(invoice.id, "stale")).toBe(false);
    expect(s.matchInvoicePayment(invoice.id, tx.id)).toBe(true);
    expect(s.matchInvoicePayment(invoice.id, tx.id)).toBe(false);
    s.updateInvoice(invoice.id, { amount: 1 });
    s.updateInvoice(invoice.id, { description: "Corrected note", due: "2026-10-20" });
    s.setInvoicePaid(invoice.id);
    s.deleteInvoice(invoice.id);
    s.updateTransaction(tx.id, { amount: 1 });
    s.deleteTransaction(tx.id);
    expect(useStore.getState().invoices[0]).toMatchObject({ amount: 250.50, paidOn: tx.date, paymentTransactionId: tx.id, due: "2026-10-20", description: "Corrected note" });
    expect(useStore.getState().budget.transactions).toEqual([tx]);
    s.savePaperwork(lock);
    expect(s.unmatchInvoicePayment(invoice.id, tx.id)).toBe(false);
    s.deletePaperwork(lock.id);
    expect(s.unmatchInvoicePayment(invoice.id, tx.id)).toBe(true);
    expect(useStore.getState().invoices[0]).not.toHaveProperty("paidOn");
    expect(useStore.getState().invoices[0]).not.toHaveProperty("paymentTransactionId");
    expect(useStore.getState().budget.transactions).toEqual([tx]);
  });

  it("numbers, cleans, pays and restores invoices", () => {
    const { addInvoice, updateInvoice, setInvoicePaid, deleteInvoice, restoreInvoice } = useStore.getState();
    const first = addInvoice({ client: " Acme ", issued: "2026-03-01", due: "2026-02-01", amount: 1234.567, currency: "CZK", description: "  " })!;
    expect(first).toMatchObject({ number: "2026001", client: "Acme", due: "2026-03-01", amount: 1234.57 });
    expect(first).not.toHaveProperty("description");
    expect(addInvoice({ client: "Beta", issued: "2026-04-01", due: "2026-04-15", amount: 10, currency: "EUR" })!.number).toBe("2026002");
    setInvoicePaid(first.id, "2026-03-10");
    expect(useStore.getState().invoices.find((i) => i.id === first.id)!.paidOn).toBe("2026-03-10");
    setInvoicePaid(first.id);
    updateInvoice(first.id, { client: "  ", number: " ", amount: -5 });
    const saved = useStore.getState().invoices.find((i) => i.id === first.id)!;
    expect(saved).toMatchObject({ client: "Acme", number: "2026001", amount: 0.01 });
    expect(saved).not.toHaveProperty("paidOn");
    deleteInvoice(first.id);
    restoreInvoice(saved);
    expect(useStore.getState().invoices.find((i) => i.id === first.id)).toEqual(saved);
  });
});

describe("offers", () => {
  const draft = () => {
    const s = useStore.getState();
    const offer = s.addOffer({ title: "Shop", client: "Bakery", currency: "CZK", inquiry: "Need a shop", receivedOn: "2026-11-01", source: " Email " })!;
    s.addOfferWork(offer.id, { title: "Build", minutes: 600, rateMinor: 120000 });
    s.addOfferExpense(offer.id, { title: "Licence", costMinor: 300000, priceMinor: 400000 });
    s.updateOffer(offer.id, { scope: "Shop with pickup", contingencyPercent: 20, discountPercent: 10, costRateMinor: 60000, deliveryDays: 14 });
    return offer.id;
  };
  const get_ = (id: string) => useStore.getState().offers.find((o) => o.id === id)!;

  it("calculates price, buffer, discount and margin", () => {
    const id = draft();
    const q = offerTotals(get_(id));
    expect(get_(id).source).toBe("Email");
    expect(q.plannedMinutes).toBe(720);
    expect(q.workPriceMinor).toBe(1440000);
    expect(q.subtotalMinor).toBe(1840000);
    expect(q.discountMinor).toBe(184000);
    expect(q.priceMinor).toBe(1656000);
    expect(q.costMinor).toBe(720000 + 300000);
    expect(q.marginMinor).toBe(1656000 - 1020000);
    expect(offerStage(get_(id), "2026-11-02")).toBe("draft");
  });

  it("locks sent quotes, records decisions once and converts approved quotes to one job", () => {
    const id = draft();
    const s = useStore.getState();
    s.decideOffer(id, "approved", "too early");
    expect(get_(id).status).toBe("open");
    s.sendOffer(id);
    s.updateOffer(id, { discountPercent: 50 });
    s.addOfferWork(id, { title: "Extra", minutes: 60, rateMinor: 1 });
    expect(get_(id).discountPercent).toBe(10);
    expect(get_(id).work).toHaveLength(1);
    expect(s.convertOffer(id)).toBeUndefined();
    s.decideOffer(id, "approved", "");
    expect(get_(id).status).toBe("sent");
    s.decideOffer(id, "approved", "Yes by email");
    s.decideOffer(id, "declined", "changed mind");
    expect(get_(id).status).toBe("approved");
    const job = s.convertOffer(id)!;
    expect(job).toMatchObject({ title: "Shop", client: "Bakery", baselinePriceMinor: 1656000, baselineMinutes: 720, baselineCostRateMinor: 60000, costRateMinor: 60000, baselineDirectCostMinor: 300000, status: "active" });
    expect(job.baselineScope).toContain("- Licence");
    expect(job.baselineDue).toBeDefined();
    expect(get_(id).jobId).toBe(job.id);
    expect(s.convertOffer(id)).toBeUndefined();
    expect(useStore.getState().jobs.filter((j) => j.title === "Shop")).toHaveLength(1);
  });

  it("revises sent quotes and keeps client text free of internal data", () => {
    const id = draft();
    const s = useStore.getState();
    s.sendOffer(id);
    s.reviseOffer(id);
    expect(get_(id)).toMatchObject({ status: "open" });
    expect(get_(id).sentAt).toBeUndefined();
    const text = offerClientText(get_(id), "en");
    expect(text).toContain("Shop with pickup");
    expect(text).toContain("Build (12 h)");
    expect(text).not.toContain("Need a shop");
    expect(text).not.toMatch(/3[,.]?000|600|20 %|margin/i);
  });

  it("rejects malformed offers and restores deleted ones", () => {
    const id = draft();
    const offer = get_(id);
    expect(validOffer({ ...offer, status: "approved" })).toBe(false);
    expect(validOffer({ ...offer, contingencyPercent: 101 })).toBe(false);
    expect(validOffer({ ...offer, jobId: "x" })).toBe(false);
    useStore.getState().deleteOffer(id);
    useStore.getState().restoreOffer(offer);
    expect(get_(id)).toEqual(offer);
    const backup = parseBackup(JSON.stringify(createBackup({ ...useStore.getState() })));
    expect(backup.data.offers?.map((o) => o.id)).toContain(id);
  });

  it("only sends offers that can become a job and dates delivery from the approval", () => {
    const s = useStore.getState();
    const only = s.addOffer({ title: "Licence", client: "Bakery", currency: "CZK", inquiry: "", receivedOn: "2026-11-01" })!;
    s.addOfferExpense(only.id, { title: "Licence", costMinor: 100, priceMinor: 200 });
    s.updateOffer(only.id, { scope: "Licence only" });
    expect(canSendOffer(get_(only.id))).toBe(false);
    const id = draft();
    s.updateOffer(id, { scope: "x".repeat(7990) });
    expect(canSendOffer(get_(id))).toBe(false);
    s.updateOffer(id, { scope: "Shop", validUntil: "2020-01-01" });
    expect(canSendOffer(get_(id))).toBe(true);
    s.sendOffer(id);
    expect(get_(id).status).toBe("sent");
    s.reviseOffer(id);
    const approved = { ...get_(id), status: "approved" as const, sentAt: "2026-11-02T10:00:00.000Z", decidedAt: "2026-11-03T10:00:00.000Z", decisionNote: "Yes" };
    expect(offerToJob(approved, "2026-11-20")?.baselineDue).toBe("2026-11-17");
    expect(offerToJob(approved, "2026-11-20")?.baselineScope).toBe(offerJobScope(approved));
  });

  it("hydrates offers kept beside a workspace written by an older client", async () => {
    const id = draft();
    const saved = get_(id);
    const stored = emptyData() as Partial<ReturnType<typeof emptyData>>;
    delete stored.offers;
    db.value = stored;
    db.offers = [saved];
    useStore.setState({ ...emptyData(), hydrated: false });
    await useStore.getState().hydrate();
    expect(useStore.getState().offers).toEqual([saved]);
  });
});

describe("period locks", () => {
  it("keeps invoices, expenses and transactions inside a locked period read-only", () => {
    const s = useStore.getState();
    const inv = s.addInvoice({ client: "Acme", issued: "2026-02-01", due: "2026-02-15", amount: 100, currency: "CZK" })!;
    const exp = s.saveExpense({ date: "2026-02-02", totalMinor: 1000, currency: "CZK", category: "other", paidBy: "business", deductible: true })!;
    const [tx] = s.addTransactions([{ date: "2026-02-03", amount: -10, description: "Fee", createdAt: "2026-02-03T00:00:00.000Z" }]);
    s.setInvoicePaid(inv.id, "2026-02-10");
    const at = "2026-04-01T00:00:00.000Z";
    s.savePaperwork({ kind: "lock", id: "lock-2026-Q1", from: "2026-01-01", to: "2026-03-31", label: "Q1 2026", lockedAt: at, updatedAt: at });

    s.updateInvoice(inv.id, { amount: 1 });
    s.deleteInvoice(inv.id);
    expect(s.addInvoice({ client: "Late", issued: "2026-03-01", due: "2026-03-15", amount: 5, currency: "CZK" })).toBeUndefined();
    s.setInvoicePaid(inv.id, "2026-04-05");
    expect(s.saveExpense({ ...exp, totalMinor: 1 })).toBeUndefined();
    expect(s.saveExpense({ ...exp, id: undefined, date: "2026-03-03" })).toBeUndefined();
    s.deleteExpense(exp.id);
    s.updateTransaction(tx.id, { amount: -1 });
    s.deleteTransaction(tx.id);
    expect(s.addTransactions([{ date: "2026-01-09", amount: 1, description: "Import", createdAt: at }])).toEqual([]);
    // Moving an open-period record into the locked period is refused too.
    const open = s.saveExpense({ date: "2026-04-02", totalMinor: 500, currency: "CZK", category: "other", paidBy: "business", deductible: true })!;
    expect(s.saveExpense({ ...open, date: "2026-03-30" })).toBeUndefined();

    let now = useStore.getState();
    expect(now.invoices.map((i) => [i.id, i.amount, i.paidOn])).toEqual([[inv.id, 100, "2026-02-10"]]);
    expect(now.expenses.map((e) => e.totalMinor).sort()).toEqual([1000, 500].sort());
    expect(now.budget.transactions.map((t) => t.amount)).toEqual([-10]);

    s.deletePaperwork("lock-2026-Q1");
    s.updateInvoice(inv.id, { amount: 1 });
    now = useStore.getState();
    expect(now.invoices[0].amount).toBe(1);
  });
});


describe("inbox", () => {
  it("captures, edits, files, archives and reopens items without partial writes", () => {
    const s = useStore.getState();
    expect(s.addInboxItem({ text: " ", source: "capture" })).toBeUndefined();
    const item = s.addInboxItem({ text: "  Scan insurance letter  ", url: "https://example.com/doc", source: "scan" })!;
    expect(item).toMatchObject({ text: "Scan insurance letter", source: "scan", status: "open" });
    expect(useStore.getState().inbox[0]).toEqual(item);

    expect(s.updateInboxItem(item.id, { text: "  " })).toBe(false);
    expect(s.updateInboxItem(item.id, { text: "Scan car insurance", url: "" })).toBe(true);
    expect(useStore.getState().inbox[0]).toMatchObject({ text: "Scan car insurance" });
    expect(useStore.getState().inbox[0].url).toBeUndefined();

    expect(s.fileInboxItem(item.id, "task", "task-1")).toBe(true);
    expect(useStore.getState().inbox[0]).toMatchObject({ status: "filed", targetType: "task", targetId: "task-1" });
    expect(s.fileInboxItem(item.id, "note", "note-1")).toBe(false);
    expect(useStore.getState().inbox[0].targetType).toBe("task");

    expect(s.archiveInboxItem(item.id)).toBe(true);
    expect(useStore.getState().inbox[0].status).toBe("archived");
    expect(s.reopenInboxItem(item.id)).toBe(true);
    const reopened = useStore.getState().inbox[0];
    expect(reopened).toMatchObject({ status: "open" });
    expect(reopened.targetId).toBeUndefined();

    expect(parseBackup(JSON.stringify(createBackup(useStore.getState()))).data.inbox).toEqual([reopened]);

    expect(s.deleteInboxItem(item.id)).toBe(true);
    expect(useStore.getState().inbox).toHaveLength(0);
    expect(s.deleteInboxItem(item.id)).toBe(false);
  });
});

describe("goals", () => {
  it("detaches linked work when a goal is deleted", () => {
    const store = useStore.getState();
    const goal = store.addGoal({ title: "Launch", target: 1, unit: "launch", color: "#000", milestones: [] });
    const linkedTask = store.addTask({ title: "Ship it", goalId: goal.id });
    const linkedHabit = store.addHabit({ name: "Build daily", emoji: "🚀", color: "#000", days: [1], goalId: goal.id });

    store.deleteGoal(goal.id);

    expect(useStore.getState().tasks.find((task) => task.id === linkedTask.id)?.goalId).toBeUndefined();
    expect(useStore.getState().habits.find((entry) => entry.id === linkedHabit.id)?.goalId).toBeUndefined();
  });
});
