import { describe, expect, it, vi } from "vitest";
import { BACKUP_VERSION, BackupParseError, backupFileName, createBackup, parseBackup, summarizeBackup } from "./backup";
import { dayKey } from "./dates";
import { createTask } from "./domain";
import { DEFAULT_SETTINGS, emptyData, seedData } from "./seed";
import type { FinanceBackup } from "./backup";
import { readFinanceBackup } from "@/features/finance/portfolioState";
import type { PortfolioTrade } from "@/features/finance/ledger";
import { FOCUS_KEY, readFocusHistory, useFocus } from "@/features/focus/state";
import { restoreDeviceBackup } from "./backup-device";

const { duringWrite } = vi.hoisted(() => ({ duringWrite: vi.fn() }));
vi.mock("./store", () => ({
  replaceSavedWorkspace: vi.fn(async (_data, stage) => {
    stage();
    await duringWrite();
    return true;
  }),
}));

vi.hoisted(() => {
  const values = new Map<string, string>();
  const localStorage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  };
  vi.stubGlobal("localStorage", localStorage);
  vi.stubGlobal("window", { localStorage });
});

const NOW = new Date(2026, 10, 19, 10);

it("restores a Radar follow-up with a local source and rejects an external URL", () => {
  const data = emptyData();
  const radarSource = { id: "invoice:demo@2026-11-19", href: "/invoices?invoice=demo" };
  data.tasks = [createTask([], { title: "Follow up", due: "2026-11-19", time: "10:00", radarSource })];
  const restore = () => parseBackup(JSON.stringify(createBackup(data, NOW))).data;
  expect(restore().tasks[0].radarSource).toEqual(radarSource);
  data.tasks[0].radarSource = { ...radarSource, href: "//example.com/invoices?invoice=demo" };
  expect(restore).toThrow(BackupParseError);
});

it("round-trips confirmed bank payments while keeping the date on an orphaned link", () => {
  const data = emptyData();
  const at = NOW.toISOString();
  data.budget.transactions = [{ id: "receipt", date: "2026-11-19", amount: 100, description: "Receipt", bankCurrency: "CZK", bankVariableSymbol: "202601", fromBankCsv: true, createdAt: at }];
  data.invoices = [{ id: "invoice", client: "Acme", number: "2026-01", issued: "2026-11-01", due: "2026-11-15", amount: 100, currency: "CZK", paidOn: "2026-11-19", paymentTransactionId: "receipt", createdAt: at, updatedAt: at }];
  const restore = () => parseBackup(JSON.stringify(createBackup(data, NOW))).data;
  expect(restore().invoices).toEqual(data.invoices);
  expect(restore().budget.transactions).toEqual(data.budget.transactions);
  data.budget.transactions = [];
  expect(restore().invoices[0]).not.toHaveProperty("paymentTransactionId");
  expect(restore().invoices[0].paidOn).toBe("2026-11-19");
});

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

  it("restores journal pages, one per day, and fills them in for older backups", () => {
    const backup = createBackup(data, NOW);
    const dup = { ...data.diary[0], id: "dup", mood: 1, updatedAt: "2099-01-01T00:00:00.000Z" };
    const parsed = parseBackup(JSON.stringify({ ...backup, data: { ...backup.data, diary: [...backup.data.diary, dup] } }));
    expect(parsed.data.diary).toHaveLength(data.diary.length);
    expect(parsed.data.diary.find((e) => e.date === dup.date)?.id).toBe("dup");
    const old: Partial<typeof backup.data> = { ...backup.data };
    delete old.diary;
    expect(parseBackup(JSON.stringify({ ...backup, version: 6, data: old })).data.diary).toEqual([]);
  });

  it("keeps the later-edited page whatever time zone offset its timestamps use", () => {
    const backup = createBackup(data, NOW);
    const later = { ...data.diary[0], id: "later", updatedAt: "2026-11-20T09:30:00Z" };
    const earlier = { ...data.diary[0], id: "earlier", updatedAt: "2026-11-20T10:00:00+02:00" };
    const diary = [later, earlier];
    expect(parseBackup(JSON.stringify({ ...backup, data: { ...backup.data, diary } })).data.diary.map((e) => e.id)).toEqual(["later"]);
  });

  it("restores health logs, keeps the latest log of a duplicated day and reads older backups without them", () => {
    const backup = createBackup(data, NOW);
    expect(parseBackup(JSON.stringify(backup)).data.health).toEqual(data.health);
    const first = data.health.days[0];
    const dup = { ...first, sleep: 3, updatedAt: "2099-01-01T00:00:00Z" };
    const parsed = parseBackup(JSON.stringify({ ...backup, data: { ...backup.data, health: { ...data.health, days: [...data.health.days, dup] } } }));
    expect(parsed.data.health.days.find((d) => d.date === first.date)?.sleep).toBe(3);
    const old: Record<string, unknown> = { ...backup.data };
    delete old.health;
    expect(parseBackup(JSON.stringify({ ...backup, version: 7, data: old })).data.health.days).toEqual([]);
    const bad = { ...data.health, days: [{ ...first, sleep: 30 }] };
    expect(() => parseBackup(JSON.stringify({ ...backup, data: { ...backup.data, health: bad } }))).toThrow();
  });

  it("restores books, articles and flashcards, reads older backups without them and rejects broken cards", () => {
    const backup = createBackup(data, NOW);
    expect(parseBackup(JSON.stringify(backup)).data.learning).toEqual(data.learning);
    expect(summarizeBackup(data).learning).toBe(data.learning.books.length + data.learning.articles.length + data.learning.cards.length);
    const old: Record<string, unknown> = { ...backup.data };
    delete old.learning;
    expect(parseBackup(JSON.stringify({ ...backup, version: 8, data: old })).data.learning.cards).toEqual([]);
    const broken = { ...data.learning, cards: [{ ...data.learning.cards[0], due: "2026-02-30" }] };
    expect(() => parseBackup(JSON.stringify({ ...backup, data: { ...backup.data, learning: broken } }))).toThrow();
    const overRead = { ...data.learning, books: [{ ...data.learning.books[0], page: 9999 }] };
    expect(() => parseBackup(JSON.stringify({ ...backup, data: { ...backup.data, learning: overRead } }))).toThrow();
  });

  it("restores invoices, reads older backups without them and rejects broken dates and amounts", () => {
    const backup = createBackup(data, NOW);
    expect(data.invoices.length).toBeGreaterThan(0);
    expect(parseBackup(JSON.stringify(backup)).data.invoices).toEqual(data.invoices);
    expect(summarizeBackup(data).invoices).toBe(data.invoices.length);
    const old = { ...backup.data } as Record<string, unknown>;
    delete old.invoices;
    expect(parseBackup(JSON.stringify({ ...backup, version: 11, data: old })).data.invoices).toEqual([]);
    const bad = (patch: object) => () => parseBackup(JSON.stringify({ ...backup, data: { ...backup.data, invoices: [{ ...data.invoices[0], ...patch }] } }));
    expect(bad({ due: "2000-01-01" })).toThrow();
    expect(bad({ amount: 0 })).toThrow();
    expect(bad({ paidOn: "2026-13-01" })).toThrow();
    expect(bad({ currency: "Kč" })).toThrow();
    const items = [{ id: "l1", title: "Design", quantity: 2, unit: "h", unitPrice: 500 }, { id: "l2", title: "Sleva", quantity: 1, unitPrice: -100 }];
    const recurring = { contractId: "c1", period: "2026-11-01" };
    const rich = { ...data.invoices[0], items, recurring };
    expect(parseBackup(JSON.stringify({ ...backup, data: { ...backup.data, invoices: [{ ...rich, extra: 1 }] } })).data.invoices).toEqual([rich]);
    expect(bad({ items: [{ ...items[0], quantity: 0 }] })).toThrow();
    expect(bad({ items: [{ ...items[0], title: "" }] })).toThrow();
    expect(bad({ recurring: { contractId: "c1", period: "2026-02-30" } })).toThrow();
  });

  it("restores documents, reads older backups without them and rejects broken dates and costs", () => {
    const backup = createBackup(data, NOW);
    expect(data.documents.length).toBeGreaterThan(0);
    expect(parseBackup(JSON.stringify(backup)).data.documents).toEqual(data.documents);
    expect(summarizeBackup(data).documents).toBe(data.documents.length);
    const old = { ...backup.data } as Record<string, unknown>;
    delete old.documents;
    expect(parseBackup(JSON.stringify({ ...backup, version: 10, data: old })).data.documents).toEqual([]);
    const bad = (patch: object) => () => parseBackup(JSON.stringify({ ...backup, data: { ...backup.data, documents: [{ ...data.documents[0], ...patch }] } }));
    expect(bad({ expires: "2026-02-30" })).toThrow();
    expect(bad({ kind: "boat" })).toThrow();
    expect(bad({ amount: 100, currency: "czk" })).toThrow();
    expect(bad({ amount: undefined, currency: "CZK" })).toThrow();
    expect(bad({ notice: -1 })).toThrow();
  });

  it("restores document scans as metadata only and reads older backups without them", () => {
    const files = [{ blobKey: "blob-1", mime: "application/pdf", name: "policy.pdf" }, { blobKey: "blob-2", mime: "image/jpeg", name: "photo.jpg" }];
    const withScans = { ...data, documents: data.documents.map((d, i) => (i === 0 ? { ...d, files } : d)) };
    const backup = createBackup(withScans, NOW);
    expect(backup.version).toBe(BACKUP_VERSION);
    expect(parseBackup(JSON.stringify(backup)).data.documents[0].files).toEqual(files);
    expect(JSON.stringify(backup)).not.toContain("base64");
    const old = parseBackup(JSON.stringify({ ...backup, version: 30, data: { ...backup.data, documents: data.documents } }));
    expect(old.data.documents.every((d) => d.files === undefined)).toBe(true);
    const bad = (patch: object) => () => parseBackup(JSON.stringify({ ...backup, data: { ...backup.data, documents: [{ ...data.documents[0], files: [{ blobKey: "blob-1", mime: "application/pdf", name: "policy.pdf", ...patch }] }] } }));
    expect(bad({ blobKey: "" })).toThrow();
    expect(bad({ name: "" })).toThrow();
    expect(() => parseBackup(JSON.stringify({ ...backup, data: { ...backup.data, documents: [{ ...data.documents[0], files: Array.from({ length: 11 }, (_, i) => ({ blobKey: `blob-${i}`, mime: "application/pdf", name: `${i}.pdf` })) }] } }))).toThrow();
  });

  it("restores contacts, reads older backups without them and rejects broken birthdays and touches", () => {
    const backup = createBackup(data, NOW);
    expect(data.people.length).toBeGreaterThan(0);
    expect(parseBackup(JSON.stringify(backup)).data.people).toEqual(data.people);
    expect(summarizeBackup(data).people).toBe(data.people.length);
    const old: Record<string, unknown> = { ...backup.data };
    delete old.people;
    expect(parseBackup(JSON.stringify({ ...backup, version: 9, data: old })).data.people).toEqual([]);
    const badBirthday = [{ ...data.people[0], birthday: "1995-02-29" }];
    expect(() => parseBackup(JSON.stringify({ ...backup, data: { ...backup.data, people: badBirthday } }))).toThrow();
    const badTouch = [{ ...data.people[0], touches: [{ id: "t", on: "2026-01-01", kind: "fax" }] }];
    expect(() => parseBackup(JSON.stringify({ ...backup, data: { ...backup.data, people: badTouch } }))).toThrow();
  });

  it("rejects a journal page with a mood outside 1 to 5", () => {
    const backup = createBackup(data, NOW);
    const diary = [{ ...data.diary[0], mood: 6 }];
    expect(() => parseBackup(JSON.stringify({ ...backup, data: { ...backup.data, diary } }))).toThrow();
  });

  it("summarizes notes and bookmarks separately", () => {
    const s = summarizeBackup(data);
    expect(s.notes + s.bookmarks).toBe(data.notes.length);
    expect(s.bookmarks).toBe(data.notes.filter((n) => n.url).length);
    expect(s.tasks).toBe(data.tasks.length);
  });

  it("round-trips the navigation layout and rejects a malformed one", () => {
    const nav = { order: ["/jobs", "/"], pinned: ["/"], hidden: ["/omp"], dock: ["/", "/jobs"], spaces: { "/jobs": "money" as const }, folded: ["work" as const] };
    const data = emptyData();
    data.settings = { ...data.settings, nav };
    expect(parseBackup(JSON.stringify(createBackup(data, NOW))).data.settings.nav).toEqual(nav);
    expect(reason(JSON.stringify({ ...emptyData(), settings: { nav: { ...nav, spaces: { "/jobs": "mars" } } } }))).toEqual(["shape", "settings.nav"]);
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
    todayPins: ["AMD", "SPX"],
  };

  it("round-trips and restores v2 finance and previews its counts", async () => {
    const backup = { app: "personal-os", version: 2, data: emptyData(), finance };
    const parsed = parseBackup(JSON.stringify(backup));
    expect(parsed.finance).toEqual(finance);
    expect(summarizeBackup(parsed.data, parsed.finance)).toMatchObject({ positions: 1, alerts: 1, customTickers: 1 });
    expect(await restoreDeviceBackup(parsed)).toBe(true);
    const { positions, trades, ...rest } = readFinanceBackup();
    expect(rest).toEqual({ alerts: finance.alerts, customTickers: finance.customTickers, todayPins: finance.todayPins });
    expect(positions).toEqual([{ id: "pos-AAPL", symbol: "AAPL", quantity: 2, avgCost: 100 }]);
    expect(trades).toMatchObject([{ kind: "buy", symbol: "AAPL", quantity: 2, price: 100, currency: "USD" }]);
    expect(trades?.[0].fxCzk).toBeUndefined();
  });

  it("round-trips the investment ledger", async () => {
    const trades: PortfolioTrade[] = [
      { id: "t1", kind: "buy", symbol: "AAPL", date: "2025-01-02", quantity: 3, price: 100, amount: 0, fee: 1, currency: "USD", fxCzk: 23.5, createdAt: 1 },
      { id: "t2", kind: "sell", symbol: "AAPL", date: "2025-03-02", quantity: 1, price: 130, amount: 0, fee: 1, currency: "USD", fxCzk: 22.9, createdAt: 2 },
      { id: "t3", kind: "dividend", symbol: "AAPL", date: "2025-05-15", quantity: 0, price: 0, amount: 0.5, fee: 0.08, currency: "USD", createdAt: 3, note: "Q2" },
    ];
    const backup = createBackup(emptyData(), NOW, { ...finance, positions: [{ id: "pos-AAPL", symbol: "AAPL", quantity: 2, avgCost: 301 / 3 }], trades });
    const parsed = parseBackup(JSON.stringify(backup));
    expect(parsed.finance?.trades).toEqual(trades);
    expect(summarizeBackup(parsed.data, parsed.finance)).toMatchObject({ trades: 3 });
    expect(await restoreDeviceBackup(parsed)).toBe(true);
    expect(readFinanceBackup().trades).toEqual(trades);
    const [position] = readFinanceBackup().positions;
    expect(position).toMatchObject({ id: "pos-AAPL", symbol: "AAPL", quantity: 2 });
    expect(position.avgCost).toBeCloseTo(301 / 3);
    expect(() => parseBackup(JSON.stringify({ ...backup, finance: { ...backup.finance, trades: [{ ...trades[1], date: "2024-01-01" }] } }))).toThrow(BackupParseError);
    expect(() => parseBackup(JSON.stringify({ ...backup, finance: { ...backup.finance, trades: [{ ...trades[0], fee: -1 }] } }))).toThrow(BackupParseError);
    expect(() => parseBackup(JSON.stringify({ ...backup, finance: { ...backup.finance, trades: [trades[0], trades[0]] } }))).toThrow(BackupParseError);
  });

  it("exports a ledger with a free buy that restores", async () => {
    const gift: PortfolioTrade = { id: "g1", kind: "buy", symbol: "AAPL", date: "2025-01-02", quantity: 1, price: 0, amount: 0, fee: 0, currency: "USD", fxCzk: 23, createdAt: 1 };
    expect(await restoreDeviceBackup(parseBackup(JSON.stringify(createBackup(emptyData(), NOW, { ...finance, positions: [], trades: [gift] }))))).toBe(true);
    const exported = parseBackup(JSON.stringify(createBackup(emptyData(), NOW, readFinanceBackup())));
    expect(exported.finance?.trades).toEqual([gift]);
    expect(exported.finance?.positions).toEqual([]);
  });

  it("leaves finance untouched when restoring v1 or a bare workspace", async () => {
    await restoreDeviceBackup({ ...createBackup(emptyData(), NOW), finance });
    const stored = readFinanceBackup();
    for (const raw of [{ app: "personal-os", version: 1, data: emptyData() }, emptyData()]) {
      const parsed = parseBackup(JSON.stringify(raw));
      expect(parsed.finance).toBeUndefined();
      expect(parsed.data).toEqual(emptyData());
      expect(await restoreDeviceBackup(parsed)).toBe(true);
      expect(readFinanceBackup()).toEqual(stored);
    }
  });

  it("restores explicitly empty finance arrays", async () => {
    const empty = { positions: [], alerts: [], customTickers: [], todayPins: [] };
    expect(await restoreDeviceBackup(parseBackup(JSON.stringify(createBackup(emptyData(), NOW, empty))))).toBe(true);
    expect(readFinanceBackup()).toEqual({ ...empty, trades: [] });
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

  it("adds a session that expires during restore to the imported history", async () => {
    const endsAt = Date.now() - 1000;
    const finishedOn = dayKey(new Date(endsAt));
    useFocus.setState({ mode: "focus", status: "running", endsAt, log: {} });
    duringWrite.mockImplementationOnce(() => {
      expect(useFocus.getState().finish()).toBeNull();
    });
    expect(await restoreDeviceBackup(createBackup(emptyData(), NOW, undefined, focus))).toBe(true);
    expect(readFocusHistory()).toEqual(focus);
    expect(useFocus.getState().finish()).not.toBeNull();
    expect(readFocusHistory().log[finishedOn].sessions).toBe(1 + (focus.log[finishedOn as keyof typeof focus.log]?.sessions ?? 0));
  });

  it("does not confirm restore if a staged record disappears before hydration", async () => {
    duringWrite.mockImplementationOnce(() => localStorage.removeItem(FOCUS_KEY));
    expect(await restoreDeviceBackup(createBackup(emptyData(), NOW, undefined, focus))).toBe(false);
  });

  it("round-trips calendar preference and Focus history, without backing up the live timer", async () => {
    const data = emptyData();
    data.settings = { ...data.settings, tasksView: "calendar" };
    const backup = createBackup(data, NOW, undefined, focus);
    expect(backup.version).toBe(BACKUP_VERSION);
    const parsed = parseBackup(JSON.stringify(backup));
    expect(parsed.data.settings.tasksView).toBe("calendar");
    expect(parsed.focus).toEqual(focus);
    expect(summarizeBackup(parsed.data, parsed.finance, parsed.focus)).toMatchObject({ focusDays: 2, focusSessions: 3 });
    useFocus.setState({ status: "paused", remainingMs: 1000, taskId: "task" });
    expect(await restoreDeviceBackup(parsed)).toBe(true);
    expect(readFocusHistory()).toEqual(focus);
    expect(useFocus.getState()).toMatchObject({ status: "paused", remainingMs: 1000, taskId: "task" });
  });

  it("preserves local history with v1, v2, and bare workspace backups but restores explicitly empty history", async () => {
    useFocus.setState(focus);
    for (const raw of [{ app: "personal-os", version: 1, data: emptyData() }, { app: "personal-os", version: 2, data: emptyData() }, emptyData()]) {
      const parsed = parseBackup(JSON.stringify(raw));
      expect(parsed.focus).toBeUndefined();
      expect(await restoreDeviceBackup(parsed)).toBe(true);
      expect(readFocusHistory()).toEqual(focus);
    }
    expect(await restoreDeviceBackup(parseBackup(JSON.stringify(createBackup(emptyData(), NOW))))).toBe(true);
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

describe("subtasks and repeating tasks in backups", () => {
  const base = { id: "t1", title: "Weekly review", status: "todo", priority: 1, order: 0, createdAt: NOW.toISOString(), due: "2026-11-20" };
  const withTask = (task: Record<string, unknown>, version = 4) => JSON.stringify({ app: "personal-os", version, exportedAt: NOW.toISOString(), data: { ...emptyData(), tasks: [task] } });

  it("round-trips a checklist and a recurrence", () => {
    const data = emptyData();
    data.tasks = [{ ...base, status: "todo", priority: 1, recurrence: "weekly", subtasks: [{ id: "s1", title: "Inbox zero", done: true }, { id: "s2", title: "Plan the week", done: false }] }];
    const backup = createBackup(data, NOW);
    expect(backup.version).toBe(BACKUP_VERSION);
    expect(parseBackup(JSON.stringify(backup)).data).toEqual(data);
  });

  it("round-trips a task time", () => {
    expect(parseBackup(withTask({ ...base, time: "07:45" })).data.tasks[0].time).toBe("07:45");
  });

  it.each([1, 2, 3])("restores version %i tasks, which have neither field", (version) => {
    const [task] = parseBackup(withTask(base, version)).data.tasks;
    expect(task).toEqual(base);
    expect("subtasks" in task).toBe(false);
    expect("recurrence" in task).toBe(false);
  });

  it("restores a bare workspace and the seeded sample unchanged", () => {
    expect(parseBackup(JSON.stringify({ ...emptyData(), tasks: [base] })).data.tasks).toEqual([base]);
    const seed = seedData("cs", NOW);
    expect(parseBackup(JSON.stringify({ app: "personal-os", version: 3, data: seed })).data.tasks).toEqual(seed.tasks);
  });

  it("drops an empty checklist, \"none\" and nulls, and strips unknown subtask fields", () => {
    expect(parseBackup(withTask({ ...base, subtasks: [], recurrence: "none" })).data.tasks).toEqual([base]);
    expect(parseBackup(withTask({ ...base, subtasks: null, recurrence: null })).data.tasks).toEqual([base]);
    const [task] = parseBackup(withTask({ ...base, subtasks: [{ id: "s1", title: "A", done: false, extra: 1 }] })).data.tasks;
    expect(task.subtasks).toEqual([{ id: "s1", title: "A", done: false }]);
  });

  it.each([
    [{ recurrence: "yearly" }, "tasks[0].recurrence"],
    [{ time: "24:00" }, "tasks[0].time"],
    [{ time: "9:00" }, "tasks[0].time"],
    [{ recurrence: 7 }, "tasks[0].recurrence"],
    [{ subtasks: {} }, "tasks[0].subtasks"],
    [{ subtasks: ["Buy milk"] }, "tasks[0].subtasks[0]"],
    [{ subtasks: [{ title: "No id", done: false }] }, "tasks[0].subtasks[0].id"],
    [{ subtasks: [{ id: "s1", title: 3, done: false }] }, "tasks[0].subtasks[0].title"],
    [{ subtasks: [{ id: "s1", title: "A", done: "yes" }] }, "tasks[0].subtasks[0].done"],
    [{ subtasks: [{ id: "s1", title: "A", done: false }, { id: "s1", title: "B", done: false }] }, "tasks[0].subtasks[1].id"],
    [{ subtasks: Array.from({ length: 201 }, (_, i) => ({ id: `s${i}`, title: "A", done: false })) }, "tasks[0].subtasks"],
  ])("rejects malformed task extras: %j", (extra, path) => {
    expect(reason(withTask({ ...base, ...extra }))).toEqual(["shape", path]);
  });
});

describe("budget backups", () => {
  const budgetData = () => {
    const data = emptyData();
    data.budget = {
      currency: "EUR",
      categories: [{ id: "c1", name: "Food", color: "#6fa68c", limit: 400 }, { id: "c2", name: "Salary", color: "#c9a05e", income: true }],
      transactions: [{ id: "t1", date: "2026-11-02", amount: -12.5, description: "Bakery", categoryId: "c1", createdAt: NOW.toISOString() }],
      subscriptions: [{ id: "s1", name: "Music", amount: 10.99, currency: "USD", cycle: "monthly", next: "2026-11-30", categoryId: "c1", url: "https://example.com", createdAt: NOW.toISOString() }],
    };
    return data;
  };

  it("round-trips categories and transactions and counts them", () => {
    const parsed = parseBackup(JSON.stringify(createBackup(budgetData(), NOW)));
    expect(parsed.data.budget).toEqual(budgetData().budget);
    expect(summarizeBackup(parsed.data).transactions).toBe(1);
  });

  it("gives older backups an empty budget and uncategorizes a missing category", () => {
    const old = { ...emptyData(), budget: undefined };
    expect(parseBackup(JSON.stringify({ app: "personal-os", version: 4, exportedAt: NOW.toISOString(), data: old })).data.budget).toEqual(emptyData().budget);
    const data = budgetData();
    data.budget.categories = [];
    const restored = parseBackup(JSON.stringify(createBackup(data, NOW))).data.budget;
    expect(restored.transactions[0].categoryId).toBeUndefined();
    expect(restored.subscriptions[0].categoryId).toBeUndefined();
    const v5 = { ...budgetData().budget, subscriptions: undefined };
    expect(parseBackup(JSON.stringify({ app: "personal-os", version: 5, exportedAt: NOW.toISOString(), data: { ...emptyData(), budget: v5 } })).data.budget.subscriptions).toEqual([]);
  });

  it("still restores an impossible task date while refusing it as a renewal date", () => {
    const data = budgetData();
    data.tasks = [{ ...seedData("en", NOW).tasks[0], due: "2026-02-30" }];
    expect(parseBackup(JSON.stringify(createBackup(data, NOW))).data.tasks[0].due).toBe("2026-02-30");
  });

  it.each(["2026-00-01", "2026-13-01", "2026-01-00", "2026-01-32", "2026-02-29"])("names the invalid renewal field for %s in the import preview", (next) => {
    const data = budgetData();
    data.budget.subscriptions.push({ ...data.budget.subscriptions[0], id: "s2", next });
    expect(reason(JSON.stringify(createBackup(data, NOW)))).toEqual(["shape", "budget.subscriptions[1].next"]);
  });

  it("keeps a valid leap-day renewal in a version 6 backup", () => {
    const data = budgetData();
    data.budget.subscriptions[0].next = "2024-02-29";
    const parsed = parseBackup(JSON.stringify({ app: "personal-os", version: 6, data }));
    expect(parsed.data.budget.subscriptions[0].next).toBe("2024-02-29");
  });

  it.each([
    ["currency", (d: ReturnType<typeof budgetData>) => { d.budget.currency = "euro"; }, "budget.currency"],
    ["amount", (d: ReturnType<typeof budgetData>) => { d.budget.transactions[0].amount = "12" as never; }, "budget.transactions[0].amount"],
    ["date", (d: ReturnType<typeof budgetData>) => { d.budget.transactions[0].date = "2.11.2026"; }, "budget.transactions[0].date"],
    ["limit", (d: ReturnType<typeof budgetData>) => { d.budget.categories[0].limit = -1; }, "budget.categories[0].limit"],
    ["cycle", (d: ReturnType<typeof budgetData>) => { d.budget.subscriptions[0].cycle = "daily" as never; }, "budget.subscriptions[0].cycle"],
    ["charge date", (d: ReturnType<typeof budgetData>) => { d.budget.subscriptions[0].next = "soon"; }, "budget.subscriptions[0].next"],
    ["impossible charge date", (d: ReturnType<typeof budgetData>) => { d.budget.subscriptions[0].next = "2026-02-30"; }, "budget.subscriptions[0].next"],
  ])("rejects a bad %s", (_, spoil, path) => {
    const data = budgetData();
    spoil(data);
    expect(() => parseBackup(JSON.stringify(createBackup(data, NOW)))).toThrow(expect.objectContaining({ path }));
  });
});
