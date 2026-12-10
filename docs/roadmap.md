# Roadmap

## Available on main

Merged code is listed here even when it needs deployment configuration. See [remaining release work](#remaining-release-work) before enabling services.

| Area | What works today |
| --- | --- |
| Daily planning | Installable offline-first PWA with Today priorities, week agenda and a cross-module radar of due bills, renewals, expirations, birthdays, follow-ups and site outages, Tasks list/board/calendar, subtasks and repeating tasks, linked Markdown notes, habits and goals, Focus timer, and daily and weekly reflection notes. |
| Markets | Finance supports custom watchlist tickers, live quotes, charts and indicators, portfolio tracking and price alerts. Today can pin up to four instruments, including custom tickers, and labels cached quotes as last known. Market Calendar shows upcoming earnings and dividends for covered tickers and this week's U.S. and euro-area economic releases. |
| Personal finance | Budget has monthly category limits and bank CSV import. Subscriptions show upcoming charges that can be booked into Budget. Invoices track issued invoices, due dates and payments, with income by currency and CSV export. |
| Payment matching | Monthly Close suggests a full incoming Fio or CSV payment when its structured variable symbol, amount and currency match exactly. Confirm or undo without changing the bank movement. Reimporting a CSV can fill missing fields only on an unambiguous row known to come from CSV. Imports that predate provenance are kept separate; reconcile any duplicate manually. Fio adds missing references when it downloads those movements again. Partial, excess and ambiguous payments stay manual. |
| Personal records | Journal tracks daily entries and mood; Health tracks sleep, weight and workouts, with Apple Health ZIP/XML import and a column-mapped watch CSV import; Learning tracks books, articles and spaced flashcard review; People tracks contacts, birthdays and reach-outs; Documents tracks expiry and renewal dates. |
| Cashflow and forecast | One plan per currency: opening balance, minimum reserve and a 3, 6 or 12 month outlook built from paid and unpaid invoices with a late-payment likelihood, active jobs, offers weighted by acceptance chance, subscriptions, the expense baseline, contract retainers, tax advances and asset instalments. Runway, the day the balance drops below the reserve, and scenarios that exclude a job or assume an offer is accepted without touching the source records. |
| Taxes and insurance | A Czech OSVČ tax year: income from paid invoices converted with the year's stored rate, expenses from marked Budget categories plus deductible Expenses and the mileage write-off, and a line-by-line comparison of actual expenses, flat-rate expenses and the flat-rate tax with the cheapest marked. Obligations calendar, filing checklist, tax reserve and the VAT registration threshold watch. Rates and deadlines live in versioned, sourced rule files per year. |
| Official records | Profile filled in once (IČO, DIČ, accounts, insurer, household), proof packets per purpose assembled from documents, generated income confirmations and manual ticks, and a submission log with response deadlines. The accountant packet builds Pohoda XML, ISDOC, CSVs and the receipts into one ZIP for a quarter or a year, and a locked period makes its invoices, expenses and transactions read-only. |
| Client work | Clients brings each client's quotes, jobs, invoices, tracked hours and timeline onto one page with outstanding, overdue and effective-rate figures. Quotes calculate work, expenses, time buffer, discount and margin, produce a client-safe text, track follow-ups and win rate, and convert an approved quote into a fixed-price job. Jobs record work logs, mapped CSV import, forecasts, evidenced extra-work decisions and a client-safe billing brief. |
| Time and expenses | Time runs one timer at a time, logs entries against a job at its hourly rate, shows the day's gaps and overlaps, and turns billable hours into a locked timesheet and then into invoice lines. Expenses capture receipts with an optional attachment, per-currency totals, deductible and reimbursable flags, booking into Budget, and a quarter packet of CSV rows plus receipt files. |
| Contracts and logbook | Contracts track the signed file, terms, notice and renewal deadlines and recurring obligations per client, and add retainer income to the Cashflow outlook. The logbook records business, commuting and private drives per vehicle, the business-kilometre share, the CZK write-off from the year's rates, and the audit-ready CSV. |
| Meetings and booking | Meetings keep upcoming and past calls with agenda, minutes notes and client links. Hosts can [publish a snapshot](plans/booking.md#public-booking-in-101) of free slots; guests can request one without an account. |
| Assets and equipment | Equipment with purchase price, supplier, serial, warranty, insurance, linked documents, lease or loan instalments, tax depreciation from the year's rule file, and how much of the cost the linked job margins have covered. Instalments feed Cashflow and Budget; depreciation feeds Taxes. |
| Launch and handover | A launch run snapshots the checklist for one handover and records each check's result, evidence link, waiver reason and linked task. The client summary is a separate allowlist that Studio voice can draft from. |
| Build tools | Snippets keep commands, code, prompts and text one copy away. Project status checks each site's uptime, latency and incidents on this device and lists its latest deploys. GitHub shows one account's pull requests, issues, reviews and contribution graph. |
| Assistant and capture | Czech and English capture understands dates, times, repeats, priority and projects. The local assistant can break down projects and draft weekly reviews. Optional Cloud chat proposes project tasks and drafts editable weekly reviews; applying or saving the result requires approval. Studio voice keeps one written style and drafts inquiry replies, quote follow-ups, invoice reminders, weekly reports and handovers from a template offline or from the model the AI policy allows. My AI in Settings picks the provider each data area may use, records every draft outcome and compares two providers blind. |
| Calendar and reminders | One-way `.ics` export for dated tasks, scheduled habits and meetings. Local notifications cover tasks, habits, subscriptions, birthdays, reach-outs, documents, invoices, tax deadlines, submissions and expiring proofs, warranty and insurance ends, stale unbilled time and a timer left running, contract deadlines and today's meetings while the app is running. The [production Web Push pilot](web-push.md) is opt-in and limited to one account. |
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
| Web Push production pilot | Verify delivery on the enrolled account with the app closed. A healthy status endpoint does not prove delivery to a physical device. |
| Physical iPhone QA | Run the [release checklist](release-checklist.md) on a real iPhone in Safari and as an installed Home Screen PWA. After the pilot is configured, verify closed-app push on iOS 16.4 or newer. |
| Live Supabase and email | Verify workspace sign-in and sync across devices, including the habits/goals opt-in. In the separate portal project, verify delivery of invited email codes, scoped access to private files, report publication, and persistent approval decisions with disposable accounts in two tenants. |
| Live AI | Verify Cloud project plans, weekly reviews and client report drafts against the configured model and quota store. Local browser tests use fixtures, not the deployed provider. |

## Studio modules

All twelve studio modules are on main: the six inspired by YC's Winter 2027 Requests for Startups (cashflow, taxes, official records, studio voice, My AI and assets) and the [next round](plans/next-round.md) of six more (time tracking, expenses, contracts, vehicle logbook, booking and watch/band health import). Cashflow shows a filterable monthly breakdown by source without changing the forecast. Huawei workout JSON has a dedicated importer. Broader Huawei export support (sleep, weight and other archive formats) and optional cloud `expense_read` remain follow-ups. The reserve warning is already in Smart Radar; cloud `tax_explain` and local receipt OCR already exist. The WebGPU model remains unsupported until a runtime is bundled and measured on a device.

## Later

- Native iOS after the PWA is complete, reusing the data model and sync.
