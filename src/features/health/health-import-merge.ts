import { MAX_WORKOUTS_PER_DAY, type HealthDay, type Workout } from "@/lib/types";
import type { ImportDay, ImportOptions, ImportSummary } from "./apple-health";

/** Same merge powers preview and the single store update; untouched days retain timestamps. */
export function mergeHealthImport(existing: HealthDay[], incoming: ImportDay[], options: ImportOptions, now: string) {
  const byDay = new Map(existing.map((d) => [d.date, d]));
  const summary: ImportSummary = { days: 0, measurements: 0, workouts: 0, skipped: 0 };
  for (const item of incoming) {
    if (item.date < options.from || item.date > options.to) continue;
    const previous = byDay.get(item.date);
    const next: HealthDay = { ...(previous ?? { date: item.date, workouts: [], updatedAt: now }) };
    let changed = false;
    for (const key of ["sleep", "weight"] as const) {
      if (item[key] === undefined) continue;
      if (next[key] === item[key] || (next[key] !== undefined && !options.replace)) { summary.skipped++; continue; }
      next[key] = item[key]; summary.measurements++; changed = true;
    }
    const ids = new Set(next.workouts.map((w) => w.id));
    const additions: Workout[] = [];
    for (const workout of item.workouts) {
      if (ids.has(workout.id) || next.workouts.length + additions.length >= MAX_WORKOUTS_PER_DAY) { summary.skipped++; continue; }
      ids.add(workout.id); additions.push(workout); summary.workouts++; changed = true;
    }
    if (changed) {
      summary.days++;
      next.workouts = [...next.workouts, ...additions]; next.updatedAt = now;
      byDay.set(item.date, next);
    }
  }
  return { days: [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date)), summary };
}
