import { extractLinks, findNoteByTitle } from "./domain";
import type { ID, Note } from "./types";

/** Connections between notes: `[[wiki-links]]` and shared tags, plus a small force layout to draw them. */

export interface GraphNode {
  id: ID;
  title: string;
  tags: string[];
  bookmark: boolean;
  degree: number;
}

export interface GraphEdge {
  source: ID;
  target: ID;
  kind: "link" | "tag";
  /** Tags both notes carry, for tag edges. */
  tags: string[];
}

export interface NoteGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

const pairKey = (a: ID, b: ID) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export function buildNoteGraph(notes: Note[], { tags: withTags = true }: { tags?: boolean } = {}): NoteGraph {
  const edges = new Map<string, GraphEdge>();
  for (const note of notes) {
    for (const title of extractLinks(note.body)) {
      const target = findNoteByTitle(notes, title);
      if (!target || target.id === note.id) continue;
      const key = pairKey(note.id, target.id);
      if (!edges.has(key)) edges.set(key, { source: note.id, target: target.id, kind: "link", tags: [] });
    }
  }
  if (withTags) {
    for (let i = 0; i < notes.length; i++) {
      for (let j = i + 1; j < notes.length; j++) {
        const shared = notes[i].tags.filter((tag) => notes[j].tags.includes(tag));
        if (shared.length === 0) continue;
        const key = pairKey(notes[i].id, notes[j].id);
        const existing = edges.get(key);
        if (existing) existing.tags = shared;
        else edges.set(key, { source: notes[i].id, target: notes[j].id, kind: "tag", tags: shared });
      }
    }
  }
  const degree = new Map<ID, number>();
  for (const e of edges.values()) {
    degree.set(e.source, (degree.get(e.source) ?? 0) + 1);
    degree.set(e.target, (degree.get(e.target) ?? 0) + 1);
  }
  return {
    nodes: notes.map((n) => ({ id: n.id, title: n.title, tags: n.tags, bookmark: !!n.url, degree: degree.get(n.id) ?? 0 })),
    edges: [...edges.values()],
  };
}

export function neighborsOf(graph: NoteGraph, id: ID): Set<ID> {
  const out = new Set<ID>();
  for (const e of graph.edges) {
    if (e.source === id) out.add(e.target);
    else if (e.target === id) out.add(e.source);
  }
  return out;
}

export interface Point {
  x: number;
  y: number;
}

/**
 * Deterministic force-directed layout: nodes start on a spiral, repel each other, edges pull linked notes
 * together (links harder than shared tags) and a weak pull keeps unconnected notes near the centre.
 */
export function layoutGraph(graph: NoteGraph, { iterations = 300, size = 600 }: { iterations?: number; size?: number } = {}): Map<ID, Point> {
  const n = graph.nodes.length;
  const pos = graph.nodes.map((_, i) => {
    const angle = i * 2.399963;
    const r = (size / 2.4) * Math.sqrt((i + 0.5) / Math.max(n, 1));
    return { x: Math.cos(angle) * r, y: Math.sin(angle) * r };
  });
  const index = new Map(graph.nodes.map((node, i) => [node.id, i]));
  const links = graph.edges.map((e) => ({ a: index.get(e.source)!, b: index.get(e.target)!, strength: e.kind === "link" ? 0.06 : 0.025 }));
  const ideal = Math.max(60, size / Math.sqrt(Math.max(n, 1)) / 1.4);
  for (let step = 0; step < iterations; step++) {
    const cooling = 1 - step / iterations;
    const force = pos.map(() => ({ x: 0, y: 0 }));
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let dx = pos[i].x - pos[j].x;
        let dy = pos[i].y - pos[j].y;
        let d2 = dx * dx + dy * dy;
        if (d2 < 0.01) {
          dx = 0.1 * (i - j);
          dy = 0.1;
          d2 = dx * dx + dy * dy;
        }
        const push = (ideal * ideal) / d2;
        const d = Math.sqrt(d2);
        force[i].x += (dx / d) * push;
        force[i].y += (dy / d) * push;
        force[j].x -= (dx / d) * push;
        force[j].y -= (dy / d) * push;
      }
    }
    for (const { a, b, strength } of links) {
      const dx = pos[b].x - pos[a].x;
      const dy = pos[b].y - pos[a].y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const pull = (d - ideal) * strength;
      force[a].x += (dx / d) * pull * 10;
      force[a].y += (dy / d) * pull * 10;
      force[b].x -= (dx / d) * pull * 10;
      force[b].y -= (dy / d) * pull * 10;
    }
    for (let i = 0; i < n; i++) {
      force[i].x -= pos[i].x * 0.02;
      force[i].y -= pos[i].y * 0.02;
      const len = Math.sqrt(force[i].x ** 2 + force[i].y ** 2) || 1;
      const max = 12 * cooling + 0.5;
      pos[i].x += (force[i].x / len) * Math.min(len, max);
      pos[i].y += (force[i].y / len) * Math.min(len, max);
    }
  }
  return new Map(graph.nodes.map((node, i) => [node.id, pos[i]]));
}
