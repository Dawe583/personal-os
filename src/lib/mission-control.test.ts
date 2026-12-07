import { describe, expect, it } from "vitest";
import { addDays, dayKey } from "./dates";
import { missionControl } from "./mission-control";
import { emptyData, seedData } from "./seed";
import type { Job, Project, Task } from "./types";

const NOW = new Date("2026-12-01T12:00:00");
const TODAY = dayKey(NOW);

describe("missionControl", () => {
  it("composes a personal project from direct tasks and explicitly linked notes", () => {
    const data = seedData("en", NOW);
    const mission = missionControl(data, TODAY).find((row) => row.key === "project:p-os")!;

    expect(mission.kind).toBe("project");
    expect(mission.tasks.map((task) => task.id).sort()).toEqual(["t1", "t12", "t2", "t3", "t8", "t9"]);
    expect(mission.metrics).toMatchObject({ taskTotal: 6, taskOpen: 3, taskDone: 3, taskDoing: 1, progress: 0.5 });
    expect(mission.nextTask?.id).toBe("t1");
    expect(mission.jobs).toEqual([]);
  });

  it("keeps notes with project-prefixed wiki titles in the project mission", () => {
    const data = seedData("en", NOW);
    const mission = missionControl(data, TODAY).find((row) => row.key === "project:p-portal")!;

    expect(mission.notes.map((note) => note.id)).toEqual(["n3", "n4"]);
  });

  it("groups client jobs, offers, invoices, time, expenses and contracts without mixing currencies", () => {
    const data = seedData("en", NOW);
    data.invoices.push({ id: "inv-usd", number: "2026100", client: "Studio Nova s.r.o.", issued: TODAY, due: addDays(TODAY, 14), amount: 900, currency: "USD", createdAt: NOW.toISOString(), updatedAt: NOW.toISOString() });
    const mission = missionControl(data, TODAY).find((row) => row.key === "client:Studio Nova s.r.o.")!;

    expect(mission.jobs.map((job) => job.id)).toEqual(["job-demo"]);
    expect(mission.invoices).toHaveLength(4);
    expect(mission.timeEntries.map((entry) => entry.id)).toEqual(["time-demo-1", "time-demo-2", "time-demo-3", "time-demo-4", "time-demo-5"]);
    expect(mission.expenses.map((expense) => expense.id)).toEqual(["exp-demo-3", "exp-demo-4"]);
    expect(mission.contracts.map((contract) => contract.id)).toEqual(["ctr-demo-1"]);
    expect(mission.metrics.trackedMinutes).toBe(720);
    expect(mission.metrics.unbilledMinutes).toBe(300);
    expect(mission.money).toEqual([
      { currency: "CZK", pipelineMinor: 0, outstandingMinor: 0, unbilledMinor: 600000 },
      { currency: "USD", pipelineMinor: 0, outstandingMinor: 90000, unbilledMinor: 0 },
    ]);
  });

  it("surfaces job risk, scope decisions and contract obligations as ordered attention", () => {
    const data = seedData("en", NOW);
    const mission = missionControl(data, TODAY).find((row) => row.key === "client:Studio Nova s.r.o.")!;

    expect(mission.attention.map((item) => item.kind)).toEqual(["jobRisk", "pendingChange", "contractObligation", "contractObligation"]);
    expect(mission.attention[0]).toMatchObject({ severity: "high", title: "Studio Nova website", href: `/jobs?job=${encodeURIComponent("job-demo")}` });
  });

  it("creates a pipeline-only client mission for an open offer", () => {
    const data = seedData("en", NOW);
    const mission = missionControl(data, TODAY).find((row) => row.key === "client:Pekárna U Mostu")!;

    expect(mission.jobs).toEqual([]);
    expect(mission.offers.map((offer) => offer.id)).toEqual(["offer-demo"]);
    expect(mission.money).toEqual([{ currency: "CZK", pipelineMinor: 4590000, outstandingMinor: 1250000, unbilledMinor: 0 }]);
  });

  it("keeps expired offer value out of pipeline while preserving follow-up attention", () => {
    const data = seedData("en", NOW);
    const offer = data.offers.find((row) => row.id === "offer-demo")!;
    offer.status = "sent";
    offer.sentAt = NOW.toISOString();
    offer.validUntil = addDays(TODAY, -1);
    const mission = missionControl(data, TODAY).find((row) => row.key === "client:Pekárna U Mostu")!;

    expect(mission.money.find((row) => row.currency === "CZK")?.pipelineMinor).toBe(0);
    expect(mission.attention.some((item) => item.kind === "offerExpiry" && item.severity === "high")).toBe(true);
  });

  it("includes invoice-only clients and keeps distinct folded client names separate", () => {
    const data = emptyData();
    data.invoices.push(
      { id: "i1", number: "1", client: "Cafe One", issued: TODAY, due: TODAY, amount: 10, currency: "CZK", createdAt: NOW.toISOString(), updatedAt: NOW.toISOString() },
      { id: "i2", number: "2", client: "Café One", issued: TODAY, due: TODAY, amount: 20, currency: "CZK", createdAt: NOW.toISOString(), updatedAt: NOW.toISOString() },
    );

    const missions = missionControl(data, TODAY);
    expect(missions.map((mission) => mission.key).sort()).toEqual(["client:Cafe One", "client:Café One"]);
    expect(missions[0]?.attention[0]?.kind).toBe("invoiceDue");
  });

  it("keeps a completed client visible while scope decisions remain", () => {
    const data = emptyData();
    data.jobs.push({ id: "job", title: "Finished", client: "Decision client", currency: "CZK", status: "completed", baselinePriceMinor: 100000, baselineMinutes: 60, baselineScope: "Done", baselineDirectCostMinor: 0, directCostMinor: 0, work: [], changes: [{ id: "change", title: "Extra page", priceMinor: 10000, minutes: 60, delayDays: 0, status: "proposed" }], createdAt: NOW.toISOString(), updatedAt: NOW.toISOString() });

    const mission = missionControl(data, TODAY).find((row) => row.key === "client:Decision client");
    expect(mission?.attention.map((item) => item.kind)).toEqual(["pendingChange"]);
  });

  it("omits archived projects and dormant fully settled clients", () => {
    const data = emptyData();
    const archived: Project = { id: "p-old", name: "Old", color: "#000", archived: true, createdAt: NOW.toISOString() };
    const doneTask: Task = { id: "task", title: "Done", status: "done", priority: 0, createdAt: NOW.toISOString(), completedAt: NOW.toISOString(), order: 0 };
    const completed: Job = { id: "job", title: "Finished", client: "Settled client", currency: "CZK", status: "completed", baselinePriceMinor: 100000, baselineMinutes: 60, baselineScope: "Done", baselineDirectCostMinor: 0, directCostMinor: 0, work: [], changes: [], createdAt: NOW.toISOString(), updatedAt: NOW.toISOString() };
    data.projects.push(archived);
    data.tasks.push(doneTask);
    data.jobs.push(completed);

    expect(missionControl(data, TODAY)).toEqual([]);
  });
});
