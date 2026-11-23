import type { ColumnMap, DayKey, WorkoutKind } from "@/lib/types";
import { detectDelimiter } from "@/lib/csv";
import {
  assignSleep, dayCollector, HealthImportError, MAX_HEALTH_FILE, MAX_HEALTH_RECORDS,
  parseExportDay, parseExportInstant, pushWorkout, stableWorkoutId,
  type HealthImport, type SleepInterval,
} from "./import";

/** Stable identity of a header row: the same export saves its column mapping once. */
export function headerSignature(headers: string[], delimiter: string) {
  return `${delimiter}${headers.map((h) => h.trim().toLowerCase()).join("|")}`;
}

/**
 * Free-text workout names from watch exports (Czech or English), accent-insensitive.
 * Unknown text still imports as `other` — only the value's presence is required.
 */
export function workoutKind(value: string): WorkoutKind {
  const text = value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  if (/run|beh|jogging/.test(text)) return "run";
  if (/walk|chuz|pes|hik|tur/.test(text)) return "walk";
  if (/cycl|bike|kol[oa]|jizd/.test(text)) return "ride";
  if (/swim|plav/.test(text)) return "swim";
  if (/strength|sil|posil|gym|fitness|crossfit/.test(text)) return "strength";
  if (/yoga|\bjoga?\b/.test(text)) return "yoga";
  return "other";
}

const number = (value: string | undefined) => {
  const n = Number(value?.trim().replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

/** Splits decoded CSV text into rows as chunks arrive; quoted fields may hold line breaks. */
export function createRowReader(delimiter: string) {
  let field = "", row: string[] = [], quoted = false;
  const push = (text: string, flush: boolean) => {
    const rows: string[][] = [];
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c !== '"') field += c;
        else if (text[i + 1] === '"') field += text[++i];
        else quoted = false;
      } else if (c === '"' && field === "") quoted = true;
      else if (c === delimiter) { row.push(field); field = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(field); field = "";
        if (row.some((cell) => cell.trim())) rows.push(row);
        row = [];
      } else field += c;
    }
    if (flush) {
      row.push(field);
      if (row.some((cell) => cell.trim())) rows.push(row);
      row = []; field = "";
    }
    return rows;
  };
  return { push };
}

export interface NeedsMapping { headers: string[]; signature: string; sample: string[][] }
export type CsvReadResult = { result: HealthImport } | { needsMapping: NeedsMapping };

/**
 * Streams a watch/band CSV line-wise under the same caps as the Apple import.
 * Resolves the column mapping this way: explicit `mapping`, then a saved mapping
 * for the header signature, then a `needsMapping` answer for the mapping UI.
 */
export async function readCsvHealthFile(
  file: File,
  today: DayKey,
  options: { mapping?: ColumnMap; saved?: Record<string, ColumnMap>; progress?: (percent: number) => void } = {},
): Promise<CsvReadResult> {
  if (file.size > MAX_HEALTH_FILE) throw new HealthImportError("size");
  if (!/\.(csv|tsv|txt)$/i.test(file.name)) throw new HealthImportError("file");
  const { get, sorted } = dayCollector();
  const sleep: SleepInterval[] = [];
  let ignored = 0, invalid = 0, records = 0, header = true, headers: string[] = [], signature = "", mapping: ColumnMap | undefined = options.mapping;
  const sample: string[][] = [];

  const apply = (cells: string[]) => {
    const at = (i?: number) => (i === undefined ? undefined : cells[i]?.trim());
    const day = parseExportInstant(at(mapping!.date))?.day ?? parseExportDay(at(mapping!.date));
    if (!day || day > today) { invalid++; return; }
    let used = false;
    const sleepStart = at(mapping!.sleepStart), sleepEnd = at(mapping!.sleepEnd);
    if (sleepStart || sleepEnd) {
      used = true;
      const start = parseExportInstant(sleepStart), end = parseExportInstant(sleepEnd);
      if (!start || !end || end.ms <= start.ms || end.ms - start.ms > 24 * 3_600_000) invalid++;
      else sleep.push({ start, end });
    }
    const weightCell = at(mapping!.weight);
    if (weightCell) {
      used = true;
      const kg = number(weightCell);
      if (kg === null || kg < 20 || kg > 500) invalid++;
      else get(day).weight = Math.round(kg * 10) / 10;
    }
    const workoutCell = at(mapping!.workout);
    if (workoutCell) {
      used = true;
      const minutes = number(at(mapping!.minutes));
      if (minutes === null || minutes <= 0 || minutes > 1440) invalid++;
      else {
        const kind = workoutKind(workoutCell);
        // CSV rows rarely carry an instant: identity is kind + day + minutes, so a
        // re-import dedupes but the same session imported from Apple stays separate.
        const id = stableWorkoutId("csv-health", `${kind}|${day}|${minutes}`);
        if (pushWorkout(get(day), { id, kind, minutes: Math.max(1, Math.round(minutes)) }) === "full") invalid++;
      }
    }
    if (!used) ignored++;
  };

  const reader = file.stream().getReader();
  const decoder = new TextDecoder("utf-8");
  let pending: ReturnType<typeof createRowReader> | null = null;
  let delimiter = ",", read = 0, expanded = 0;
  try {
    let done = false;
    while (!done) {
      const next = await reader.read();
      done = next.done;
      const text = decoder.decode(next.value ?? new Uint8Array(), { stream: !done });
      expanded += text.length;
      if (expanded > 4 * MAX_HEALTH_FILE) throw new HealthImportError("size");
      if (!pending) { delimiter = detectDelimiter(text); pending = createRowReader(delimiter); }
      for (const cells of pending.push(text, done)) {
        if (++records > MAX_HEALTH_RECORDS) throw new HealthImportError("size");
        if (header) {
          header = false; headers = cells;
          signature = headerSignature(headers, delimiter);
          mapping ??= options.saved?.[signature];
          if (mapping && (mapping.date === undefined || (mapping.sleepStart === undefined && mapping.sleepEnd === undefined && mapping.workout === undefined && mapping.weight === undefined))) throw new HealthImportError("mapping");
          continue;
        }
        if (!mapping) {
          if (sample.length < 3) { sample.push(cells); continue; }
          return { needsMapping: { headers, signature, sample } };
        }
        apply(cells);
      }
      read += next.value?.length ?? 0;
      options.progress?.(Math.round(read / file.size * 100));
    }
    if (header) throw new HealthImportError("format");
    if (!mapping) return { needsMapping: { headers, signature, sample } };
    assignSleep(sleep, today, get, () => invalid++);
    const result = sorted();
    if (!result.length) throw new HealthImportError("empty");
    return { result: { days: result, sources: ["CSV"], ignored, invalid } };
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
}
