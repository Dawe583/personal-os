import { describe, expect, it } from "vitest";
import { changeStatus } from "../domain";
import type { Note, Project, Task } from "../types";
import { emptyState, MAX_RECORD_BYTES, pendingCount, releaseDeletes, resolve, syncOnce } from "./engine";
import { MemoryServer } from "./memory-backend";
import { applyRecords, keyOf, recordsOf, type SyncedData } from "./records";
import type { SyncBackend, SyncState } from "./types";

const NOW = new Date(2026, 10, 21, 10);
let ids = 0;
const newId = () => `00000000-0000-4000-8000-${String(++ids).padStart(12, "0")}`;

function task(id: string, patch: Partial<Task> = {}): Task {
  return { id, title: id, status: "todo", priority: 0, createdAt: NOW.toISOString(), order: 0, ...patch };
}
function note(id: string, body: string, patch: Partial<Note> = {}): Note {
  return { id, title: id, body, tags: [], createdAt: NOW.toISOString(), updatedAt: NOW.toISOString(), ...patch };
}
const project: Project = { id: "p", name: "Home", color: "#000", createdAt: NOW.toISOString() };

class Device {
  data: SyncedData = { projects: [], tasks: [], notes: [] };
  state: SyncState = emptyState("me");
  constructor(private backend: SyncBackend, private clock = () => NOW) {}
  edit(change: (d: SyncedData) => Partial<SyncedData>) {
    this.data = { ...this.data, ...change(this.data) };
  }
  sync(backend = this.backend) {
    return syncOnce({
      state: this.state,
      backend,
      read: () => recordsOf(this.data),
      write: (changes) => void (this.data = applyRecords(this.data, changes)),
      save: async (s) => void (this.state = s),
      newId,
      now: this.clock,
    });
  }
}

function pair() {
  const server = new MemoryServer();
  const phone = new Device(server.backend());
  // The laptop's clock runs a day ahead; it must not win anything because of that.
  const laptop = new Device(server.backend(), () => new Date(NOW.getTime() + 86_400_000));
  return { server, phone, laptop };
}

async function seeded() {
  const devices = pair();
  devices.phone.edit(() => ({ projects: [project], tasks: [task("a"), task("b")], notes: [note("n", "Milk")] }));
  await devices.phone.sync();
  await devices.laptop.sync();
  return devices;
}

describe("sync", () => {
  it("copies records to a new device and leaves nothing pending", async () => {
    const { phone, laptop, server } = await seeded();
    expect(laptop.data).toEqual(phone.data);
    expect(server.rev).toBe(4);
    expect(pendingCount(phone.state)).toBe(0);
    expect(laptop.state.cursor).toBe(4);
  });

  it("preserves a monthly recurrence day across a synthetic device sync", async () => {
    const { phone, laptop } = pair();
    phone.edit(() => ({ tasks: [task("month-end", { due: "2027-02-28", recurrence: "monthly", recurrenceDay: 31 })] }));
    await phone.sync();
    await laptop.sync();

    expect(laptop.data.tasks[0]).toMatchObject({ due: "2027-02-28", recurrence: "monthly", recurrenceDay: 31 });
    phone.edit((data) => ({ tasks: data.tasks.map((item) => ({ ...item, title: "Month end review" })) }));
    laptop.edit((data) => ({ tasks: data.tasks.map((item) => ({ ...item, priority: 2 })) }));
    await phone.sync();
    await laptop.sync();
    await phone.sync();
    expect(laptop.data.tasks[0]).toMatchObject({ title: "Month end review", priority: 2, recurrenceDay: 31 });
    expect(phone.data).toEqual(laptop.data);
  });

  it("keeps edits made offline on both devices to different records", async () => {
    const { phone, laptop, server } = await seeded();
    server.online = false;
    phone.edit((d) => ({ tasks: d.tasks.map((t) => (t.id === "a" ? { ...t, title: "Phone A" } : t)) }));
    laptop.edit((d) => ({ tasks: [...d.tasks.map((t) => (t.id === "b" ? { ...t, title: "Laptop B" } : t)), task("c")] }));
    await expect(phone.sync()).rejects.toThrow("offline");
    expect(pendingCount(phone.state)).toBe(1);
    server.online = true;
    await phone.sync();
    await laptop.sync();
    await phone.sync();
    expect(phone.data.tasks.map((t) => t.title)).toEqual(["Phone A", "Laptop B", "c"]);
    expect(laptop.data).toEqual(phone.data);
    expect(phone.state.conflicts).toEqual([]);
  });

  it("merges edits to different fields of the same task", async () => {
    const { phone, laptop } = await seeded();
    phone.edit((d) => ({ tasks: d.tasks.map((t) => (t.id === "a" ? { ...t, priority: 3 as const } : t)) }));
    laptop.edit((d) => ({ tasks: d.tasks.map((t) => (t.id === "a" ? { ...t, due: "2026-11-30" } : t)) }));
    await phone.sync();
    await laptop.sync();
    await phone.sync();
    expect(laptop.data.tasks[0]).toMatchObject({ priority: 3, due: "2026-11-30" });
    expect(phone.data).toEqual(laptop.data);
    expect(laptop.state.conflicts).toEqual([]);
  });

  it("keeps a board move from one device next to a rename from the other", async () => {
    const { phone, laptop } = await seeded();
    phone.edit((d) => ({ tasks: d.tasks.map((t) => (t.id === "a" ? { ...t, title: "Renamed" } : t)) }));
    await phone.sync();
    laptop.edit((d) => ({ tasks: d.tasks.map((t) => (t.id === "a" ? { ...t, order: 5 } : t)) }));
    await laptop.sync();
    await phone.sync();
    expect(laptop.data.tasks.find((t) => t.id === "a")).toMatchObject({ title: "Renamed", order: 5 });
    expect(phone.data).toEqual(laptop.data);
  });

  it("shows both versions when the same note text changed on both devices, and can keep both", async () => {
    const { phone, laptop } = await seeded();
    phone.edit((d) => ({ notes: d.notes.map((n) => ({ ...n, body: "Milk, eggs", tags: ["shop"] })) }));
    laptop.edit((d) => ({ notes: d.notes.map((n) => ({ ...n, body: "Milk, bread" })) }));
    await phone.sync();
    await laptop.sync();
    const [conflict] = laptop.state.conflicts;
    expect(conflict).toMatchObject({ key: "note:n", fields: ["body"], local: { body: "Milk, bread" }, remote: { body: "Milk, eggs" } });
    // Nothing was overwritten while the user decides.
    expect(laptop.data.notes[0].body).toBe("Milk, bread");
    expect(pendingCount(laptop.state)).toBe(0);

    const done = resolve(laptop.state, conflict.key, "both", (d) => ({ ...d, id: "copy", title: "n (laptop)" }));
    laptop.state = done.state;
    laptop.data = applyRecords(laptop.data, done.changes);
    await laptop.sync();
    await phone.sync();
    const bodies = (d: Device) => d.data.notes.map((n) => [n.title, n.body]).sort();
    expect(bodies(phone)).toEqual([["n (laptop)", "Milk, bread"], ["n", "Milk, eggs"]]);
    expect(bodies(laptop)).toEqual(bodies(phone));
  });

  it("keeps edits made after the conflict when keeping both", async () => {
    const { phone, laptop } = await seeded();
    phone.edit((d) => ({ notes: d.notes.map((n) => ({ ...n, body: "Phone" })) }));
    laptop.edit((d) => ({ notes: d.notes.map((n) => ({ ...n, body: "Laptop" })) }));
    await phone.sync();
    await laptop.sync();
    laptop.edit((d) => ({ notes: d.notes.map((n) => ({ ...n, body: "Laptop, edited later" })) }));
    const current = recordsOf(laptop.data).get("note:n");
    const done = resolve(laptop.state, "note:n", "both", (d) => ({ ...d, id: "copy" }), current);
    laptop.state = done.state;
    laptop.data = applyRecords(laptop.data, done.changes);
    expect(laptop.data.notes.map((n) => n.body).sort()).toEqual(["Laptop, edited later", "Phone"]);
  });

  it("keeps this device's copy when the user chooses it", async () => {
    const { phone, laptop } = await seeded();
    phone.edit((d) => ({ notes: d.notes.map((n) => ({ ...n, body: "Phone" })) }));
    laptop.edit((d) => ({ notes: d.notes.map((n) => ({ ...n, body: "Laptop" })) }));
    await phone.sync();
    await laptop.sync();
    laptop.state = resolve(laptop.state, "note:n", "local", (d) => d).state;
    await laptop.sync();
    await phone.sync();
    expect(phone.data.notes.map((n) => n.body)).toEqual(["Laptop"]);
  });

  it("merges tags and checklist items edited on both devices", async () => {
    const { phone, laptop } = await seeded();
    const list = [{ id: "s1", title: "One", done: false }, { id: "s2", title: "Two", done: false }];
    phone.edit((d) => ({ tasks: d.tasks.map((t) => (t.id === "a" ? { ...t, subtasks: list } : t)), notes: d.notes.map((n) => ({ ...n, tags: ["a", "b"] })) }));
    await phone.sync();
    await laptop.sync();
    phone.edit((d) => ({ tasks: d.tasks.map((t) => (t.id === "a" ? { ...t, subtasks: [{ ...list[0], done: true }, list[1]] } : t)), notes: d.notes.map((n) => ({ ...n, tags: ["a", "b", "c"] })) }));
    laptop.edit((d) => ({ tasks: d.tasks.map((t) => (t.id === "a" ? { ...t, subtasks: [list[0], { ...list[1], done: true }] } : t)), notes: d.notes.map((n) => ({ ...n, tags: ["b"] })) }));
    await phone.sync();
    await laptop.sync();
    await phone.sync();
    expect(phone.data.tasks[0].subtasks?.map((s) => s.done)).toEqual([true, true]);
    expect(phone.data.notes[0].tags).toEqual(["b", "c"]);
    expect(laptop.data).toEqual(phone.data);
  });

  it("files a single next occurrence when both devices complete the same repeating task", async () => {
    const { phone, laptop } = pair();
    phone.edit(() => ({ tasks: [task("r", { recurrence: "weekly", due: "2026-11-21" })] }));
    await phone.sync();
    await laptop.sync();
    phone.edit((d) => ({ tasks: changeStatus(d.tasks, "r", "done", NOW).tasks }));
    laptop.edit((d) => ({ tasks: changeStatus(d.tasks, "r", "done", new Date(NOW.getTime() + 600_000)).tasks }));
    await phone.sync();
    await laptop.sync();
    await phone.sync();
    expect(phone.data.tasks).toHaveLength(2);
    expect(phone.data.tasks.filter((t) => t.status === "todo")).toHaveLength(1);
    expect(laptop.data.tasks.map((t) => t.id).sort()).toEqual(phone.data.tasks.map((t) => t.id).sort());
    expect(laptop.state.conflicts).toEqual([]);
  });

  it("does not bring back a record deleted elsewhere from a device that was offline", async () => {
    const { phone, laptop } = await seeded();
    phone.edit((d) => ({ tasks: d.tasks.filter((t) => t.id !== "a") }));
    await phone.sync();
    // The laptop still has the task and edits something else; its stale copy of "a" must not return.
    laptop.edit((d) => ({ tasks: d.tasks.map((t) => (t.id === "b" ? { ...t, title: "B2" } : t)) }));
    await laptop.sync();
    await phone.sync();
    expect(laptop.data.tasks.map((t) => t.id)).toEqual(["b"]);
    expect(phone.data.tasks.map((t) => t.title)).toEqual(["B2"]);
  });

  it("asks before dropping an edit to a record the other device deleted", async () => {
    const { phone, laptop } = await seeded();
    phone.edit((d) => ({ tasks: d.tasks.filter((t) => t.id !== "a") }));
    laptop.edit((d) => ({ tasks: d.tasks.map((t) => (t.id === "a" ? { ...t, title: "Still needed" } : t)) }));
    await phone.sync();
    await laptop.sync();
    expect(laptop.state.conflicts).toMatchObject([{ key: "task:a", fields: ["deleted"], remote: null, local: { title: "Still needed" } }]);
    expect(laptop.data.tasks.map((t) => t.id)).toEqual(["a", "b"]);
    laptop.state = resolve(laptop.state, "task:a", "local", (d) => d).state;
    await laptop.sync();
    await phone.sync();
    expect(phone.data.tasks.map((t) => t.title)).toEqual(["b", "Still needed"]);
  });

  it("asks before undoing a local deletion of a record the other device edited", async () => {
    const { phone, laptop } = await seeded();
    laptop.edit((d) => ({ tasks: d.tasks.map((t) => (t.id === "a" ? { ...t, title: "Edited" } : t)) }));
    await laptop.sync();
    phone.edit((d) => ({ tasks: d.tasks.filter((t) => t.id !== "a") }));
    await phone.sync();
    expect(phone.state.conflicts).toMatchObject([{ key: "task:a", local: null, remote: { title: "Edited" }, fields: ["deleted"] }]);
    expect(phone.data.tasks.map((t) => t.id)).toEqual(["b"]);
  });

  it("keeps a record too large for the server on this device without blocking the rest", async () => {
    const { phone, laptop } = await seeded();
    const huge = "x".repeat(MAX_RECORD_BYTES);
    phone.edit((d) => ({ notes: [note("big", huge), ...d.notes], tasks: [...d.tasks, task("c")] }));
    await phone.sync();
    await laptop.sync();
    expect(laptop.data.tasks.map((t) => t.id)).toContain("c");
    expect(laptop.data.notes.map((n) => n.id)).toEqual(["n"]);
    expect(pendingCount(phone.state)).toBe(1);
    phone.edit((d) => ({ notes: d.notes.map((n) => (n.id === "big" ? { ...n, body: "short" } : n)) }));
    await phone.sync();
    await laptop.sync();
    expect(laptop.data.notes.map((n) => n.id).sort()).toEqual(["big", "n"]);
    expect(pendingCount(phone.state)).toBe(0);
  });

  it("retries a request whose answer was lost without writing twice", async () => {
    const { phone, laptop, server } = await seeded();
    phone.edit((d) => ({ tasks: [...d.tasks, task("c")] }));
    await expect(phone.sync(server.backend({ loseResponses: true }))).rejects.toThrow("connection dropped");
    const revAfterLoss = server.rev;
    await phone.sync();
    expect(server.rev).toBe(revAfterLoss);
    expect(phone.state.conflicts).toEqual([]);
    expect(pendingCount(phone.state)).toBe(0);
    await laptop.sync();
    expect(laptop.data.tasks.map((t) => t.id)).toEqual(["a", "b", "c"]);
  });

  it("holds a mass deletion until the user confirms it, or puts the records back", async () => {
    const { phone, laptop } = pair();
    phone.edit(() => ({ tasks: Array.from({ length: 12 }, (_, i) => task(`t${i}`)) }));
    await phone.sync();
    await laptop.sync();
    laptop.edit(() => ({ tasks: [] }));
    await laptop.sync();
    expect(laptop.state.heldDeletes).toBe(12);
    await phone.sync();
    expect(phone.data.tasks).toHaveLength(12);

    const undo = releaseDeletes(laptop.state, false);
    laptop.state = undo.state;
    laptop.data = applyRecords(laptop.data, undo.changes);
    expect(laptop.data.tasks).toHaveLength(12);
    await laptop.sync();
    expect(pendingCount(laptop.state)).toBe(0);

    laptop.edit(() => ({ tasks: [] }));
    await laptop.sync();
    laptop.state = releaseDeletes(laptop.state, true).state;
    await laptop.sync();
    await phone.sync();
    expect(phone.data.tasks).toEqual([]);
    expect(laptop.state.heldDeletes).toBeUndefined();
  });

  it("only touches projects, tasks and notes", () => {
    const keys = [...recordsOf({ projects: [project], tasks: [task("a")], notes: [note("n", "")] }).keys()];
    expect(keys).toEqual([keyOf("project", "p"), keyOf("task", "a"), keyOf("note", "n")]);
  });
});
