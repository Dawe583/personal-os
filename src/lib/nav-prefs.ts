/** Sidebar, More menu and phone dock layout chosen by the user. Pure: views pass in the module list. */

export const SPACES = ["life", "work", "clients", "build", "money", "markets"] as const;
export type SpaceId = (typeof SPACES)[number];
export const DOCK_SLOTS = 4;
/** A module not opened for this many days is suggested for hiding. */
export const STALE_DAYS = 30;

export interface NavPrefs {
  /** Module hrefs in the user's order; the order inside each space follows it. */
  order: string[];
  pinned: string[];
  hidden: string[];
  /** Phone dock, at most DOCK_SLOTS hrefs, left to right. */
  dock: string[];
  spaces: Record<string, SpaceId>;
  /** Spaces folded shut in the sidebar. */
  folded: SpaceId[];
  /** Absent on layouts saved before the finer sections, which still get each module's new default space. */
  version?: number;
}

export const NAV_PREFS_VERSION = 2;

export interface NavModule {
  href: string;
  space: SpaceId;
  /** Default space before NAV_PREFS_VERSION 2, when there were only Life, Work and Money. */
  formerSpace?: SpaceId;
  primary?: boolean;
}

export interface NavLayout<T> {
  pinned: T[];
  spaces: { id: SpaceId; items: T[] }[];
  hidden: T[];
  dock: T[];
}

const isSpace = (v: unknown): v is SpaceId => SPACES.includes(v as SpaceId);
const strings = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === "string");

/** Backup guard: unknown hrefs are allowed (a module may come back), wrong shapes are not. */
export function isNavPrefs(v: unknown): v is NavPrefs {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const p = v as Record<string, unknown>;
  return strings(p.order) && strings(p.pinned) && strings(p.hidden) && strings(p.dock)
    && Array.isArray(p.folded) && p.folded.every(isSpace) && (p.version === undefined || typeof p.version === "number")
    && !!p.spaces && typeof p.spaces === "object" && !Array.isArray(p.spaces) && Object.values(p.spaces).every(isSpace);
}

/** Complete, consistent prefs for these modules: stale hrefs dropped, new modules appended, hidden ones unpinned and out of the dock. */
export function resolvePrefs(modules: NavModule[], prefs?: NavPrefs): NavPrefs {
  const known = new Set(modules.map((m) => m.href));
  const keep = (list: string[] | undefined) => [...new Set(list ?? [])].filter((h) => known.has(h));
  const hidden = keep(prefs?.hidden);
  const shown = (h: string) => !hidden.includes(h);
  const order = keep(prefs?.order);
  for (const m of modules) if (!order.includes(m.href)) order.push(m.href);
  const primary = modules.filter((m) => m.primary).map((m) => m.href);
  const legacy = !!prefs && !prefs.version;
  const spaceOf = (m: NavModule) => {
    const stored = prefs?.spaces[m.href];
    return !isSpace(stored) || (legacy && stored === m.formerSpace) ? m.space : stored;
  };
  return {
    version: NAV_PREFS_VERSION,
    order,
    hidden,
    pinned: keep(prefs ? prefs.pinned : primary).filter(shown),
    dock: keep(prefs ? prefs.dock : primary).filter(shown).slice(0, DOCK_SLOTS),
    spaces: Object.fromEntries(modules.map((m) => [m.href, spaceOf(m)])),
    folded: (prefs?.folded ?? []).filter(isSpace),
  };
}

export function navLayout<T extends NavModule>(modules: T[], stored?: NavPrefs): NavLayout<T> {
  const prefs = resolvePrefs(modules, stored);
  const byHref = new Map(modules.map((m) => [m.href, m]));
  const pick = (hrefs: string[]) => hrefs.map((h) => byHref.get(h)!);
  const listed = prefs.order.filter((h) => !prefs.hidden.includes(h) && !prefs.pinned.includes(h));
  return {
    pinned: pick(prefs.pinned),
    spaces: SPACES.map((id) => ({ id, items: pick(listed.filter((h) => prefs.spaces[h] === id)) })),
    hidden: pick(prefs.order.filter((h) => prefs.hidden.includes(h))),
    dock: pick(prefs.dock),
  };
}

const without = (list: string[], href: string) => list.filter((h) => h !== href);

export function togglePin(p: NavPrefs, href: string): NavPrefs {
  return p.pinned.includes(href) ? { ...p, pinned: without(p.pinned, href) } : { ...p, pinned: [...p.pinned, href], hidden: without(p.hidden, href) };
}

export function toggleHidden(p: NavPrefs, href: string): NavPrefs {
  return p.hidden.includes(href)
    ? { ...p, hidden: without(p.hidden, href) }
    : { ...p, hidden: [...p.hidden, href], pinned: without(p.pinned, href), dock: without(p.dock, href) };
}

/** Adds to the dock when there is a free slot; a full dock is left as it is. */
export function toggleDock(p: NavPrefs, href: string): NavPrefs {
  if (p.dock.includes(href)) return { ...p, dock: without(p.dock, href) };
  if (p.dock.length >= DOCK_SLOTS) return p;
  return { ...p, dock: [...p.dock, href], hidden: without(p.hidden, href) };
}

export function moveToSpace(p: NavPrefs, href: string, space: SpaceId): NavPrefs {
  return { ...p, spaces: { ...p.spaces, [href]: space }, pinned: without(p.pinned, href) };
}

/** Moves `href` to where `over` sits in `key`'s list (order, pinned or dock). */
export function reorder(p: NavPrefs, key: "order" | "pinned" | "dock", href: string, over: string): NavPrefs {
  const list = without(p[key], href);
  const at = p[key].indexOf(over);
  if (at < 0 || href === over) return p;
  list.splice(at, 0, href);
  return { ...p, [key]: list };
}

export function toggleFolded(p: NavPrefs, space: SpaceId): NavPrefs {
  return { ...p, folded: p.folded.includes(space) ? p.folded.filter((s) => s !== space) : [...p.folded, space] };
}

export interface NavUsage {
  /** When this device started recording visits. */
  since: string;
  /** Last visit or Keep action per href, for stale suggestions. */
  last: Record<string, string>;
  /** Actual visits only; older saves have no way to distinguish these from Keep. */
  opened?: Record<string, string>;
}

/** Most recent actual visits, ignoring hidden modules and the active module. */
export function recentModules<T extends NavModule>(modules: T[], usage: NavUsage | null, excluded: readonly string[], limit = 3): T[] {
  if (!usage) return [];
  return modules
    .filter((item) => !excluded.includes(item.href))
    .map((item) => ({ item, visitedAt: Date.parse(usage.opened?.[item.href] ?? "") }))
    .filter(({ visitedAt }) => Number.isFinite(visitedAt))
    .sort((a, b) => b.visitedAt - a.visitedAt)
    .slice(0, limit)
    .map(({ item }) => item);
}

/** Visible modules not opened for STALE_DAYS, once this device has watched that long. Pinned and docked ones are never suggested. */
export function staleModules(p: NavPrefs, usage: NavUsage | null, now: Date, days = STALE_DAYS): string[] {
  if (!usage) return [];
  const cutoff = now.getTime() - days * 86_400_000;
  if (Date.parse(usage.since) > cutoff) return [];
  return p.order.filter((h) => !p.hidden.includes(h) && !p.pinned.includes(h) && !p.dock.includes(h) && !(Date.parse(usage.last[h] ?? usage.since) > cutoff));
}

export const NAV_USAGE_KEY = "personal-os:nav-usage:v1";

/** Visits stay on this device: they are not a preference, so neither backups nor sync carry them. */
export function readNavUsage(): NavUsage | null {
  try {
    const raw = localStorage.getItem(NAV_USAGE_KEY);
    const v = raw ? (JSON.parse(raw) as NavUsage) : null;
    return v && typeof v.since === "string" && v.last && typeof v.last === "object" ? v : null;
  } catch {
    return null;
  }
}

function recordNavActivity(href: string, opened: boolean, now: Date) {
  const usage = readNavUsage() ?? { since: now.toISOString(), last: {} };
  usage.last[href] = now.toISOString();
  if (opened) (usage.opened ??= {})[href] = usage.last[href];
  try { localStorage.setItem(NAV_USAGE_KEY, JSON.stringify(usage)); } catch { /* private mode: no suggestions */ }
  window.dispatchEvent(new Event(NAV_USAGE_KEY));
}

export function recordNavVisit(href: string, now = new Date()) {
  recordNavActivity(href, true, now);
}

export function keepNavModule(href: string, now = new Date()) {
  recordNavActivity(href, false, now);
}
