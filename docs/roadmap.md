# Roadmap

## Available on main

Merged code is listed here even when it needs deployment configuration. See [remaining release work](#remaining-release-work) before enabling services.

| Area | What works today |
| --- | --- |
| Daily planning | Installable offline-first PWA with Today priorities, week agenda and a cross-module radar of due bills, renewals, expirations, birthdays, follow-ups and site outages, Tasks list/board/calendar, subtasks and repeating tasks, linked Markdown notes, habits and goals, Focus timer, and daily and weekly reflection notes. |
| Markets | Finance supports custom watchlist tickers, live quotes, charts and indicators, portfolio tracking and price alerts. Today can pin up to four instruments, including custom tickers, and labels cached quotes as last known. Market Calendar shows upcoming earnings and dividends for covered tickers and this week's U.S. and euro-area economic releases. |
| Personal finance | Budget has monthly category limits and bank CSV import. Subscriptions show upcoming charges that can be booked into Budget. Invoices track issued invoices, due dates and payments, with income by currency and CSV export. |
| Personal records | Journal tracks daily entries and mood; Health tracks sleep, weight and workouts; Learning tracks books, articles and spaced flashcard review; People tracks contacts, birthdays and reach-outs; Documents tracks expiry and renewal dates. |
| Assistant and capture | Czech and English capture understands dates, times, repeats, priority and projects. The local assistant can break down projects and draft weekly reviews. Optional Cloud chat proposes project tasks and drafts editable weekly reviews; applying or saving the result requires approval. |
| Calendar and reminders | One-way `.ics` export for dated tasks and scheduled habits. Local notifications cover tasks, habits, subscriptions, contacts, documents and invoices while the app is running. The [Web Push pilot](web-push.md) adds a generic daily check-in with the app closed; it is off in production. |
| Sync and backup | Optional Supabase sync covers projects, tasks and notes with per-record conflict handling. Habits and goals have separate server availability and per-device opt-in. Backups can be exported with password encryption. |
| Integrations | Optional OpenTerminal embed in Finance and an Oh My Pi collaboration client for an existing room. Both require a network connection. |

## Agency Client Portal

The portal is on main and does not depend on Web Push or workspace sync. `/portal/demo` uses sample data and no account. Private portals require a separate Supabase project and invited accounts.

- The [portal foundation](agency-portal.md) gives each client a branded view of project status, deliverables and private files.
- [Weekly reports](agency-portal.md#send-a-weekly-report) use selected project tasks and notes for an editable AI draft. Only the report the agency explicitly publishes appears in the client's portal.
- [Deliverable approvals](agency-portal.md#review-a-deliverable) let designated reviewers approve delivered work or request changes with feedback. Agency members see the outcome. Automated overdue reminders are a separate follow-up.

## Remaining release work

| Work | What remains |
| --- | --- |
| Web Push production pilot | Await David's approval before [provisioning](web-push.md#provision-after-approval). Configure the migration, keys, scheduler and single pilot account, then verify delivery with the app closed. Local checks do not prove device delivery. |
| Physical iPhone QA | Run the [release checklist](release-checklist.md) on a real iPhone in Safari and as an installed Home Screen PWA. After the pilot is configured, verify closed-app push on iOS 16.4 or newer. |
| Live Supabase and email | Verify workspace sign-in and sync across devices, including the habits/goals opt-in. In the separate portal project, verify delivery of invited email codes, scoped access to private files, report publication, and persistent approval decisions with disposable accounts in two tenants. |
| Live AI | Verify Cloud project plans, weekly reviews and client report drafts against the configured model and quota store. Local browser tests use fixtures, not the deployed provider. |

## Planned studio modules

Architecture plans for six studio modules inspired by YC's Winter 2027 Requests for Startups (cashflow, taxes, official records, studio voice, own AI and assets) are in [plans](plans/README.md). Cashflow is in review; the others are not built yet. The [next round](plans/next-round.md) plans six more: time tracking, expenses, contracts, vehicle logbook, booking, and watch/band health import.

## Later

- Native iOS after the PWA is complete, reusing the data model and sync.
