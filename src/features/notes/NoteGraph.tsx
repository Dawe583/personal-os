"use client";

import { CornersIn, Graph, MagnifyingGlassMinus, MagnifyingGlassPlus } from "@phosphor-icons/react";
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Button, Card, CardHeader, EmptyState } from "@/components/ui/primitives";
import { useT } from "@/lib/i18n";
import { buildNoteGraph, layoutGraph, neighborsOf, type Point } from "@/lib/graph";
import type { ID, Note } from "@/lib/types";
import { cn } from "@/lib/utils";

// Wide enough horizontally for a centred 24-character label.
const PAD_X = 110;
const PAD_Y = 50;
const MIN_ZOOM = 0.4;
const MAX_ZOOM = 4;

const radius = (degree: number) => 7 + Math.min(degree, 8) * 1.4;
const shorten = (title: string) => (title.length > 24 ? `${title.slice(0, 23)}…` : title);

type Drag = { kind: "node"; id: ID; startX: number; startY: number; moved: boolean } | { kind: "pan"; startX: number; startY: number; pan: Point };

export function NoteGraph({ notes, selectedId, onOpen }: { notes: Note[]; selectedId: ID | null; onOpen: (id: ID) => void }) {
  const t = useT();
  const svgRef = useRef<SVGSVGElement>(null);
  const [showLinks, setShowLinks] = useState(true);
  const [showTags, setShowTags] = useState(true);
  const [hover, setHover] = useState<ID | null>(null);
  const [moved, setMoved] = useState<Record<ID, Point>>({});
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const drag = useRef<Drag | null>(null);
  const [panning, setPanning] = useState(false);

  // Lay out every connection once so toggling a filter hides lines without moving the notes.
  const full = useMemo(() => buildNoteGraph(notes), [notes]);
  const base = useMemo(() => layoutGraph(full), [full]);
  const edges = full.edges.filter((e) => (e.kind === "link" ? showLinks : showTags));
  const pos = (id: ID) => moved[id] ?? base.get(id) ?? { x: 0, y: 0 };

  const box = useMemo(() => {
    const pts = [...base.values()];
    if (pts.length === 0) return { x: -300, y: -200, w: 600, h: 400 };
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const minX = Math.min(...xs) - PAD_X;
    const minY = Math.min(...ys) - PAD_Y;
    return { x: minX, y: minY, w: Math.max(Math.max(...xs) + PAD_X - minX, 320), h: Math.max(Math.max(...ys) + PAD_Y + 20 - minY, 260) };
  }, [base]);
  const w = box.w / zoom;
  const h = box.h / zoom;
  const viewBox = `${box.x + (box.w - w) / 2 - pan.x} ${box.y + (box.h - h) / 2 - pan.y} ${w} ${h}`;

  const active = hover ?? selectedId;
  const near = active ? neighborsOf({ nodes: full.nodes, edges }, active) : null;
  const dim = (id: ID) => near !== null && id !== active && !near.has(id);

  const toSvg = (clientX: number, clientY: number): Point => {
    const svg = svgRef.current;
    const m = svg?.getScreenCTM();
    if (!svg || !m) return { x: 0, y: 0 };
    const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  };
  const scale = () => {
    const rect = svgRef.current?.getBoundingClientRect();
    return rect && rect.width ? w / rect.width : 1;
  };

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey && Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
      e.preventDefault();
      setZoom((z) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z * Math.exp(-e.deltaY * 0.0015))));
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [notes.length]);

  const onNodeDown = (e: ReactPointerEvent, id: ID) => {
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    drag.current = { kind: "node", id, startX: e.clientX, startY: e.clientY, moved: false };
  };
  const onBackgroundDown = (e: ReactPointerEvent) => {
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    drag.current = { kind: "pan", startX: e.clientX, startY: e.clientY, pan };
    setPanning(true);
  };
  const onMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (d.kind === "pan") {
      const s = scale();
      setPan({ x: d.pan.x + (e.clientX - d.startX) * s, y: d.pan.y + (e.clientY - d.startY) * s });
      return;
    }
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 4) return;
    d.moved = true;
    const p = toSvg(e.clientX, e.clientY);
    setMoved((m) => ({ ...m, [d.id]: p }));
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    setPanning(false);
    if (d?.kind === "node" && !d.moved) onOpen(d.id);
  };
  const reset = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setMoved({});
  };

  const linkCount = full.edges.filter((e) => e.kind === "link").length;
  const tagCount = full.edges.length - linkCount;
  const toggle = (on: boolean, set: (v: boolean) => void, label: string, line: string) => (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => set(!on)}
      className={cn("glass-soft flex h-8 items-center gap-2 rounded-xl px-3 text-[13px] font-medium transition-opacity", !on && "opacity-50")}
    >
      <svg width="18" height="6" aria-hidden="true">
        <line x1="1" y1="3" x2="17" y2="3" className={line} />
      </svg>
      {label}
    </button>
  );

  if (notes.length === 0) {
    return (
      <Card className="grid min-h-[60dvh] place-items-center">
        <EmptyState icon={<Graph />} title={t("notes.graphEmpty")} hint={t("notes.graphEmptyHint")} />
      </Card>
    );
  }

  return (
    <Card className="flex flex-col gap-3" data-testid="note-graph">
      <CardHeader
        icon={<Graph />}
        title={t("notes.graphTitle")}
        className="mb-0"
        action={
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon-sm" aria-label={t("notes.graphZoomOut")} onClick={() => setZoom((z) => Math.max(MIN_ZOOM, z / 1.25))}>
              <MagnifyingGlassMinus />
            </Button>
            <Button variant="ghost" size="icon-sm" aria-label={t("notes.graphZoomIn")} onClick={() => setZoom((z) => Math.min(MAX_ZOOM, z * 1.25))}>
              <MagnifyingGlassPlus />
            </Button>
            <Button variant="ghost" size="icon-sm" aria-label={t("notes.graphFit")} onClick={reset}>
              <CornersIn />
            </Button>
          </div>
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        {toggle(showLinks, setShowLinks, t("notes.graphLinks"), "graph-edge-link")}
        {toggle(showTags, setShowTags, t("notes.graphTags"), "graph-edge-tag")}
        <span className="ml-auto text-xs text-fg-subtle tabular-nums">{t("notes.graphStats", { notes: notes.length, links: linkCount, tags: tagCount })}</span>
      </div>
      <div className="relative overflow-hidden rounded-2xl border border-hairline bg-fill/40">
        <svg
          ref={svgRef}
          viewBox={viewBox}
          role="group"
          aria-label={t("notes.graphTitle")}
          className={cn("block h-[clamp(340px,62dvh,720px)] w-full touch-none select-none", panning ? "cursor-grabbing" : "cursor-grab")}
          onPointerDown={onBackgroundDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={() => {
            drag.current = null;
            setPanning(false);
          }}
        >
          <g>
            {edges.map((e) => {
              const a = pos(e.source);
              const b = pos(e.target);
              const faded = active !== null && e.source !== active && e.target !== active;
              return (
                <line
                  key={`${e.source}-${e.target}`}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  className={cn(e.kind === "link" ? "graph-edge-link" : "graph-edge-tag", "transition-opacity duration-150", faded && "opacity-15")}
                >
                  <title>{e.kind === "tag" ? e.tags.map((tag) => `#${tag}`).join(" ") : t("notes.graphLinks")}</title>
                </line>
              );
            })}
          </g>
          <g>
            {full.nodes.map((n) => {
              const p = pos(n.id);
              const r = radius(n.degree);
              const selected = n.id === selectedId;
              return (
                <g
                  key={n.id}
                  role="button"
                  tabIndex={0}
                  aria-label={t("notes.graphOpen", { title: n.title || t("notes.untitled") })}
                  transform={`translate(${p.x} ${p.y})`}
                  className={cn("graph-node cursor-pointer outline-none transition-opacity duration-150", dim(n.id) && "opacity-25")}
                  data-selected={selected || undefined}
                  data-bookmark={n.bookmark || undefined}
                  onPointerDown={(e) => onNodeDown(e, n.id)}
                  onPointerEnter={() => setHover(n.id)}
                  onPointerLeave={() => setHover((h) => (h === n.id ? null : h))}
                  onFocus={() => setHover(n.id)}
                  onBlur={() => setHover(null)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onOpen(n.id);
                    }
                  }}
                >
                  <circle r={r + 6} className="graph-node-halo" />
                  <circle r={r} className="graph-node-dot" />
                  <text y={r + 15} textAnchor="middle" className="graph-node-label">
                    {shorten(n.title || t("notes.untitled"))}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
      </div>
      <p className="text-xs text-fg-subtle">{t("notes.graphHint")}</p>
    </Card>
  );
}
