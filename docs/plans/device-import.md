# Watch and band import (Import z hodinek)

David asked about Huawei Health; Apple Health import already exists. The generalization that shipped is the generic path: a column-mapped CSV import that turns any watch or band export into the same `ImportDay[]` the Apple adapter produces, so the merge, replace policy and backup behaviour stay untouched. The Huawei-specific adapter is the remaining work.

## What shipped

- **Second tab on Import health data.** The page offers Apple Health (ZIP/XML) and the watch or band CSV. `src/features/health/HealthImportView.tsx` holds a `Source = "apple" | "csv"` union and passes it to `src/features/health/import.worker.ts`, which streams the file in the worker either way.
- **Column mapping.** `readCsvHealthFile` in `src/features/health/csv-import.ts` reads the header, builds a signature with `headerSignature(headers, delimiter)`, and either applies a saved mapping or answers `needsMapping` with the headers and three sample rows for the mapping UI. The user assigns date, sleep start/end, workout type/minutes and weight columns once; `validMapping` requires a date column, paired columns and at least one measurement. The mapping is remembered per header signature in `settings.healthImportMaps` — a settings key, so backup versions do not grow.
- **Accepted cell formats.** `parseExportDay` takes `YYYY-MM-DD` or `D.M.YYYY`; `parseExportInstant` takes `YYYY-MM-DD HH:MM[:SS]`, the `T` form or `D.M.YYYY H:MM[:SS]`; decimal-comma numbers parse; durations may be a plain number or `H:MM:SS` / `M:SS`. Anything else counts as invalid rather than being guessed. Free-text workout names fold to the supported kinds in `workoutKind`, and an unknown name still imports as `other`.
- **Deduplication.** Workout IDs are deterministic: `stableWorkoutId("csv-health", kind + the date cell's instant when it has one, else the day, + minutes)`, with `#2`, `#3` ordinals for repeated identical rows in one file. A re-import reproduces the same IDs and adds nothing; two timed same-duration sessions on a day stay distinct; a CSV copy of an Apple workout does not match, because the identity key differs.
- **Same caps and merge.** 64 MB per file, 2 million rows, `assignSleep` buckets sleep onto the morning it ends (an evening session that ends the day it started goes to the next morning), and the preview, range picker, replace policy and summary are the Apple ones unchanged.

## Screens

- **Import health data** has the two tabs described above; the preview, range picker, merge policy and summary are reused unchanged.
- **Column mapping (Přiřazení sloupců).** Picks which column is date, asleep-start, asleep-end, workout type, minutes and weight; saved per detected header signature.

## Remaining work

- **Huawei Health adapter.** The archive export (Settings → Privacy → Data export) is not public and varies by watch and firmware, and no representative anonymized sample was available, so no Huawei parser ships. It would target the same documented subset — sleep, workouts, weight — and fail loudly on anything else, never guessing columns. Without a sample, the honest answer stays the generic CSV path, as [the Apple Health doc](../apple-health-import.md#huawei-health-and-other-watches) already says.
- **Tests.** `src/features/health/csv-import.test.ts` covers malformed input, units, DST, stage overlap, deterministic IDs, merge policy, caps and a backup roundtrip; `e2e/health-import.spec.ts` maps a watch CSV's columns once, previews, imports and checks the mapping is remembered. A Huawei suite (`huawei-import.test.ts`) would arrive with the adapter.

## Risks

- Huawei's export format is not public and varies by watch/firmware: the adapter would declare the exact formats it accepts and fail loudly on others, never guessing columns.
- Privacy unchanged: files stay in the browser, worker parsing, nothing uploaded.
