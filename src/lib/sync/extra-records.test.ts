import { describe, expect, it } from "vitest";
import type { Goal, Habit } from "../types";
import { emptyState, syncOnce } from "./engine";
import { applyExtraRecords, decodeExtra, extraRecords, type ExtraData } from "./extra-records";
import { MemoryServer } from "./memory-backend";
import { mergeRecord } from "./merge";
import { recordsOf, toData } from "./records";

const createdAt = "2026-11-22T00:00:00.000Z";
const habit = (patch: Partial<Habit> = {}): Habit => ({
  id: "h", name: "Read", emoji: "R", color: "blue", days: [0, 1], log: [], createdAt, ...patch,
});
const goal = (patch: Partial<Goal> = {}): Goal => ({
  id: "g", title: "Read", target: 10, current: 3, unit: "books", color: "blue", milestones: [], createdAt, ...patch,
});

function device(server: MemoryServer, data: ExtraData) {
  let syncState = emptyState("a");
  const sync = (failSaveAfterWorkspace = false) => syncOnce({
    state: syncState,
    backend: server.backend(),
    read: () => extraRecords(data),
    write: (changes) => { data = applyExtraRecords(data, changes); applied = true; },
    save: async (state) => {
      if (failSaveAfterWorkspace && applied) throw new Error("interrupted");
      syncState = state;
    },
    newId: () => crypto.randomUUID(),
  });
  let applied = false;
  return { sync, get data() { return data; }, set data(value: ExtraData) { data = value; }, get state() { return syncState; } };
}

describe("habit and goal sync records", () => {
  it("projects only the allowed fields without changing the v1 scope", () => {
    const data = {
      habits: [{ ...habit({ log: ["2026-11-22", "2026-11-21", "2026-11-22"], goalId: "g" }), importedMetadata: "private" }],
      goals: [goal()],
      notes: [], tasks: [], projects: [],
    };
    expect([...extraRecords(data).keys()]).toEqual(["habit:h", "goal:g"]);
    expect(extraRecords(data).get("habit:h")).toEqual(habit({ log: ["2026-11-21", "2026-11-22"], goalId: "g" }));
    expect(recordsOf(data).size).toBe(0);
  });

  it("converges after two devices add and remove different local calendar days", async () => {
    const server = new MemoryServer();
    const phone = device(server, { habits: [habit({ log: ["2026-11-20"] })], goals: [] });
    const desktop = device(server, { habits: [], goals: [] });
    await phone.sync();
    await desktop.sync();
    phone.data = { habits: [habit({ log: ["2026-11-22"] })], goals: [] };
    desktop.data = { habits: [habit({ log: ["2026-11-20", "2026-11-21", "2026-11-22"] })], goals: [] };
    await phone.sync();
    await desktop.sync();
    await phone.sync();
    expect(phone.data).toEqual(desktop.data);
    expect(phone.data.habits[0].log).toEqual(["2026-11-21", "2026-11-22"]);
  });

  it("projects imported timestamps to UTC and rejects incompatible wire records", () => {
    const imported = habit({ createdAt: "2026-11-22T01:00:00+01:00", emoji: "📕" });
    expect(extraRecords({ habits: [imported], goals: [] }).get("habit:h")).toMatchObject({ createdAt, emoji: "📕" });
    expect(decodeExtra("habit", "h", habit({ createdAt: "2026-02-29T00:00:00Z" }))).toBeUndefined();
    expect(decodeExtra("habit", "h", habit({ name: "\ud800" }))).toBeUndefined();
    expect(decodeExtra("habit", "h", habit({ goalId: 4 as never }))).toBeUndefined();
  });

  it("merges milestones by ID in stable order, but not two resolutions of the same edit", () => {
    const milestone = { id: "base", title: "Start", done: false };
    const base = toData(goal({ milestones: [milestone] }));
    const local = toData(goal({ milestones: [{ ...milestone, done: true }, { id: "z", title: "Z", done: false }] }));
    const remote = toData(goal({ milestones: [{ ...milestone, title: "Begin" }, { id: "a", title: "A", done: false }] }));
    const result = mergeRecord("goal", base, local, remote);
    expect(result).toMatchObject({ merged: { milestones: [{ id: "base", title: "Begin", done: true }, { id: "a" }, { id: "z" }] } });
    expect(mergeRecord("goal", base, remote, local)).toEqual(result);
    expect(mergeRecord("goal", base, toData(goal()), remote)).toEqual({ conflict: ["milestones"] });
  });

  it("surfaces progress, bounds, unit and schedule conflicts without guessing", () => {
    const base = toData(goal());
    expect(mergeRecord("goal", base, toData(goal({ current: 4 })), toData(goal({ current: 5 })))).toEqual({ conflict: ["current"] });
    expect(mergeRecord("goal", base, toData(goal({ target: 4 })), toData(goal({ current: 5 })))).toEqual({ conflict: ["current", "target"] });
    expect(mergeRecord("goal", base, toData(goal({ unit: "pages" })), toData(goal({ current: 5 })))).toEqual({ conflict: ["unit", "target", "current"] });
    expect(mergeRecord("habit", toData(habit()), toData(habit({ days: [0] })), toData(habit({ days: [1] })))).toEqual({ conflict: ["days"] });
  });

  it("keeps an invalid local record without uploading or overwriting it", async () => {
    const server = new MemoryServer();
    const desktop = device(server, { habits: [habit()], goals: [] });
    await desktop.sync();
    const invalid = habit({ log: ["2026-02-29"] });
    const phone = device(server, { habits: [invalid], goals: [goal()] });
    await phone.sync();
    expect(phone.data.habits).toEqual([invalid]);
    expect(phone.state.conflicts[0]).toMatchObject({ fields: ["invalidLocal"] });
    expect(server.records.get("habit:h")?.data).toEqual(habit());
    expect(server.records.get("goal:g")?.data).toEqual(goal());
  });

  it("reconciles a saved remote change after an interruption before checkpoint save", async () => {
    const server = new MemoryServer();
    const desktop = device(server, { habits: [habit()], goals: [] });
    const phone = device(server, { habits: [], goals: [] });
    await desktop.sync();
    await expect(phone.sync(true)).rejects.toThrow("interrupted");
    expect(phone.state.cursor).toBe(0);
    expect(phone.data.habits).toEqual([habit()]);
    await phone.sync();
    expect(phone.state.cursor).toBe(1);
    expect(phone.state.conflicts).toEqual([]);
    expect(server.rev).toBe(1);
  });
});
