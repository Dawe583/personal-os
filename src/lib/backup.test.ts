import { describe, expect, it, vi } from "vitest";
import { BackupParseError, backupFileName, createBackup, parseBackup, summarizeBackup } from "./backup";
import { DEFAULT_SETTINGS, emptyData, seedData } from "./seed";
import type { FinanceBackup } from "./backup";
import { readFinanceBackup, restoreFinanceBackup } from "@/features/finance/portfolioState";
import { readFocusHistory, restoreFocusHistory, useFocus } from "@/features/focus/state";

vi.hoisted(() => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  });
});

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

describe("finance backups", () => {
  const finance: FinanceBackup = {
    positions: [{ id: "p", symbol: "AAPL", quantity: 2, avgCost: 100 }],
    alerts: [{ id: "a", symbol: "AAPL", direction: "above", target: 120, createdAt: 1000, triggeredAt: 2000, triggeredPrice: 125 }],
    customTickers: [{ id: "AMD", name: "AMD", assetClass: "stock", currency: "USD", unit: "share", custom: true, exchange: "NASDAQ" }],
  };

  it("round-trips and restores v2 finance and previews its counts", () => {
    const backup = { app: "personal-os", version: 2, data: emptyData(), finance };
    const parsed = parseBackup(JSON.stringify(backup));
    expect(parsed.finance).toEqual(finance);
    expect(summarizeBackup(parsed.data, parsed.finance)).toMatchObject({ positions: 1, alerts: 1, customTickers: 1 });
    restoreFinanceBackup(parsed.finance);
    expect(readFinanceBackup()).toEqual(finance);
  });

  it("leaves finance untouched when restoring v1 or a bare workspace", () => {
    restoreFinanceBackup(finance);
    for (const raw of [{ app: "personal-os", version: 1, data: emptyData() }, emptyData()]) {
      const parsed = parseBackup(JSON.stringify(raw));
      expect(parsed.finance).toBeUndefined();
      expect(parsed.data).toEqual(emptyData());
      restoreFinanceBackup(parsed.finance);
      expect(readFinanceBackup()).toEqual(finance);
    }
  });

  it("restores explicitly empty finance arrays", () => {
    const empty = { positions: [], alerts: [], customTickers: [] };
    restoreFinanceBackup(parseBackup(JSON.stringify(createBackup(emptyData(), NOW, empty))).finance);
    expect(readFinanceBackup()).toEqual(empty);
  });

  it.each([
    null,
    { ...finance, positions: {} },
    { ...finance, positions: [{ ...finance.positions[0], quantity: -1 }] },
    { ...finance, positions: [finance.positions[0], finance.positions[0]] },
    { ...finance, positions: [{ ...finance.positions[0], symbol: "bad symbol!" }] },
    { ...finance, alerts: [{ ...finance.alerts[0], direction: "up" }] },
    { ...finance, alerts: [{ ...finance.alerts[0], createdAt: "yesterday" }] },
    { ...finance, alerts: [{ ...finance.alerts[0], triggeredAt: null }] },
    { ...finance, alerts: [{ ...finance.alerts[0], target: null }] },
    { ...finance, customTickers: [{ ...finance.customTickers[0], assetClass: "bond" }] },
    { ...finance, customTickers: [finance.customTickers[0], finance.customTickers[0]] },
    { ...finance, customTickers: [{ ...finance.customTickers[0], id: "AAPL" }] },
    { ...finance, customTickers: [{ ...finance.customTickers[0], currency: "EUR" }] },
  ])("rejects malformed finance without changing stored data: %j", (invalid) => {
    const before = readFinanceBackup();
    expect(() => parseBackup(JSON.stringify({ ...createBackup(emptyData(), NOW), finance: invalid }))).toThrow(BackupParseError);
    expect(readFinanceBackup()).toEqual(before);
  });
});

describe("focus backups", () => {
  const focus = { log: { "2026-11-18": { sessions: 1, minutes: 25 }, "2026-11-19": { sessions: 2, minutes: 50 } } };

  it("round-trips calendar preference and Focus history, without backing up the live timer", () => {
    const data = emptyData();
    data.settings = { ...data.settings, tasksView: "calendar" };
    const backup = createBackup(data, NOW, undefined, focus);
    expect(backup.version).toBe(3);
    const parsed = parseBackup(JSON.stringify(backup));
    expect(parsed.data.settings.tasksView).toBe("calendar");
    expect(parsed.focus).toEqual(focus);
    expect(summarizeBackup(parsed.data, parsed.finance, parsed.focus)).toMatchObject({ focusDays: 2, focusSessions: 3 });
    useFocus.setState({ status: "paused", remainingMs: 1000, taskId: "task" });
    restoreFocusHistory(parsed.focus);
    expect(readFocusHistory()).toEqual(focus);
    expect(useFocus.getState()).toMatchObject({ status: "paused", remainingMs: 1000, taskId: "task" });
  });

  it("preserves local history with v1, v2, and bare workspace backups but restores explicitly empty history", () => {
    restoreFocusHistory(focus);
    for (const raw of [{ app: "personal-os", version: 1, data: emptyData() }, { app: "personal-os", version: 2, data: emptyData() }, emptyData()]) {
      const parsed = parseBackup(JSON.stringify(raw));
      expect(parsed.focus).toBeUndefined();
      restoreFocusHistory(parsed.focus);
      expect(readFocusHistory()).toEqual(focus);
    }
    restoreFocusHistory(parseBackup(JSON.stringify(createBackup(emptyData(), NOW))).focus);
    expect(readFocusHistory()).toEqual({ log: {} });
  });

  it.each([
    [null, "focus.log"],
    [{ log: [] }, "focus.log"],
    [{ log: { "2026-02-30": { sessions: 1, minutes: 25 } } }, "focus.log.2026-02-30"],
    [{ log: { "2026-11-19": { sessions: 1.5, minutes: 25 } } }, "focus.log.2026-11-19.sessions"],
    [{ log: { "2026-11-19": { sessions: 1, minutes: -25 } } }, "focus.log.2026-11-19.minutes"],
  ])("rejects malformed Focus data: %j", (invalid, path) => {
    expect(reason(JSON.stringify({ ...createBackup(emptyData(), NOW), focus: invalid }))).toEqual(["shape", path]);
  });
});
