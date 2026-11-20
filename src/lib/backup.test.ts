import { describe, expect, it } from "vitest";
import { BackupParseError, backupFileName, createBackup, parseBackup, summarizeBackup } from "./backup";
import { DEFAULT_SETTINGS, emptyData, seedData } from "./seed";

const NOW = new Date(2026, 10, 19, 10);
const reason = (text: string) => {
  try {
    parseBackup(text);
  } catch (e) {
    return e instanceof BackupParseError ? [e.reason, e.path] : ["other"];
  }
  return ["ok"];
};

describe("backup", () => {
  const data = seedData("en", NOW);

  it("round-trips the whole workspace", () => {
    const backup = createBackup(data, NOW);
    const parsed = parseBackup(JSON.stringify(backup));
    expect(parsed.data).toEqual(data);
    expect(parsed.exportedAt).toBe(NOW.toISOString());
    expect(backupFileName(NOW)).toBe("personal-os-backup-2026-11-19.json");
  });

  it("summarizes notes and bookmarks separately", () => {
    const s = summarizeBackup(data);
    expect(s.notes + s.bookmarks).toBe(data.notes.length);
    expect(s.bookmarks).toBe(data.notes.filter((n) => n.url).length);
    expect(s.tasks).toBe(data.tasks.length);
  });

  it("accepts a bare workspace and fills missing settings and chat", () => {
    const bare: Record<string, unknown> = { ...emptyData(), settings: { locale: "cs" } };
    delete bare.chat;
    const parsed = parseBackup(JSON.stringify(bare));
    expect(parsed.data.settings).toEqual({ ...DEFAULT_SETTINGS, locale: "cs" });
    expect(parsed.data.chat).toEqual([]);
  });

  it("rejects files that are not valid backups, naming the problem", () => {
    expect(reason("{nope")).toEqual(["json", undefined]);
    expect(reason(JSON.stringify({ app: "other", version: 1, data: emptyData() }))[0]).toBe("app");
    expect(reason(JSON.stringify({ app: "personal-os", version: 99, data: emptyData() }))[0]).toBe("version");
    expect(reason(JSON.stringify({ ...emptyData(), tasks: undefined }))).toEqual(["shape", "tasks"]);
    const badTask = { ...data, tasks: [{ ...data.tasks[0], status: "maybe" }] };
    expect(reason(JSON.stringify(badTask))).toEqual(["shape", "tasks[0].status"]);
    const dupe = { ...data, notes: [data.notes[0], data.notes[0]] };
    expect(reason(JSON.stringify(dupe))).toEqual(["shape", "notes[1].id"]);
    expect(reason(JSON.stringify({ ...emptyData(), settings: { theme: "neon" } }))).toEqual(["shape", "settings.theme"]);
    expect(reason("[]")[0]).toBe("shape");
  });

  it("moves tasks of a missing project back to the inbox", () => {
    const orphan = { ...data, projects: [] };
    expect(parseBackup(JSON.stringify(orphan)).data.tasks.every((t) => !t.projectId)).toBe(true);
  });
});
