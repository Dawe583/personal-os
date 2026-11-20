import { describe, expect, it } from "vitest";
import { buildNoteGraph, layoutGraph, neighborsOf } from "./graph";
import type { Note } from "./types";

const note = (id: string, title: string, body = "", tags: string[] = []): Note => ({ id, title, body, tags, createdAt: "2026-11-19T10:00:00.000Z", updatedAt: "2026-11-19T10:00:00.000Z" });

describe("note graph", () => {
  const notes = [
    note("a", "Alpha", "See [[Beta]] and [[beta]] and [[Missing]] and [[Alpha]]", ["work"]),
    note("b", "Beta", "Back to [[Alpha]]", ["work", "ideas"]),
    note("c", "Gamma", "", ["ideas"]),
    note("d", "Delta"),
  ];

  it("joins wiki links once per pair and adds shared-tag edges", () => {
    const g = buildNoteGraph(notes);
    expect(g.edges).toEqual([
      { source: "a", target: "b", kind: "link", tags: ["work"] },
      { source: "b", target: "c", kind: "tag", tags: ["ideas"] },
    ]);
    expect(g.nodes.find((n) => n.id === "b")?.degree).toBe(2);
    expect(g.nodes.find((n) => n.id === "d")?.degree).toBe(0);
    expect([...neighborsOf(g, "b")].sort()).toEqual(["a", "c"]);
    expect(buildNoteGraph(notes, { tags: false }).edges).toHaveLength(1);
  });

  it("lays out deterministically with finite, separated positions", () => {
    const g = buildNoteGraph(notes);
    const first = layoutGraph(g);
    expect(layoutGraph(g)).toEqual(first);
    const pts = [...first.values()];
    expect(pts.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) expect(Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y)).toBeGreaterThan(20);
  });
});
