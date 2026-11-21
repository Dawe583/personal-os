import { describe, expect, it } from "vitest";
import { mergeRecord } from "./merge";

describe("mergeRecord", () => {
  it("drops a task time when the merged task has no due day", () => {
    const base = { title: "Dentist", status: "todo", due: "2026-02-02" };
    const local = { title: "Dentist", status: "todo" };
    const remote = { ...base, time: "14:00" };
    expect(mergeRecord("task", base, local, remote)).toEqual({ merged: { title: "Dentist", status: "todo" } });
    expect(mergeRecord("task", base, { ...base, due: "2026-02-03" }, remote)).toEqual({ merged: { ...remote, due: "2026-02-03" } });
  });
});
