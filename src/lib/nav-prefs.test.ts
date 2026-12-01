import { describe, expect, it } from "vitest";
import { DOCK_SLOTS, isNavPrefs, moveToSpace, navLayout, recentModules, reorder, resolvePrefs, staleModules, toggleDock, toggleFolded, toggleHidden, togglePin, type NavModule } from "./nav-prefs";

const MODS: NavModule[] = [
  { href: "/", space: "life", primary: true },
  { href: "/tasks", space: "work", primary: true },
  { href: "/journal", space: "life" },
  { href: "/jobs", space: "work" },
  { href: "/budget", space: "money" },
  { href: "/taxes", space: "money" },
];

describe("nav prefs", () => {
  it("defaults to primary modules pinned and docked, the rest in their spaces", () => {
    const l = navLayout(MODS);
    expect(l.pinned.map((m) => m.href)).toEqual(["/", "/tasks"]);
    expect(l.dock.map((m) => m.href)).toEqual(["/", "/tasks"]);
    expect(l.spaces.map((s) => [s.id, s.items.map((m) => m.href)])).toEqual([["life", ["/journal"]], ["work", ["/jobs"]], ["clients", []], ["build", []], ["money", ["/budget", "/taxes"]], ["markets", []]]);
    expect(l.hidden).toEqual([]);
  });

  it("drops removed modules and appends new ones", () => {
    const p = resolvePrefs(MODS, { order: ["/gone", "/taxes"], pinned: ["/gone"], hidden: [], dock: ["/gone", "/taxes"], spaces: { "/gone": "life" }, folded: [] });
    expect(p.order).toEqual(["/taxes", "/", "/tasks", "/journal", "/jobs", "/budget"]);
    expect(p.pinned).toEqual([]);
    expect(p.dock).toEqual(["/taxes"]);
    expect(p.spaces["/gone"]).toBeUndefined();
  });

  it("hiding unpins and undocks; pinning or docking unhides", () => {
    let p = toggleHidden(resolvePrefs(MODS), "/tasks");
    expect(p.pinned).toEqual(["/"]);
    expect(p.dock).toEqual(["/"]);
    expect(navLayout(MODS, p).hidden.map((m) => m.href)).toEqual(["/tasks"]);
    p = togglePin(p, "/tasks");
    expect(p.hidden).toEqual([]);
    p = toggleDock(toggleHidden(p, "/jobs"), "/jobs");
    expect(p.hidden).toEqual([]);
    expect(p.dock).toEqual(["/", "/jobs"]);
  });

  it("keeps the dock at most four slots", () => {
    let p = resolvePrefs(MODS);
    for (const h of ["/journal", "/jobs", "/budget"]) p = toggleDock(p, h);
    expect(p.dock).toHaveLength(DOCK_SLOTS);
    expect(p.dock).not.toContain("/budget");
  });

  it("moves modules between spaces and reorders within lists", () => {
    let p = moveToSpace(resolvePrefs(MODS), "/budget", "life");
    expect(navLayout(MODS, p).spaces[0].items.map((m) => m.href)).toEqual(["/journal", "/budget"]);
    p = reorder(p, "order", "/budget", "/journal");
    expect(navLayout(MODS, p).spaces[0].items.map((m) => m.href)).toEqual(["/budget", "/journal"]);
    expect(reorder(p, "dock", "/tasks", "/").dock).toEqual(["/tasks", "/"]);
    expect(toggleFolded(toggleFolded(p, "work"), "work").folded).toEqual([]);
  });

  it("suggests only visible, unpinned modules unused for the stale window", () => {
    const p = resolvePrefs(MODS);
    const now = new Date("2026-11-24T12:00:00Z");
    expect(staleModules(p, null, now)).toEqual([]);
    expect(staleModules(p, { since: "2026-11-10T00:00:00Z", last: {} }, now)).toEqual([]);
    const usage = { since: "2026-09-01T00:00:00Z", last: { "/journal": "2026-11-20T00:00:00Z", "/jobs": "2026-10-01T00:00:00Z" } };
    expect(staleModules(p, usage, now)).toEqual(["/jobs", "/budget", "/taxes"]);
    expect(staleModules(toggleHidden(p, "/taxes"), usage, now)).toEqual(["/jobs", "/budget"]);
  });

  it("returns just the most recent actual visits, excluding the active and hidden modules", () => {
    const usage = { since: "2026-11-01T00:00:00Z", last: {}, opened: {
      "/": "2026-11-14T00:00:00Z", "/tasks": "2026-11-16T00:00:00Z", "/journal": "2026-11-20T00:00:00Z",
      "/jobs": "not a timestamp", "/budget": "2026-11-18T00:00:00Z", "/taxes": "2026-11-21T00:00:00Z", "/removed": "2026-11-24T00:00:00Z",
    } };
    expect(recentModules(MODS, usage, ["/taxes", "/journal"]).map((m) => m.href)).toEqual(["/budget", "/tasks", "/"]);
    expect(recentModules(MODS, usage, []).map((m) => m.href)).toEqual(["/taxes", "/journal", "/budget"]);
    expect(recentModules(MODS, null, [])).toEqual([]);
  });

  it("keeps an unused module out of suggestions without counting it as opened", () => {
    const now = new Date("2026-11-24T12:00:00Z");
    const legacy = { since: "2026-09-01T00:00:00Z", last: { "/budget": "2026-11-20T00:00:00Z", "/jobs": now.toISOString() } };
    const usage = { ...legacy, opened: { "/budget": "2026-11-20T00:00:00Z" } };
    expect(recentModules(MODS, legacy, [])).toEqual([]);
    expect(staleModules(resolvePrefs(MODS), usage, now)).not.toContain("/jobs");
    expect(recentModules(MODS, usage, []).map((m) => m.href)).toEqual(["/budget"]);
  });

  it("moves modules from an old three-space layout into their new sections, keeping deliberate moves", () => {
    const mods: NavModule[] = [{ href: "/github", space: "build", formerSpace: "work" }, { href: "/clients", space: "clients", formerSpace: "work" }, { href: "/budget", space: "money" }];
    const p = resolvePrefs(mods, { order: [], pinned: [], hidden: [], dock: [], folded: [], spaces: { "/github": "work", "/clients": "life", "/budget": "money" } });
    expect(p.spaces).toEqual({ "/github": "build", "/clients": "life", "/budget": "money" });
    expect(p.version).toBe(2);
    expect(resolvePrefs(mods, moveToSpace(p, "/github", "work")).spaces["/github"]).toBe("work");
  });

  it("validates the stored shape", () => {
    expect(isNavPrefs(resolvePrefs(MODS))).toBe(true);
    expect(isNavPrefs({ ...resolvePrefs(MODS), spaces: { "/": "mars" } })).toBe(false);
    expect(isNavPrefs({ ...resolvePrefs(MODS), dock: "nope" })).toBe(false);
    expect(isNavPrefs([])).toBe(false);
    expect(isNavPrefs({ ...resolvePrefs(MODS), version: undefined })).toBe(true);
    expect(isNavPrefs({ ...resolvePrefs(MODS), version: "2" })).toBe(false);
  });
});
