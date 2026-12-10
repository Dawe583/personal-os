# Watch and band import (Import z hodinek)

David asked about Huawei Health; Apple Health import already exists. The generalization that shipped is the generic path: a column-mapped CSV import that turns any watch or band export into the same `ImportDay[]` the Apple adapter produces, so the merge, replace policy and backup behaviour stay untouched. A dedicated Huawei tab now imports a strict subset of Huawei workout exports.

## What shipped

- **Three import sources.** `src/features/health/HealthImportView.tsx` sends the file and chosen source to `src/features/health/import.worker.ts`. Apple ZIP/XML and watch CSV stream through the worker; Huawei JSON is size-limited before decoding and uses the same worker.
- **Column mapping.** `readCsvHealthFile` in `src/features/health/csv-import.ts` reads the header, builds a signature with `headerSignature(headers, delimiter)`, and either applies a saved mapping or answers `needsMapping` with the headers and three sample rows for the mapping UI. The user assigns date, sleep start/end, workout type/minutes and weight columns once; `validMapping` requires a date column, paired columns and at least one measurement. The mapping is remembered per header signature in `settings.healthImportMaps` — a settings key, so backup versions do not grow.
- **Accepted cell formats.** `parseExportDay` takes `YYYY-MM-DD` or `D.M.YYYY`; `parseExportInstant` takes `YYYY-MM-DD HH:MM[:SS]`, the `T` form or `D.M.YYYY H:MM[:SS]`; decimal-comma numbers parse; durations may be a plain number or `H:MM:SS` / `M:SS`. Anything else counts as invalid rather than being guessed. Free-text workout names fold to the supported kinds in `workoutKind`, and an unknown name still imports as `other`.
- **Deduplication.** Workout IDs are deterministic: `stableWorkoutId("csv-health", kind + the date cell's instant when it has one, else the day, + minutes)`, with `#2`, `#3` ordinals for repeated identical rows in one file. A re-import reproduces the same IDs and adds nothing; two timed same-duration sessions on a day stay distinct; a CSV copy of an Apple workout does not match, because the identity key differs.
- **Same caps and merge.** 64 MB per file, 2 million rows, `assignSleep` buckets sleep onto the morning it ends (an evening session that ends the day it started goes to the next morning), and the preview, range picker, replace policy and summary are the Apple ones unchanged.

## Screens

- **Import health data** has Apple, column-mapped CSV and Huawei workout JSON; all three reuse preview, range selection, deduplication and summary. The Huawei tab does not offer replacement of sleep or weight.
- **Column mapping (Přiřazení sloupců).** Picks which column is date, asleep-start, asleep-end, workout type, minutes and weight; saved per detected header signature.

## Remaining work

- **Broader Huawei export support.** The current adapter imports workouts only, from one extracted, valid UTF-8 `.json` file (up to 16 MiB) from the Motion path detail data folder. It accepts a flat array of records with integer `startTime` (epoch milliseconds), `totalTime` (duration milliseconds), integer `sportType` and signed `timeZone` (`±HHMM`). The start date uses the recorded offset, not the current browser timezone. Unknown sport codes import as Other. GPS, heart rate, raw record identifiers, archives, older nested/malformed exports, weight and sleep do not import on this tab. The [generic CSV and Apple Health alternatives](../apple-health-import.md#huawei-health-and-other-watches) are unchanged.
- **Tests.** `src/features/health/csv-import.test.ts` covers malformed input, units, DST, stage overlap, deterministic IDs, merge policy, caps and a backup roundtrip; `e2e/health-import.spec.ts` maps a watch CSV's columns once, previews, imports and checks the mapping is remembered. `huawei-health.test.ts` covers the documented subset with synthetic data, including the recorded offset, type mapping, rejection and deduplication. The browser test previews, saves, reimports and rejects unsupported Huawei JSON.

## Risks

- Huawei's formats vary by watch/firmware. [Huawei's support article](https://consumer.huawei.com/es/support/content/es-es15919588/) documents the extracted workout JSON files; the [public Hitrava implementation](https://github.com/CTHRU/Hitrava/blob/master/Hitrava.py#L1153-L1278) documents the flat workout fields and recorded offset, and [uses milliseconds for duration](https://github.com/CTHRU/Hitrava/blob/master/Hitrava.py#L1395-L1396). The adapter does not infer a different schema or repair malformed files.
- Privacy unchanged: files stay in the browser, worker parsing, nothing uploaded.
