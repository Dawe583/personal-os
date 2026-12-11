# Studio modules plan (YC W27)

Architecture plans for the six studio modules proposed for Czech and Slovak freelancers and small studios, each inspired by a theme from the [YC Requests for Startups, Winter 2027](https://www.ycombinator.com/rfs). All six are shipped on main; each plan records the architecture as built and the slices that remain. [roadmap](../roadmap.md) lists what is on main.

| # | Module | Route | Plan | State |
| --- | --- | --- | --- | --- |
| 1 | Cashflow and forecast (Cashflow a prognóza) | `/cashflow` | [cashflow.md](cashflow.md) | Shipped ([#65](https://github.com/Dawe583/personal-os/pull/65) merged); source-filtered monthly breakdown shipped ([test](../../e2e/cashflow.spec.ts)) |
| 2 | Taxes and contributions (Daně a odvody OSVČ) | `/taxes` | [taxes.md](taxes.md) | Shipped |
| 3 | Official records (Úřední složka) | `/records` | [records.md](records.md) | Shipped |
| 4 | Studio voice (Hlas studia) | Assistant, Settings | [studio-voice.md](studio-voice.md) | Shipped |
| 5 | My AI (Moje AI) | Settings → AI | [my-ai.md](my-ai.md) | Shipped; in-browser model still experimental |
| 6 | Assets and equipment (Majetek a vybavení) | `/assets` | [assets.md](assets.md) | Shipped |

Launch and handover (Spuštění a předání, [#64](https://github.com/Dawe583/personal-os/pull/64)) is not one of the six, but Studio voice drafts its handover e-mail.

Hardware, space, robotics and data-centre RFS themes do not fit a personal or studio OS and are left out.

## Order and parallel work

At most three sessions work on Personal OS at once.

1. **Wave 1, money.** Cashflow (#65) and Taxes landed in parallel; Studio voice was the third because it touches only the Assistant and its call sites.
2. **Wave 2, paperwork and writing.** Official records followed Taxes (it exports the tax return as proof of income). Studio voice finished here.
3. **Wave 3, own AI and assets.** My AI followed Studio voice (it implements the drafting interface Studio voice introduces). Assets came last; it feeds Taxes and Cashflow but nothing depends on it.

Dependencies between plans are contracts, not prerequisites: each module ships on its own and lights up the integration when the other side lands.

```
Invoices ─┬─> Cashflow ──────────────┐
Budget ───┼─> Taxes ──> Records      ├─> Studio overview (Today)
Jobs ─────┤      ^                   │
Offers ───┘      └── Assets ─────────┘
Assistant ──> Studio voice ──> My AI
```

## Rules every module follows

These repeat what the existing Jobs, Offers and Cashflow domains already do, so a new module looks like them.

- **Pure domain first.** Rules live in `src/lib/<module>.ts` (or `src/lib/<module>/` when they need several files) as pure functions with Vitest coverage. Views in `src/features/<module>/` call them; nothing in the UI recomputes money.
- **Money and time.** Integer minor units (hundredths) with an ISO 4217 currency, never floats; currencies are never summed together without an explicit, stored rate. Days are local `DayKey` strings. Unknown stays `undefined`, never zero.
- **Storage.** Each new `AppData` field is a side domain in `SIDE_DOMAINS` (`src/lib/store.ts`) with its own IndexedDB key `personal-os:<field>:v1` and a `valid<Thing>` validator, written in the same transaction as the workspace, so an older cached client cannot drop it. A module that needs one object rather than a list stores a one-element list.
- **Backups.** Each new field adds one backup version, validated in `parseBackup`; every older version still restores with the field empty. Versions are assigned in merge order, so the two that collided in planning took 15 (Launches) and 16 (Cashflow). The versions now run to 33, one per domain in the order they landed (16 cashflow, 17 `taxYears`, 18 `paperwork`, 19 `voice`, 20 `aiExamples`, 21 `assets`, 22 time entries and timesheets, 23 expenses, 24 contracts, 25 vehicles and trips, 26 meetings and booking rules, 27 snippets, 28 sites, 29 Finance trades, 30 Budget accounts and envelopes, 31 document scans, 32 local decisions, 33 the unified inbox). A new plan still says "next backup version", never a number.
- **Field names.** Check `AppData`, `FinanceBackup` and `FocusBackup` before naming a field. `quotes` is market prices, `offers` is inquiries, `cashflow` is cashflow plans. The fields these plans reserved now exist: `taxYears`, `paperwork`, `voice`, `aiExamples`, `assets`, `timeEntries`, `timesheets`, `expenses`, `trips`, `vehicles`, `contracts`, `meetings` and `bookingRules`.
- **Sync.** New domains stay local; they are not added to account sync or the client portal. Anything sent to the portal or the cloud goes through an explicit allowlist function (like `offerClientText`).
- **AI.** AI only proposes. Every draft or explanation is editable, labelled as a draft, and saved or applied only on a user action. Cloud requests carry only the fields the feature lists, through `/api/assistant` with its token, quota and caps.
- **Offline.** Each new route is added to `ROUTES` in `public/sw.js` and works cold-offline; only cloud AI and optional rate fetches need the network.
- **UI.** HeroUI v3 with the custom Apple theme, Phosphor identities through `src/components/icons.tsx`, sentence-case card headings, responsive down to phones (dialogs become sheets). Import each newly used HeroUI component's CSS in `src/app/globals.css`.
- **Language.** Czech and English strings in `src/lib/locales/`; Czech is the primary audience, so Czech terms come first in the design.
- **Reminders.** Deadlines feed `lib/reminders.ts` with their own kind, so they arrive with the existing daily digest rather than as a second notifier.
- **Tests.** Unit tests for every rule; Playwright desktop and mobile for each screen, including an offline reload and a backup round trip. Recorded browser tests and Devin Review before merge.

## Studio overview on Today

Shipped as the Smart Today radar: one card on Today instead of a stack of one-line module banners. `src/lib/radar.ts` exports `radarItems(data, today): RadarItem[]`, built from the modules' own pure selectors (invoices, subscriptions, documents, taxes, records, assets, people, contracts, offers, cashflow, Project status). Items sort into `now` (overdue, due today, site down), `soon` (this week) and `later` (next 30 days). Done marks the invoice paid or logs a touch where that is the real action; otherwise done and snooze are stored on the device only (`personal-os:radar-hidden:v1`), keyed per occurrence so the next due date comes back. Cashflow's reserve breach is a `reserve` item from `cashflowSignals`, keyed by the day it happens, so Today has no separate warning banner; the banners without a date (unbilled time, meetings, expenses, at-risk jobs) stay as they are.

## Tickets and delivery

Each module's plan ends with delivery slices. A slice is one reviewable unit (domain and tests, then UI, then integrations); a module can ship as one PR whose commits follow the slices, or as several PRs when a slice grows past what one review can cover.
