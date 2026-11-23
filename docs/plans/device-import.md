# Watch and band import (Import z hodinek)

David asked about Huawei Health; Apple Health import already exists. The generalization: one "import from a wearable" pipeline whose adapters turn any export file into the same `ImportDay[]` the Apple adapter already produces — merge, replace policy and backup behaviour stay untouched.

## Scope for v1

- **Huawei Health**: the archive export (Settings → Privacy → Data export) plus the CSV/JSON formats real devices produce. The adapter targets a documented subset — sleep, workouts, weight — exactly matching what Apple Health already imports; steps and heart rate stay out like before.
- **Garmin / generic CSV**: a column-mapped CSV import for sleep and workouts as a fallback for every other watch — the user maps columns once and the mapping is remembered per file signature.

If the live Huawei export format differs in a way a representative sample can't cover, the plan degrades to the generic CSV path rather than shipping an untested parser — same honesty rule as the Apple doc's Huawei note.

## Screens

- **Import health data** gains a second tab: "Apple Health (ZIP/XML)" and "Watch or band (Huawei, Garmin, CSV)". The preview, range picker, merge policy and summary are reused unchanged.
- **Column mapping (Přiřazení sloupců).** For CSV: pick which column is date, asleep-start, asleep-end, workout type, minutes; saved per detected header signature.

## Architecture

```ts
// src/lib/health/import.ts — existing entry, now adapter-agnostic
interface HealthAdapter {
  id: "apple" | "huawei" | "csv";
  detect(file: FileInfo): number;          // 0–1 confidence from name/header sniffing
  parse(input: ImportInput): AsyncIterable<ImportDay>;  // streams, same as Apple
}

// src/lib/health/huawei.ts — new adapter
// src/lib/health/csv-import.ts — column-mapped adapter
```

- `parseAll(files)`: pick the adapter with the highest `detect` score, stream its `ImportDay`s into the existing preview — the preview never sees which adapter produced them.
- Huawei archives inflate with the same `fflate` and the same caps (64 MB file / 256 MB uncompressed / 2 M elements); CSV streams line-wise.
- A saved column mapping lives in `settings.healthImportMaps: Record<signature, ColumnMap>` — a settings key, not a domain, so backup versions do not grow.
- Workout ID stability follows the Apple rule (type + instants + duration) so re-imports deduplicate across adapters; an Apple and a Huawei export of the same session do not double a workout only when instants and duration match — the doc states this honestly.

## Tests

`src/features/health/huawei-import.test.ts` and `csv-import.test.ts` mirror the Apple suite: malformed input, units, DST, stage overlap, deterministic IDs, merge policy, caps, backup roundtrip. E2E covers the new tab end to end with a fixture archive.

## Delivery slices

1. Adapter interface + Apple refactor behind it (behaviour identical; existing tests must not change).
2. Huawei adapter with unit tests against a real anonymized sample; without one, this slice is the generic CSV adapter instead.
3. CSV adapter + column mapping UI; E2E for the new import tab.

## Risks

- Huawei's export format is not public and varies by watch/firmware: the adapter declares the exact formats it accepts and fails loudly on others, never guessing columns.
- Privacy unchanged: files stay in the browser, worker parsing, nothing uploaded.
