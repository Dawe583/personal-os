# Apple Health import

Open **Health → Import health data** (`/health/import`). This works in the PWA; no native HealthKit access, account connection or automatic watch sync is required.

## Export and import

1. On iPhone, open **Health → Summary → profile photo/initials → Export All Health Data**.
2. Save the ZIP to Files, then choose it in Personal OS. Alternatively, extract and choose `apple_health_export/export.xml`.
3. Review the preview, choose the date range, and confirm **Import selected data**. Leaving the page or cancelling before confirmation saves nothing.

The preview shows incoming file values, not a promise to overwrite the existing log. The summary shows the actual changes after the merge policy is applied. The confirmation recalculates against the latest workspace state.

## Supported data

| Apple Health data | Personal OS |
| --- | --- |
| Body mass | Latest measurement per export-local date; kg, lb and g converted to kg, rounded to one decimal; 20–500 kg |
| Sleep analysis | Asleep, unspecified, core, deep and REM; overlapping intervals are unioned across stages/devices |
| Workouts | Running, walking/hiking, cycling, swimming, strength and yoga; other activities are grouped as Other; minutes rounded to the nearest whole minute |

Sleep is recorded against the morning in the export's timezone: overlapping or adjoining samples are combined into sessions before choosing their date, so an aggregate and stage cannot be counted on different days. Pre-midnight evening sessions go with the following morning, not the browser's timezone. In-bed and awake samples do not count as sleep. This is a conservative daily summary, not a reconstruction of Apple's source-priority algorithms or a clinical sleep report. Naps starting before the evening are assigned to their end date.

Steps, heart rate, calories, routes, ECGs, medical records and profile information are not imported. Future, malformed and out-of-range records are skipped and counted. The existing limit of 50 workouts per day is respected. The supported limit is 64 MB per selected file, 256 MB of uncompressed XML and 2 million Record/Workout elements; oversized imports fail without saving.

## Existing data and repeats

- By default, existing sleep and weight values are kept; only missing values are filled.
- **Replace existing sleep and weight** explicitly opts into replacing those two measures in the selected dates. Existing workouts are never removed.
- Imported workouts have stable IDs derived from activity type, start/end instants and duration. Re-importing the same export does not add the same workouts again, even after a backup/restore. Manual workouts are preserved; similar but nonidentical exports are not heuristically deduplicated.
- The merge is one Zustand update and uses the existing journal, IndexedDB persistence and backup validation. Health data is local to this device and included in workspace backup exports; it is not part of account cloud sync. No storage-schema migration is needed.

## Privacy and implementation

The raw file never leaves the browser. A dedicated Web Worker reads file chunks, inflates only `export.xml` using the existing `fflate` dependency, and parses XML incrementally with pinned `saxes` 6.0.0. Custom entity declarations are rejected; the Apple DTD is allowed but no external resources are fetched. Cancellation or navigation terminates the worker. Only supported daily values survive confirmation; they remain local to this device and are included in workspace backup exports, not account cloud sync. Once the PWA's offline installation has completed online, the import page and parser worker are available offline.

## Huawei Health and other watches

The Huawei Health tab reads one extracted workout JSON file (up to 16 MiB) from the Motion path detail data folder. See the [supported subset and export references](plans/device-import.md#remaining-work). Full archives, Huawei account/API connections, sleep, and weight are not supported on this tab.

Watches and bands (Huawei, Garmin, others) can also use the column-mapped CSV adapter (`src/features/health/csv-import.ts`): the user assigns date, sleep start/end, workout type/minutes and weight columns once, and the mapping is remembered per header signature in `settings.healthImportMaps` (a settings key, so backup versions do not grow). Accepted cell formats are documented in code — `YYYY-MM-DD[ HH:MM[:SS]]` or `D.M.YYYY H:MM[:SS]` datetimes, decimal-comma numbers — anything else counts as invalid rather than being guessed. Workout IDs follow a deterministic rule (`csv-health` + kind + the date cell's instant when it carries a time, else the day + minutes), so a re-import dedupes, two timed same-duration sessions on a day stay distinct, but a CSV copy of an Apple workout does not match. If Huawei Health on iOS offers writing the supported categories to Apple Health, that route works too. Steps and heart rate stay out of scope.

## Verification

- `npm test -- src/features/health/apple-health.test.ts`: streaming XML, ZIP filtering, malformed input, units, DST, sleep overlap, deterministic workout IDs, safe merge, date range, caps and backup roundtrip.
- `npm run build` followed by `npm run test:e2e -- e2e/health-import.spec.ts e2e/health.spec.ts`: real worker/ZIP preview, manual-value protection, date filtering, confirmation, persistence, repeated import, explicit replacement and invalid XML, alongside the existing health logging regression.

Official export instructions: https://support.apple.com/guide/iphone/share-your-health-data-iph5ede58c3d/ios
