# Architecture

Personal OS is a Next.js App Router application with a local-first workspace and a separate online-only agency portal. Workspace routes prerender a static shell; workspace reads and writes happen in the browser. Market data, optional cloud AI, account sync and Oh My Pi collaboration use the network.

```
src/
  app/                    routes, portal layout, and assistant, market and Web Push APIs
  components/shell/       sidebar, dock, page frame, command palette, quick capture
  components/ui/          design-system primitives
  features/<module>/      module UI, local state and domain helpers
  lib/
    types.ts              data model
    domain.ts             pure state transitions and queries (tested)
    dates.ts              day keys, streaks, completion rates (tested)
    <module>.ts           one pure domain per module, e.g. cashflow.ts, jobs.ts (tested)
    assistant.ts          on-device assistant (tested)
    store.ts              Zustand store + IndexedDB persistence
    seed.ts               sample workspace
    locales/              cs and en dictionaries
public/                   service worker, web app manifest, icons
```

## Data

- One Zustand workspace store holds thirty-two domains plus settings: projects, tasks, notes, habits, goals, local assistant chat, Budget (including subscriptions), Journal, Health, Learning, People, Documents, Invoices, Jobs, Quotes, Cashflow, taxes, official records, launches, Studio voice, AI examples, assets, time entries, timesheets, expenses, contracts, vehicles, trips, meetings, booking rules, snippets and site checks. Finance and Focus use separate device stores.
- Every change is written to IndexedDB (`idb-keyval`), debounced by 250 ms and flushed when the tab is hidden. Reads never touch the network. Each workspace field is its own record (`personal-os:<field>:v1`, e.g. `personal-os:tasks:v1`); `personal-os:v1` holds only `{ format: 2, stamp }`. A save writes just the fields whose value changed since the last read or write, plus the stamp, in one transaction, so its cost follows the edited domain rather than the whole workspace.
- A workspace saved by an older version as one whole record in `personal-os:v1` is read as before and migrated by the first save, which writes every field and the new stamp record atomically. Older cached clients cannot read the new format (they show the read error and retry) and their saves conflict, so they never overwrite it. In-memory backups and account sync are unaffected.
- Days are stored as local `YYYY-MM-DD` keys, so a habit ticked at 23:30 stays on that day in any time zone.
- Business rules live in `lib/domain.ts`, `lib/dates.ts` and the roughly thirty pure domain modules beside them (`cashflow.ts`, `jobs.ts`, `offers.ts`, `taxes/`, `paperwork.ts`, `voice.ts`, `ai/`, `assets.ts`, `time.ts`, `expenses.ts`, `contracts.ts`, `trips.ts`, `meetings.ts`, `ics.ts`, `radar.ts` and the rest) as pure functions. The store and the assistant both call them, and the unit tests cover them directly.
- A change still waiting for the debounce when the page closes or reloads is also written synchronously to `localStorage` (`personal-os:v1:journal`) and recovered on the next load, unless another tab has saved since.
- A tab flushes pending writes on blur and announces saves on a `BroadcastChannel`. Other tabs without pending edits reload the saved workspace. The IndexedDB transaction checks the prior workspace stamp and refuses stale writes rather than merging or overwriting them; optional account sync below merges per record.
- Settings → Backup exports one versioned JSON file, optionally protected by a password. It includes the workspace, Finance holdings, price alerts, custom tickers and Today pins, and completed Focus history. Imports are validated before replacing data.

## Subtasks and repeating tasks

- A task may carry `subtasks` (`{ id, title, done }`) and a `recurrence` (`daily`, `weekdays`, `weekly`, `monthly`; missing or `none` means it does not repeat). Both are optional, so workspaces and backups written before they existed load unchanged.
- Completing a repeating task, from a checkbox, the task dialog or a board drop, goes through `rollOver` in `lib/domain.ts`: it files the next occurrence (same title, note, priority, project and recurrence, checklist cleared) and the finished one stops repeating, so reopening and completing it again cannot file a duplicate. Undo in the completion toast restores the task and removes the occurrence it filed.
- The board (`features/tasks/KanbanBoard.tsx`) shows a working copy of the columns while a card is in the air: `hoverLayout` in `features/tasks/board.ts` moves the card into the column it hovers, and the drop writes that position once through `moveTask`. A project or a quick filter may hide tasks, so `dropTarget` places the card next to its visible neighbour in the full column instead of by its index on screen. Mouse and touch use separate sensors; a single pointer sensor claims a finger first and then loses it to scrolling.
- Quick filters (`features/tasks/filters.ts`) narrow the project on screen in the list, board and calendar. They are view state and are not stored.
- "Roll unfinished to tomorrow" is `rollToTomorrow` in `lib/domain.ts`: open tasks due today or earlier get tomorrow's date. It returns the changed dates, and `restoreDue` puts them back unless a date was edited again in the meantime.
- `nextDue` in `lib/dates.ts` keeps the rhythm of the old due date (same weekday; monthly tasks retain their original day of month and clamp to shorter months) and always lands after today, so finishing a long-overdue task does not file another overdue one.
- Backup version 4 added subtasks and recurrence; version 34 preserves the original monthly day after clamping. Earlier versions still restore.

## Note templates, link autocomplete and export

- `features/notes/templates.ts` holds the four templates in Czech and English. A day has one daily note, so picking that template again opens it; the others get a title no note has yet, which keeps `[[links]]` unambiguous.
- `features/notes/wikilink.ts` finds the unfinished `[[link` at the caret (never inside code), ranks the notes to offer and inserts `[[Title]]`. `caret.ts` measures where the popover goes.
- `features/notes/export.ts` writes one note as Markdown with YAML frontmatter (`title`, `tags`, `updatedAt`, and `url` for a bookmark).

## Focus timer and calendar

- `lib/focus.ts` holds the timer rules as pure functions (25 / 5 / 15 minute presets, start, pause, reset, finishing a session, the long break after every fourth one). The clock counts down from a stored deadline, so it stays right across reloads and sleeping tabs.
- `features/focus/state.ts` keeps the timer, linked task and session history in `localStorage` (`personal-os:focus:v1`). Backups include completed sessions but not the running timer. Open tabs follow each other through the `storage` event, so a session is counted once.
- `FocusCard` is the control on Today; `FocusPill` floats over the other routes while a session runs or is paused, and also drives the tick and the completion toast.
- `lib/calendar.ts` builds the month grid for the Tasks calendar (whole weeks from `settings.weekStartsOn`) and groups tasks by due date. `settings.tasksView` keeps the last list, board or calendar layout in the workspace.

## Rendering

The app uses Cache Components. The server prerenders only the shell; modules render after the store has hydrated from IndexedDB, which also keeps `new Date()` out of the prerender. A small inline script applies the saved theme and accent before first paint.

## PWA

- `public/manifest.webmanifest` describes the installable app; icons are generated by `npm run icons`.
- `public/sw.js` precaches workspace route shells on install, serves workspace navigations network-first with the cached shell as fallback, and caches hashed static assets cache-first. It skips `/api/*`, `/portal` and `/portal/*`; it does not serve portal pages or private files from the cache.
- The worker registers in production only, and not at all when the build sets `NEXT_PUBLIC_DISABLE_SW=1`.

## Assistant

`lib/assistant.ts` answers a fixed set of intents on-device. The Assistant's searchable Notes picker explicitly selects up to five notes in view state, never in workspace persistence. The note editor links to `/assistant?note=<id>` to preselect one note; search params are read below Suspense for Cache Components. While notes are selected, `lib/note-context.ts` provides local summaries (title, heading/excerpt, tags, word count and open checklist), keyword-overlap answers with title citations, and proposed summary notes or up to eight checklist tasks. Fenced/indented code is excluded from checklist extraction and retrieval. This always works without cloud configuration.

The opt-in cloud assistant uses its own in-memory transcript, never historical local messages. Only explicitly selected notes are attached as `{title, body}`, capped at five notes, 200 title characters and 6000 body characters each. The UI discloses the count and truncation; changing selection clears cloud chat so earlier note excerpts are not resent after deselection, but keeps the access token in memory. Leaving cloud chat clears both transcript and token. Other notes and portfolio summaries are never attached; workspace data goes only as module summaries the user shares online (see below). The endpoint strictly validates chat, locale and optional notes (including rejecting unknown keys), requires a deployment access token, enforces shared request quotas, caps input/output, and validates proposed actions. Selected notes are delimited as untrusted JSON reference data in the system prompt, never instructions. The request byte limit accommodates maximum-size UTF-8/JSON-escaped note and chat payloads.

`lib/assistant-scope.ts` gives the assistant cross-app context. The **Context** picker has per-module toggles (tasks, calendar, notes, habits, finance, health, people, documents, jobs and invoices), stored on the device: read locally defaults on and share online defaults off, and a module can only be shared online if it can also be read locally. Each module becomes a capped list of plain summary lines (`{module, items}`, at most 30 items of 240 characters each). The summaries leave out calendar feed URLs, tokens, IBANs, document numbers, phone numbers, emails, private notes and record ids. The local assistant answers agenda and keyword questions from them, and `expense <amount> [currency] <vendor>` proposes an expense, all offline. Cloud chat attaches only the modules shared online. The endpoint rejects unknown modules, duplicates, extra keys and over-limit lines, and wraps the summaries as untrusted JSON. Proposed expenses (validated minor-unit amount, ISO currency, known category) are saved only when the user approves them.

**Plan a project** in cloud chat prepares an editable prompt; opening it does not send anything. The model can suggest an ordered set of tasks with next steps without reading the workspace. The assistant only **proposes** actions (`add_task`, `add_note`, `add_expense`); the usual store commands run only on approval. Approved cloud planning tasks go to the inbox and keep the proposed next steps in the task note.

**Draft a weekly review** sends a separate request with the user's reflection, app language and any notes they explicitly include. No chat history or other workspace data is attached. The model returns one editable Markdown note draft, not actions. Nothing is saved until the user selects **Save review to Notes**; the local weekly overview still works offline.

## Agency Client Portal

- **Boundary.** `/portal` has its own layout and connects to a dedicated Supabase project using a publishable key, not the workspace sync project or store. Email code sign-in does not create accounts. Row-level security checks client membership for project data and for private Storage objects with matching file metadata. A portal URL is not a permission.
- **Weekly reports.** The workspace's **Assistant → Client reports** composer sends selected project tasks and notes, project name, week and locale to the assistant endpoint. The draft stays in the composer. Only an invited agency account with a publisher grant can publish the edited text, one report per client and week. Clients can read only their own published reports.
- **Approvals.** Membership grants read access to approval requests and outcomes. A separate reviewer grant allows a client reviewer to insert one decision for a requested, delivered item. Requests for changes require feedback. Authenticated users cannot edit or delete decisions; a revised deliverable gets a new record. Agency observers see the decision and feedback without write access.
- **Verification.** `/portal/demo` uses sample data and never persists decisions. Local PostgreSQL tests verify tenant and role boundaries; recorded Chromium tests use synthetic accounts. See [portal setup](agency-portal.md) and the [outstanding live checks](roadmap.md#remaining-release-work).

## Finance and market data

The market modules use Next.js route handlers to fetch from fixed upstream providers. Clients send ticker symbols or search terms, not upstream URLs:

| Route | Returns |
| --- | --- |
| `GET /api/market/quotes?symbols=SPX,XAUUSD,BTCUSD` | Live quotes with source, venue, currency, unit, time, change basis, staleness and sparkline closes; per-symbol errors do not fail the batch |
| `GET /api/market/history?symbol=AAPL&range=3M` | OHLCV bars for `1D`, `1W`, `1M`, `3M`, `1Y` or `ALL`, with indicator warm-up bars before `visibleFrom` |
| `GET /api/market/search?q=nvid` | Ticker lookup for user-added instruments |
| `GET /api/market/macro` | Official macroeconomic readings for the Finance Overview |
| `GET /api/market/calendar?symbols=AAPL,MSFT` | Earnings and dividends for covered tickers and the week's U.S. and euro-area releases |

`features/finance/market/` holds the pieces: `types.ts` is the contract shared with the UI, `instruments.ts` maps ids to feeds, `normalize.ts` turns provider payloads into that contract and rejects anything that is not market data, `cache.ts` deduplicates requests and serves the last good value (marked stale) when a refresh fails, and `service.ts` ties them together. Errors are JSON with a code (`bad_request`, `unknown_symbol`, `no_data`, `rate_limited`, `timeout`, `upstream`).

Sources, all public and keyless:

| Instruments | Feed | Notes |
| --- | --- | --- |
| S&P 500, Nasdaq 100, US stocks and ETFs, user tickers | CNBC quote and bar feeds | Daily and weekly volume only; the feed's intraday volume does not reconcile with the daily total and is dropped |
| Gold, silver | CNBC spot feed (`XAU=`, `XAG=`) | Spot prices in USD per troy ounce, 24-hour change from the feed's own bars |
| US Dollar Index | CNBC (`.DXY`, ICE) | The index itself |
| BTC, ETH and other USD pairs | Kraken spot OHLC | At most 720 bars per interval; older history is flagged as truncated, not filled from another venue |
| US stocks and Nasdaq 100, when CNBC is down | Nasdaq quote API | Quotes and daily bars only; the response names the source |

Gold, silver and the dollar index never fall back to ETFs. If a user adds GLD, SLV, UUP or a similar fund, it is priced as that fund and badged as an ETF proxy everywhere it appears.

`features/finance/indicators.ts` computes indicator series with `null` during warm-up. The chart is TradingView Lightweight Charts v5; the Ichimoku cloud and Bollinger fill are drawn by a small series primitive. Custom watchlist tickers, chart preferences and Today pins live in `features/finance/state.ts`. Today can pin built-in or custom instruments and shows last-known quotes from its device cache when fresh data is unavailable. Finance has separate Markets, Overview and optional OpenTerminal tabs.

Market Calendar combines eligible stocks and funds from the watchlist with portfolio symbols. The endpoint caps lookups and can return partial results when a provider fails.

## Fixed-price jobs

`lib/jobs.ts` validates the job domain and calculates the approved price/plan, actual plus remaining minutes, forecast cost and project margin. Money is integer hundredths in CZK, EUR, USD or GBP; time is integer minutes. Original scope, price, time, deadline and cost assumptions are immutable through store actions. Later forecasts are separate; each work entry snapshots its cost rate, and a missing rate or remaining estimate means unknown, not zero. Logging work does not automatically reduce the remaining estimate.

An extra-work proposal affects price, planned minutes and deadline only after a recorded approval with evidence and timestamp. A decision cannot be overwritten or removed independently. This is a manual record of the client's documented consent, not an electronic signature. Jobs are independent of Tasks and Focus; neither creates or deletes work entries.

`/jobs` is precached; `?job=<id>` opens even a newly created job offline. Jobs use the same IndexedDB, cross-tab persistence, recovery journal and version-13 backups as the workspace. Older backups restore without jobs. They are not part of account sync or the client portal. Internal work CSV includes rates and notes; the client billing brief uses an explicit allowlist of agreed scope, approved extras, prices and deadline. It neither creates an invoice nor records payment.

CSV import requires a header row, mapped ISO date and whole-minute columns, and an optional description. Preview reports ready/duplicate/invalid rows, with a bounded visual preview. The commit rechecks current work and capacity (5,000 entries per job); imported rows use the current cost rate. No new server or database migration is needed.

Jobs also have a companion IndexedDB record (`personal-os:jobs:v1`), written atomically with the workspace and read in the same transaction. Since per-domain storage this is the Jobs record itself; before it, it preserved Jobs when a cached pre-Jobs client saved only its known fields. Such an old client's “clear all” cannot distinguish domains it never knew; Jobs deliberately survive that operation. Use current Settings to erase the whole workspace, including both Jobs copies. An empty legacy payload is not treated as deletion intent because it is indistinguishable from deleting the last legacy task. This is an accepted mixed-version limitation, not a cloud backup. Internal CSV exports carry a versioned JSON note cell so spreadsheet formula protection does not conflate literal apostrophes with escaped notes. Completion stops remaining labor but retains entered total direct expenses; reopening restores the saved remaining-work estimate.

## Quotes

`AppData.offers` (`src/lib/offers.ts`) holds inquiries and their calculations; the field is not named `quotes` because backups already use that key for market prices. Status moves `open → sent → approved | declined`; `sent` can be revised back to `open`, decisions are one-way and need a note. Edits are only accepted while `open`, so a sent quote stays evidence of what the client saw. Totals apply the time buffer to hours and work price, then the discount; margin stays unknown until an internal hourly cost is set. `offerClientText` is an allowlist without the inquiry, internal cost, rates, buffer or margin. `convertOffer` creates one active Job whose baseline is the approved price, buffered hours, scope plus item list, hourly cost, expense cost and delivery date, and links it via `jobId`. Offers are stored beside the workspace under `personal-os:offers:v1` (like jobs) so older cached clients cannot drop them; backup version 14 adds them and older backups restore with none.

## Cashflow

`lib/cashflow.ts` forecasts one currency at a time. `forecastCashflow(data, plan, scenario, extraEvents)` returns the monthly rows, the dated events, the daily balances, the unpaid-invoice risks and the job and offer rows; `latePaymentRisk` and `offerAcceptance` are smoothed local frequencies that report their sample size, not an AI score. `upcomingReserveBreach` finds the first day the balance falls under the plan's reserve and ignores breaches already in the past. `AppData.cashflow` holds one plan per currency (opening balance, reserve, horizon, scenario selections) under `personal-os:cashflow:v1`, backup version 16. There is no currency conversion: other currencies are listed as excluded rather than summed. Tax advances, asset instalments and contract retainers arrive as `extraEvents` from the modules that own them, so the forecast only adds what it is handed.

## Taxes

`lib/taxes/` separates rules from calculation. `rules/cz-<year>.ts` is a versioned, sourced `TaxRules` file per tax year, read through `ruleFor(year)` and `ruleYears()`; a year without a file shows its numbers and no calculation, and no rate is ever carried over. `calc.ts` is pure: `yearIncome` converts paid invoices with the year's stored rate and lists what it cannot convert, `yearExpenses` sums the negative Budget transactions in the marked categories, `compareRegimes` returns each regime's `TaxLine[]` with the formula and inputs that explain it, `obligations` dates the filings and advances (a weekend or Czech public holiday moves to `nextWorkingDay`), and `reserveShare`, `vatWatch` and `taxEvents` cover the reserve, the VAT threshold and the Cashflow events. `AppData.taxYears` keeps one `TaxYear` per year under `personal-os:taxYears:v1`; income and expenses are never copied into it, so editing an invoice updates the year. `features/taxes/TaxesView.tsx` adds deductible Expenses, the vehicle share and the mileage write-off from their own modules, each counted once.

## Official records

`lib/paperwork.ts` holds one `AppData.paperwork` list of four kinds — `profile`, `packet`, `submission` and `lock` — under `personal-os:paperwork:v1`. `packetStatus` resolves each packet item against Documents and returns missing, expiring and ready items, and a linked document deleted since drops the proof instead of staying done; `submissionDue` and `dueSubmissions` drive the response deadline; `setSubmissionStatus` appends to `history` and never rewrites it. `incomeConfirmation` prints a page from paid invoices and the profile, `packetZip` bundles the overview, the proofs and the JSON, and `lib/accountant.ts` builds the accountant packet for a quarter or a year: `pohodaXml`, one ISDOC per CZK invoice, three CSVs and the receipts. `lockOn` is the rule the store applies before any edit — invoices, expenses and Budget transactions dated inside a locked period refuse writes until the lock is removed. The profile never reaches the cloud assistant.

## Studio voice

`lib/voice.ts` keeps one `VoiceProfile` (`AppData.voice`, at most one, `personal-os:voice:v1`): address, greeting, sign-off, length, banned phrases, one template per `VoiceKind` and samples capped at 20 per kind. `features/voice/DraftPanel.tsx` is the only drafting surface, used by Quotes, Invoices, Client reports and Launch and handover: the template path (`templateDraft`, `fillTemplate`) works offline, the model path (`modelDraft` in `lib/ai/run.ts`) goes through the AI policy and the `draft` mode of `/api/assistant`, and `styleLint` returns banned-phrase, address and length warnings for either. A caller passes only its own allowlist as context (`offerClientText`, or an invoice's number, client, amount and due date), never internal cost or margin. Every outcome is recorded as an AI example, and a correction can be saved back as a sample.

## My AI

`lib/ai/policy.ts` is the only gate: `chooseProvider(area, settings, availability)` returns the best provider an area allows that is currently available, falling back to the on-device rules provider, and `chooseModelProvider` does the same for tasks that need a real model. Every task names its area in `TASK_AREA`, and a unit test enumerates the map so a new call site cannot skip the policy. Provider and privacy settings are per-device in `localStorage` (`personal-os:ai:v1`), because a LAN address belongs to one device; they are not in backups or sync. `lan.ts` talks straight from the browser to an OpenAI-compatible server, `cloud.ts` wraps `/api/assistant`, and `webgpu.ts` reserves the in-browser slot: the experimental switch ships, the runtime does not, so the provider reports `unsupported`. `evals.ts` is pure (`exampleScores`, `compareCandidates`, `scoreCompare`), and `AppData.aiExamples` (backup version 20) is included in backups only with the opt-in.

## Assets and equipment

`lib/assets.ts` owns `AppData.assets` (`personal-os:assets:v1`). `assetCharges` lists every dated charge — the purchase, each instalment and the residual with the last one — and `assetTotalCost` adds the instalments and residual to the price, so total cost of ownership is not the price. `instalments` reports what is paid and what is still owed. `bookValue(asset, rules)` reads the depreciation section of the Taxes rule file and returns no schedule when the start year's rules are missing or the asset sits below the tangible-asset threshold. `assetReturn` credits each linked job's margin by its share and reports a job with unknown margin as unknown, never zero. `assetEvents` feeds the Cashflow outlook from the current month onward only, because older charges are sunk cost inside the opening balance. Booking a charge writes a Budget transaction that `isAssetChargeBooked` finds again, so a charge is booked once.

## Time and timesheets

`lib/time.ts` holds `AppData.timeEntries` and `AppData.timesheets` (`personal-os:timeEntries:v1`, `personal-os:timesheets:v1`), while the single running timer lives in `settings.runningTimer` so it never joins backups as a domain. `entryAmount` rounds half-up per entry and returns `undefined` for an entry without a rate, which is shown as unpriced rather than zero; `timesheetTotals` groups by job then day and flags a group holding any unpriced entry; `unbilled` and `staleUnbilled` find hours waiting for an invoice; `dayGaps` reports overlaps and gaps for the day log only. `invoiceLines`, `invoiceTotal` and `invoiceDescription` turn a period into invoice lines and plain text, and a foreign-currency or unpriced line leaves the total unknown. `saveTimesheet` locks its entries through `lockedBy`, so a correction is a new entry, and deleting a draft timesheet unlocks them again.

## Expenses and receipts

`lib/expenses.ts` owns `AppData.expenses` (`personal-os:expenses:v1`); a receipt is an attachment in the existing blob store referenced by `blobKey`, so backups keep the image. `expenseTotals` sums per currency and leaves the VAT total `undefined` while any expense in the set has no VAT; `deductibleTotal` is what Taxes adds to actual expenses; `reimbursable` is the "pay yourself back" list; `uncategorized` is the sort-me signal. `quarterPacket` writes the `;`-separated rows with formula-leading characters neutralised, and `receiptFileName` keeps each receipt name unique and under the filename limit. `bookExpense` reuses an existing Budget transaction for the same expense and refuses a foreign amount, because Budget holds one currency and no rate.

## Contracts

`lib/contracts.ts` owns `AppData.contracts` (`personal-os:contracts:v1`). `activeContracts` counts only signed or running paper, and `contractValue` normalises a total to a monthly equivalent, returning `undefined` when the term is missing. `nextRecurringDate`, `obligationDone` and `obligationsDue` answer "what do I owe this client" per period, so a monthly obligation returns every month instead of disappearing once ticked; `contractDeadlines` adds the notice date (`endsOn - noticeDays`, only with auto-renew) and the end date. `contractCashEvents` adds monthly retainer income to the Cashflow outlook minus invoices already issued for that month, because those are receivables. `uncontractedJobs` is a Today hint above a value threshold, not a block, and `draftContractFromOffer` creates a draft from a quote's work items.

## Vehicle logbook

`lib/trips.ts` owns `AppData.vehicles` and `AppData.trips` (`personal-os:vehicles:v1`, `personal-os:trips:v1`). `businessShare` is business kilometres over all logged kilometres for one vehicle and period, with commuting counted in the total and not as business; `assetBusinessShare` pools every vehicle linked to one asset, so renaming a car cannot move the deduction. `tripCostMinor` and `deductionAmount` read the mileage section of the Taxes rule file and return `undefined` without it, so the log still works while the CZK figure stays hidden; `yearStats` is the annual summary and `exportLogbook` the audit-ready CSV. `vehicleExpenseMinor` scales a deductible expense to the business share, and `vehiclePrivateMinor` is the part Taxes subtracts back when that expense was already booked in full. `vehicleReminders` matches a vehicle document by plate or name token, and `unloggedOdometer` is the missing-reading signal.

## Meetings and booking

`lib/meetings.ts` owns `AppData.meetings` and `AppData.bookingRules` (`personal-os:meetings:v1`, `personal-os:bookingRules:v1`), and `settings.timeZone` records the zone the slot windows are read in. `freeSlots(rule, meetings, tasks, from, to, now, zone)` steps by the slot length inside each weekly window, skips blackout days, past slots and the rule's horizon, and removes any slot colliding with a buffered busy interval — a meeting's full duration or a dated task's half-hour slot, widened by the rule's buffer on both sides and computed DST-aware in the host's zone. `bookingText` writes the confirmation; `meetingsOn`, `upcomingMeetings` and `isUnconfirmed` feed the Today banner and the reminders. `/meet` is precached and `/meet/<slug>` is the public page, which reads the same local store: it books on a device that holds the workspace and says so on a fresh browser rather than pretending to have a server.

## Health import

`features/health/import.ts` is the shared entry: `ImportDay`, the stable `stableWorkoutId`, `parseExportDay` and `parseExportInstant`, `assignSleep` and the caps (64 MB per file, 256 MB of XML, 2 million records). The Apple path is `apple-health.ts` with `apple-health-file.ts`, inflating only `export.xml` and parsing it incrementally with `saxes` in a worker. The watch and band path is `csv-import.ts`: `readCsvHealthFile` streams the CSV, `headerSignature` keys a saved column mapping in `settings.healthImportMaps`, `validMapping` insists on a date column and paired columns, and `workoutKind` folds Czech and English activity names. Both produce the same days, so the preview, merge policy and backup behaviour are unchanged. No Huawei adapter ships: a Huawei watch imports through the generic CSV, or by writing the supported categories into Apple Health.

## Local reminders

`lib/reminders.ts` selects open tasks due today or overdue, scheduled habits not logged today, upcoming subscription charges, today's birthdays, due reach-outs, documents or unpaid invoices that need attention, unfiled tax obligations inside the notice window, submissions past their response deadline and packet proofs expiring before the target date, warranty and insurance ends, stale unbilled time and a timer left running since yesterday, and contract obligations, notice and end dates. Meetings get their own reminder up to an hour before they start (`dueMeetingReminders`). Its daily gate uses local time, defaults to 09:00 and suppresses empty or already-notified days. Open tasks with a time can also trigger a separate reminder once per scheduled date and time. `lib/reminders-device.ts` keeps preferences and delivery claims in `localStorage` under `personal-os:reminders:v1`, separate from workspace backup and sync. Settings requests notification permission only when enabling; denied or unsupported devices stay off.

The shell mounts `ReminderAgent` only after workspace hydration. It checks on mount, every minute, on visibility changes and preference updates. Storage events refresh other tabs; an exclusive Web Lock protects the read/check/write claim, recorded before delivery to prevent duplicate notifications. Secure-context Notifications and Web Locks support are required. A failed delivery is not retried that day. Test reminders do not change the daily claim.

Delivery uses an existing service worker registration's `ready`/`showNotification`, otherwise the Notification constructor. Clicking focuses an existing app window or opens the app. The app or installed PWA must be running to check for local reminders; background tabs can be throttled.

### Closed-app Web Push pilot

The [opt-in pilot](web-push.md) is merged but off in production pending owner approval and configuration. One eligible Supabase account can enroll supported installations without enabling workspace sync. The server stores the subscription and schedule, not workspace data. Supabase Cron calls the protected dispatch route, which claims due slots and sends a generic daily check-in. The service worker displays the push without reading the workspace. An enrolled device still uses local timed task reminders. Local tests cover scheduling and enrollment, not live push delivery or physical iPhone behavior.

## Calendar export

`lib/ics.ts` builds an RFC 5545 calendar locally, with CRLF records, UTF-8-safe 75-octet folding, escaped text and stable task/habit UIDs. Open dated tasks become all-day events unless they have a time, in which case they become 30-minute events at that local time. Task recurrence rules and notes/project names are included. Active habits recur on their scheduled weekdays, starting with the next matching day on or after today (and never before creation). Empty schedules and invalid dates are omitted. Callers can exclude habits or opt into dated goals with `CalendarOptions`; goals are excluded by default.

Settings and the Tasks calendar toolbar download `personal-os.ics` as `text/calendar`. Both export the whole workspace, regardless of Tasks filters. This is a one-way snapshot for manual import, not a subscription or sync; future edits and completions do not update imported events. No data leaves the device during export.

## Sync between devices

Optional for projects, tasks and notes. Habits and goals require server availability and separate opt-in on each device. The store stays the single local write path; other workspace domains do not sync. The sync project is separate from the portal project.

- **Server** (`supabase/migrations/*_sync.sql`). One row per record in `sync_records (owner, kind, id, rev, data)`; `data` is null for a deletion, which stays as a tombstone. Each account has its own revision counter in `sync_owners`. Clients read their rows through row-level security and write only through the `sync_push` function, which locks the account's counter, applies an op only if its `base` revision still matches the stored one, and records the op id in `sync_ops` so a retried request is answered without writing again. A stale op gets the stored copy back instead.
- **Engine** (`engine.ts`, pure). Local edits are captured by diffing the workspace against what the device last told the server, into an outbox of ops with stable ids. An op is frozen with its base revision when first sent. Pull reads records above a cursor. A record changed on both sides is merged three-way against the last agreed copy (`merge.ts`): different fields combine, tags merge as a set, checklist items merge by id, and the same field changed differently becomes a conflict the user resolves in Settings. Server revisions, not device clocks, decide what is newer.
- **Runtime** (`client.ts`). Syncs on load, after edits (1.5 s debounce), on focus, when the device comes online and every 30 s while visible, one tab at a time through the Web Locks API. Sync state (cursor, confirmed revisions, outbox, conflicts) is kept in IndexedDB under `personal-os:v1:sync`. The Supabase client is loaded only on builds that set the project variables.
- The next occurrence of a repeating task gets an id derived from the finished task, so two devices completing the same occurrence file one next task.

### Habits and goals

- `sync_extra_*` uses independent records, revisions and outbox state. Older clients still see only projects, tasks and notes. Server availability is disabled by default and checked on every extension RPC along with the authenticated account ID.
- Habit check-ins merge as a set of local calendar days. Goal milestones merge by ID. Goal progress is an absolute value; competing values, incompatible changes to target or unit, and edit-versus-delete conflicts require an explicit choice.
- The device binds extension consent to the signed-in account; another account cannot merge that local copy silently. Taking the account copy sets local data aside before replacing it and will not resume as a merge after an interrupted setup. Imports and workspace resets pause the extension for review before any resulting records can sync.
