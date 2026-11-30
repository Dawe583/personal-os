# Time tracking and timesheets (Výkazy práce)

The missing piece between Jobs and Invoices: where the hours went, what is billable and what is ready to invoice. The single biggest monthly chore for a freelancer who bills time — collecting hours into a timesheet — becomes one review, not a spreadsheet.

## Screens

- **Timer and day log (Časovač a den).** One running timer at a time, started from a job, task or manually; a day view listing entries with gaps and overlaps highlighted. The timer survives reload and works offline; it is not synced across devices.
- **Timesheet (Výkaz).** Per client and month: grouped entries, a billable total at the job's rate, and a PDF-ready summary the client can be sent. An entry is never edited inside a locked timesheet; it is corrected by a new entry.
- **To invoice (K fakturaci).** Unbilled billable hours per job; selecting them pre-fills invoice lines on the Invoices screen.

## Data

```ts
// src/lib/time.ts
interface TimeEntry {
  id: ID;
  jobId?: ID;                    // unlinked personal time is allowed
  clientId?: ID;                 // denormalized from the job at write time
  taskId?: ID;
  date: DayKey;
  startedAt?: string;            // instant; optional — manual entries can be duration-only
  minutes: number;
  billable: boolean;
  rateMinorPerHour?: number; currency?: string;   // copied from the job, editable per entry
  note?: string;
  lockedBy?: ID;                 // timesheet period that closed over it
  createdAt: string; updatedAt: string;
}

interface TimesheetPeriod {
  id: ID;
  clientId: ID;
  month: string;                 // "2026-11"
  entryIds: ID[];
  status: "draft" | "sent" | "invoiced";
  invoiceId?: ID;
  note?: string;
  createdAt: string; updatedAt: string;
}
```

`AppData.timeEntries: TimeEntry[]` and `AppData.timesheets: TimesheetPeriod[]` are side domains (`personal-os:timeEntries:v1`, `personal-os:timesheets:v1`) with the next backup versions. A module needing one running timer stores `settings.runningTimer` — inside `settings`, so it never joins backups as a domain.

## Rules (pure, `src/lib/time.ts`)

- `entryAmount(entry, jobs)`: minutes × rate → minor units, rounded half-up at the entry, never summed as floats; an entry without a rate is `undefined`, shown as unpriced.
- `timesheetTotals(entries, period)`: grouped by job then day; returns `TimesheetGroup[]` with per-currency totals.
- `unbilled(entries, jobs, clientId?)`: billable, unlocked entries, oldest first.
- `dayGaps(entries, date)`: overlaps and gaps in a day, for the log view only.
- `invoiceLines(timesheet, entries, jobs)`: one line per job with hours and rate; the invoice itself stays an `Invoice`, so existing payments and CSV export work unchanged.

## Integrations

- **Jobs and Offers**: a timer starts on a job; a converted offer's estimated hours compare against actuals on the job card ("planned 40 h, logged 52 h").
- **Invoices**: `invoiceLines` pre-fills a draft; saving marks the period `invoiced` and links `invoiceId`.
- **Cashflow**: no new source — billable-unbilled time is already inside the job it feeds; timesheets only move when the job is expected to be invoiced.
- **Focus**: an option links a completed focus session to a job as a suggested entry, accepted or discarded; never auto-saved.
- **Reminders and Studio overview**: a `time` kind — "unbilled hours older than 30 days" and "timer still running since yesterday".

## Delivery slices

1. ~~`timeEntries` + `timesheets` domains, `src/lib/time.ts` with unit tests (rounding, unpriced entries, locking), backup versions.~~ Shipped as backup version 22.
2. ~~`/time` with timer, day log and Timesheet; Czech and English, desktop and mobile.~~ Shipped.
3. ~~To invoice flow, Focus suggestion, reminders kind, Studio overview signal.~~ Shipped: invoice lines, the Focus suggestion in the day log (log or dismiss, never saved automatically), the stale-unbilled reminder kind and the Today banner.

## Risks

- Timers across devices: v1 is per-device; the running timer is a settings flag, not synced state.
- Rounding: half-up per entry matches Czech invoice convention and is documented on the line.
