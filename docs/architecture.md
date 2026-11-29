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
    assistant.ts          on-device assistant (tested)
    store.ts              Zustand store + IndexedDB persistence
    seed.ts               sample workspace
    locales/              cs and en dictionaries
public/                   service worker, web app manifest, icons
```

## Data

- One Zustand workspace store holds projects, tasks, notes, habits, goals, local assistant chat, Budget (including subscriptions), Journal, Health, Learning, People, Documents, Invoices, Jobs and settings. Finance and Focus use separate device stores.
- Every change is written to IndexedDB (`idb-keyval`), debounced by 250 ms and flushed when the tab is hidden. Reads never touch the network. Each workspace field is its own record (`personal-os:<field>:v1`, e.g. `personal-os:tasks:v1`); `personal-os:v1` holds only `{ format: 2, stamp }`. A save writes just the fields whose value changed since the last read or write, plus the stamp, in one transaction, so its cost follows the edited domain rather than the whole workspace.
- A workspace saved by an older version as one whole record in `personal-os:v1` is read as before and migrated by the first save, which writes every field and the new stamp record atomically. Older cached clients cannot read the new format (they show the read error and retry) and their saves conflict, so they never overwrite it. In-memory backups and account sync are unaffected.
- Days are stored as local `YYYY-MM-DD` keys, so a habit ticked at 23:30 stays on that day in any time zone.
- Business rules live in `lib/domain.ts` and `lib/dates.ts` as pure functions. The store and the assistant both call them, and the unit tests cover them directly.
- A change still waiting for the debounce when the page closes or reloads is also written synchronously to `localStorage` (`personal-os:v1:journal`) and recovered on the next load, unless another tab has saved since.
- A tab flushes pending writes on blur and announces saves on a `BroadcastChannel`. Other tabs without pending edits reload the saved workspace. The IndexedDB transaction checks the prior workspace stamp and refuses stale writes rather than merging or overwriting them; optional account sync below merges per record.
- Settings → Backup exports one versioned JSON file, optionally protected by a password. It includes the workspace, Finance holdings, price alerts, custom tickers and Today pins, and completed Focus history. Imports are validated before replacing data.

## Subtasks and repeating tasks

- A task may carry `subtasks` (`{ id, title, done }`) and a `recurrence` (`daily`, `weekdays`, `weekly`, `monthly`; missing or `none` means it does not repeat). Both are optional, so workspaces and backups written before they existed load unchanged.
- Completing a repeating task, from a checkbox, the task dialog or a board drop, goes through `rollOver` in `lib/domain.ts`: it files the next occurrence (same title, note, priority, project and recurrence, checklist cleared) and the finished one stops repeating, so reopening and completing it again cannot file a duplicate. Undo in the completion toast restores the task and removes the occurrence it filed.
- The board (`features/tasks/KanbanBoard.tsx`) shows a working copy of the columns while a card is in the air: `hoverLayout` in `features/tasks/board.ts` moves the card into the column it hovers, and the drop writes that position once through `moveTask`. A project or a quick filter may hide tasks, so `dropTarget` places the card next to its visible neighbour in the full column instead of by its index on screen. Mouse and touch use separate sensors; a single pointer sensor claims a finger first and then loses it to scrolling.
- Quick filters (`features/tasks/filters.ts`) narrow the project on screen in the list, board and calendar. They are view state and are not stored.
- "Roll unfinished to tomorrow" is `rollToTomorrow` in `lib/domain.ts`: open tasks due today or earlier get tomorrow's date. It returns the changed dates, and `restoreDue` puts them back unless a date was edited again in the meantime.
- `nextDue` in `lib/dates.ts` keeps the rhythm of the old due date (same weekday, same day of the month, clamped to shorter months) and always lands after today, so finishing a long-overdue task does not file another overdue one.
- Backup version 4 validates both fields per task; versions 1 to 3 still restore.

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

## Local reminders

`lib/reminders.ts` selects open tasks due today or overdue, scheduled habits not logged today, upcoming subscription charges, today's birthdays, due reach-outs, and documents or unpaid invoices that need attention. Its daily gate uses local time, defaults to 09:00 and suppresses empty or already-notified days. Open tasks with a time can also trigger a separate reminder once per scheduled date and time. `lib/reminders-device.ts` keeps preferences and delivery claims in `localStorage` under `personal-os:reminders:v1`, separate from workspace backup and sync. Settings requests notification permission only when enabling; denied or unsupported devices stay off.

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
