import { describe, expect, it } from "vitest";
import { buildContext, dailyBrief, detectIntent, localReply, parseTaskText, triageTasks } from "./assistant";
import { createTask } from "./domain";
import { emptyData, seedData } from "./seed";
import { cs } from "./locales/cs";
import { en } from "./locales/en";

const TODAY = "2026-11-19";
const NOW = new Date(2026, 10, 19, 10);

describe("finance assistant", () => {
  const finance = {
    positions: [{ id: "p", symbol: "AAPL", quantity: 2, avgCost: 100 }, { id: "q", symbol: "AMD", quantity: 1, avgCost: 10 }],
    alerts: [
      { id: "a", symbol: "AAPL", direction: "above" as const, target: 110, createdAt: 1000, triggeredAt: 2000, triggeredPrice: 120 },
      { id: "b", symbol: "AMD", direction: "below" as const, target: 5, createdAt: 1000, triggeredAt: null, triggeredPrice: null },
    ],
    customTickers: [],
  };
  it.each(["portfolio", "finance", "portfolio summary", "shrnutí portfolia", "PORTFOLIO SUMMARY"])("matches %s", (prompt) => {
    expect(detectIntent(prompt)).toEqual({ intent: "finance", arg: "" });
  });
  it("includes triggered alerts in both local daily briefings only when present", () => {
    for (const locale of ["en", "cs"] as const) {
      const reply = localReply("summary", { ...emptyData(), finance }, TODAY, locale).content;
      expect(reply).toContain("AAPL ≥ 110 (120)");
      expect(reply).not.toContain("AMD ≤");
      expect(dailyBrief({ ...emptyData(), finance: { ...finance, alerts: [] } }, TODAY, locale).points.join(" ")).not.toMatch(/alert/i);
    }
  });
  it("uses the portfolio calculation and labels partial price coverage", () => {
    const data = { ...emptyData(), finance, quotes: { AAPL: { price: 120, currency: "USD" } } };
    const enReply = localReply("finance", data, TODAY, "en").content;
    expect(enReply).toContain("Positions: 2");
    expect(enReply).toContain("Value: 240 USD · P&L: 40 USD");
    expect(enReply).toContain("Priced positions: 1/2");
    expect(enReply).toContain("Active alerts: 1 · Triggered alerts: 1");
    const csReply = localReply("shrnutí portfolia", data, TODAY, "cs").content;
    expect(csReply).toContain("Hodnota: 240 USD · Zisk/ztráta: 40 USD");
    expect(csReply).toContain("Aktivní alerty: 1 · Spuštěné alerty: 1");
  });
  it("reports unavailable prices rather than inventing a value when offline or empty", () => {
    expect(localReply("finance", { ...emptyData(), finance }, TODAY, "en").content).toContain("prices unavailable");
    const reply = localReply("finance", emptyData(), TODAY, "en").content;
    expect(reply).toContain("Positions: 0");
    expect(reply).toContain("Active alerts: 0 · Triggered alerts: 0");
    expect(localReply("finance", emptyData(), TODAY, "cs").content).toContain("ceny nejsou dostupné");
  });
});

describe("intent detection", () => {
  it.each([
    ["přidej úkol zaplatit nájem zítra", "add_task", "zaplatit nájem zítra"],
    ["pridej ukol: koupit mléko", "add_task", "koupit mléko"],
    ["add task call the bank", "add_task", "call the bank"],
    ["poznámka Nápad na dárek", "add_note", "Nápad na dárek"],
    ["note: gift idea", "add_note", "gift idea"],
    ["Rozlož projekt Stěhování", "breakdown", "Stěhování"],
    ["break down project Moving house", "breakdown", "Moving house"],
    ["Roztřiď mi inbox a poznámky", "triage", ""],
    ["Týdenní review", "week", ""],
    ["Shrň mi dnešek", "summary", ""],
    ["Summarise my day", "summary", ""],
    ["what is the meaning of life", "help", ""],
  ])("%s → %s", (prompt, intent, arg) => {
    expect(detectIntent(prompt)).toEqual({ intent, arg });
  });

  it("routes every built-in quick prompt to a real intent in both languages", () => {
    for (const dict of [cs, en]) {
      expect(detectIntent(dict["assistant.prompt.summary.text"]).intent).toBe("summary");
      expect(detectIntent(dict["assistant.prompt.triage.text"]).intent).toBe("triage");
      expect(detectIntent(dict["assistant.prompt.week.text"]).intent).toBe("week");
      expect(detectIntent(`${dict["assistant.prompt.breakdown.text"]}X`)).toEqual({ intent: "breakdown", arg: "X" });
    }
  });
});

describe("task text parsing", () => {
  it("pulls out due date and priority", () => {
    expect(parseTaskText("zaplatit nájem zítra !!", TODAY)).toEqual({ title: "zaplatit nájem", due: "2026-11-20", priority: 2 });
    expect(parseTaskText("call the bank today", TODAY)).toEqual({ title: "call the bank", due: TODAY, priority: 0 });
    expect(parseTaskText("plan trip next week !!!", TODAY)).toEqual({ title: "plan trip", due: "2026-11-26", priority: 3 });
    expect(parseTaskText("just a task", TODAY)).toEqual({ title: "just a task", due: undefined, priority: 0 });
  });
});

describe("local replies", () => {
  const data = seedData("en", NOW);

  it("reports only today's completed focus sessions in both languages", () => {
    const focus = { log: { "2026-11-18": { sessions: 7, minutes: 175 }, [TODAY]: { sessions: 2, minutes: 50 } } };
    expect(localReply("Summarise my day", { ...data, focus }, TODAY, "en").content).toContain("Completed focus sessions today: 2.");
    expect(localReply("Shrň mi dnešek", { ...data, focus }, TODAY, "cs").content).toContain("Dnes dokončené bloky soustředění: 2.");
    expect(localReply("Summarise my day", { ...data, focus }, "2026-11-20", "en").content).toContain("Completed focus sessions today: 0.");
  });

  it("never proposes changes for read-only questions", () => {
    expect(localReply("Summarise my day", data, TODAY, "en").actions).toBeUndefined();
    expect(localReply("triage", data, TODAY, "en").actions).toBeUndefined();
    expect(localReply("something else entirely", data, TODAY, "en").actions).toBeUndefined();
  });

  it("proposes a task instead of creating it", () => {
    const reply = localReply("add task buy milk tomorrow !", data, TODAY, "en");
    expect(reply.actions).toEqual([{ type: "add_task", title: "buy milk", due: "2026-11-20", priority: 1 }]);
    expect(localReply("add task", data, TODAY, "en").actions).toBeUndefined();
  });

  it("breaks a known project down by its real name", () => {
    const reply = localReply("break down project client", data, TODAY, "en");
    expect(reply.actions).toHaveLength(4);
    expect(reply.actions!.every((a) => a.type === "add_task" && a.title!.includes("Client portal"))).toBe(true);
    const project = data.projects.find((p) => p.name === "Client portal")!;
    expect(reply.actions!.every((a) => a.projectId === project.id)).toBe(true);
    expect(reply.actions!.map((a) => createTask([], { title: a.title!, projectId: a.projectId }, NOW)).every((t) => t.projectId === project.id)).toBe(true);
    expect(reply.content).not.toContain("edit the steps");
    expect(localReply("break down", data, TODAY, "en").actions).toBeUndefined();
  });

  it("keeps unmatched breakdowns unassigned and supports an empty workspace", () => {
    for (const workspace of [data, emptyData()]) {
      const reply = localReply("break down project Unmatched name", workspace, TODAY, "en");
      expect(reply.actions).toHaveLength(4);
      expect(reply.actions!.every((a) => a.projectId === undefined)).toBe(true);
    }
    const reply = localReply("Rozlož projekt Stěhování", emptyData(), TODAY, "cs");
    expect(reply.content).not.toContain("uprav");
  });

  it("summarises the sample day with the overdue task and suggested order", () => {
    const { content } = localReply("summary", data, TODAY, "en");
    expect(content).toContain("Pay the insurance");
    expect(content).toContain("Suggested order");
  });

  it("offers the weekly review as a note to save", () => {
    const reply = localReply("weekly review", data, TODAY, "en");
    expect(reply.content).toContain("Tasks completed: **9**");
    expect(reply.actions).toEqual([expect.objectContaining({ type: "add_note", title: `Weekly review ${TODAY}` })]);
  });

  it("answers in Czech with correct plural forms", () => {
    const brief = dailyBrief(seedData("cs", NOW), TODAY, "cs");
    expect(brief.headline).toContain("Zbývá 2 priority");
    expect(brief.points.join(" ")).toContain("1 úkol je po termínu");
  });

  it("handles an empty workspace", () => {
    const empty = emptyData();
    expect(dailyBrief(empty, TODAY, "en").headline).toBe("Everything is done. Today is clear.");
    expect(localReply("triage", empty, TODAY, "en").content).toContain("Nothing to triage");
    expect(() => localReply("weekly review", empty, TODAY, "cs")).not.toThrow();
  });

  it("reports due-today work even if all due tasks are already priorities", () => {
    const empty = emptyData();
    const task = createTask([], { title: "Buy milk", due: TODAY, focus: TODAY }, NOW);
    const workspace = { ...empty, tasks: [task] };
    expect(dailyBrief(workspace, TODAY, "en").points).toEqual(["1 task due today."]);
    expect(dailyBrief(workspace, TODAY, "cs").points).toEqual(["Dnes má termín 1 úkol."]);
  });
});

describe("model context", () => {
  it("contains open tasks only and no note bodies", () => {
    const data = seedData("en", NOW);
    const context = JSON.parse(buildContext(data, TODAY));
    expect(context.today).toBe(TODAY);
    expect(context.tasks.some((t: { status: string }) => t.status === "done")).toBe(false);
    expect(context.tasks.find((t: { title: string }) => t.title === "Pay the insurance").project).toBe("Home");
    expect(JSON.stringify(context)).not.toContain("second brain");
  });
});

describe("translations", () => {
  it("has a Czech string for every key with the same placeholders", () => {
    const vars = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      expect(cs[key], key).toBeTruthy();
      expect(vars(cs[key]), key).toBe(vars(en[key]));
    }
  });
});

describe("inbox triage", () => {
  const task = (title: string, extra: Partial<Parameters<typeof createTask>[1]> = {}) => createTask([], { title, ...extra }, NOW);

  it("lists undated and overdue inbox tasks, and overdue project tasks separately", () => {
    const data = {
      ...emptyData(),
      projects: [{ id: "p1", name: "Launch", color: "#000", createdAt: NOW.toISOString() }],
      tasks: [
        task("Undated inbox"),
        task("Overdue inbox", { due: "2026-11-10" }),
        task("Later inbox", { due: "2026-12-01" }),
        task("Overdue project", { due: "2026-11-15", projectId: "p1" }),
        task("Undated project", { projectId: "p1" }),
      ],
    };
    const { inbox, overdueInProjects } = triageTasks(data.tasks, TODAY);
    expect(inbox.map((t) => t.title)).toEqual(["Overdue inbox", "Undated inbox"]);
    expect(overdueInProjects.map((t) => t.title)).toEqual(["Overdue project"]);

    const content = localReply("triage", data, TODAY, "en").content;
    expect(content).toContain("**Inbox: undated or overdue (2)**");
    expect(content).toContain("- Overdue inbox · overdue since 2026-11-10");
    expect(content).toContain("- Undated inbox · no date");
    expect(content).toContain("**Overdue in projects (1)**");
    expect(content).not.toContain("Later inbox");
    expect(content).not.toContain("Undated project");
    expect(dailyBrief(data, TODAY, "en").points.join(" ")).toContain("2 inbox tasks need triage");
  });
});
