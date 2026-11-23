# Next round of modules

Architecture plans for the round after the six YC W27 studio modules: what saves Czech and Slovak freelancers and small studios the most work now that cashflow, taxes, records, studio voice, My AI and assets are planned or shipped. These are plans, not shipped features; [roadmap](../roadmap.md) lists what is on main.

| # | Module | Route | Plan | Why this rank |
| --- | --- | --- | --- | --- |
| 1 | Time tracking and timesheets (Výkazy práce) | `/time` | [time.md](time.md) | The biggest monthly chore — turning hours into invoice lines — and it feeds Jobs, Invoices and Cashflow that already exist. |
| 2 | Expenses and receipts (Výdaje a účtenky) | `/expenses` | [expenses.md](expenses.md) | Receipt capture kills the quarterly shoebox; Taxes' actual-expenses regime is only half-useful without it. |
| 3 | Contracts (Smlouvy) | `/contracts` | [contracts.md](contracts.md) | Closes the offer→signed gap and gives Cashflow its missing recurring-revenue source; no existing module tracks obligations. |
| 4 | Vehicle logbook (Kniha jízd) | `/trips` | [mileage.md](mileage.md) | Small surface, uniquely Czech/Slovak sell — the audit-ready trip log no generic tracker produces. |
| 5 | Meetings and booking (Schůzky a rezervace) | `/meet` + `/meet/<slug>` | [booking.md](booking.md) | Highest sellability (a public booking page) but the largest surface and the first public page; also delivers the shared calendar picker #73 left open. |
| 6 | Watch and band import (Import z hodinek) | `/health/import` | [device-import.md](device-import.md) | Smallest scope, fully independent — an adapter over the existing Apple Health pipeline; ships whenever a slot is free. |

## Order

At most three sessions work on Personal OS at once; dependencies between plans are contracts, not prerequisites.

1. **Wave 1, billable work.** Time tracking first — every freelancer bills hours. Expenses runs in parallel (separate domain).
2. **Wave 2, paperwork.** Contracts (needs nothing from wave 1), Mileage (needs the Taxes rule-file format, already specified).
3. **Wave 3, surfaces.** Booking last — its public page wants the polish settled — and Device import fits anywhere.

```
Jobs ──┬─> Time ──> Invoices                Offers ──> Contracts ──> Cashflow
Focus ─┘                                   Expenses ──> Taxes ──┬─> Mileage
Apple/Huawei/Garmin ──> Health import      Budget ──────────────┘
Meetings ──> Calendar picker (shared UI)
```

The shared rules from [README](README.md#rules-every-module-follows) apply unchanged — pure domain, minor units, side domains with backup versions, AI only proposes, offline-first, HeroUI v3 Apple theme, Czech-first strings, reminder kinds, Studio overview signals. Field names reserved by these plans: `timeEntries`, `timesheets`, `expenses`, `trips`, `vehicles`, `contracts`, `meetings`, `bookingRules`.
