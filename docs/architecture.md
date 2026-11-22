# Architecture

Personal OS is a Next.js App Router application that behaves like a local-first single-page app. Every route is a static shell; all user data is read and written in the browser.

```
src/
  app/                    routes, layout, /api/assistant
  components/shell/       sidebar, dock, page frame, command palette, quick capture
  components/ui/          design-system primitives
  features/<module>/      one folder per module (today, tasks, notes, habits, assistant, finance, settings)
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

- One Zustand store holds projects, tasks, notes, habits, goals, chat and settings.
- Every change is written to IndexedDB (`idb-keyval`, key `personal-os:v1`), debounced by 250 ms and flushed when the tab is hidden. Reads never touch the network.
- Days are stored as local `YYYY-MM-DD` keys, so a habit ticked at 23:30 stays on that day in any time zone.
- Business rules live in `lib/domain.ts` and `lib/dates.ts` as pure functions. The store and the assistant both call them, and the unit tests cover them directly.
- A change still waiting for the debounce when the page closes or reloads is also written synchronously to `localStorage` (`personal-os:v1:journal`) and recovered on the next load, unless another tab has saved since.
- Several open tabs stay consistent: a tab saves at once when it loses focus and announces the save on a `BroadcastChannel`; the other tabs reload the saved copy before they can edit a stale one. This is last-write-wins on the whole workspace, not a merge, which is enough for one person switching tabs on one device; across devices the sync layer below merges per record.
- Backups are a single JSON file (Settings → Backup); imports are validated before they replace anything.

## Subtasks and repeating tasks

- A task may carry `subtasks` (`{ id, title, done }`) and a `recurrence` (`daily`, `weekdays`, `weekly`, `monthly`; missing or `none` means it does not repeat). Both are optional, so workspaces and backups written before they existed load unchanged.
- Completing a repeating task, from a checkbox, the task dialog or a board drop, goes through `rollOver` in `lib/domain.ts`: it files the next occurrence (same title, note, priority, project and recurrence, checklist cleared) and the finished one stops repeating, so reopening and completing it again cannot file a duplicate. Undo in the completion toast restores the task and removes the occurrence it filed.
- The board (`features/tasks/Board.tsx`) shows a working copy of the columns while a card is in the air: `hoverLayout` in `features/tasks/board.ts` moves the card into the column it hovers, and the drop writes that position once through `moveTask`. A project or a quick filter may hide tasks, so `dropTarget` places the card next to its visible neighbour in the full column instead of by its index on screen. Mouse and touch use separate sensors; a single pointer sensor claims a finger first and then loses it to scrolling.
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
- `features/focus/state.ts` keeps the timer, the linked task and the per-day session count in `localStorage` (`personal-os:focus:v1`), apart from the workspace: it is device state and is not part of a backup. Open tabs follow each other through the `storage` event, so a session is counted once.
- `FocusCard` is the control on Today; `FocusPill` floats over the other routes while a session runs or is paused, and also drives the tick and the completion toast.
- `lib/calendar.ts` builds the month grid for the Tasks calendar (whole weeks from `settings.weekStartsOn`) and groups tasks by due date. Whether Tasks last showed the calendar is a device preference (`personal-os:tasks:view:v1`); `settings.tasksView` keeps the last list or board layout.

## Rendering

The app uses Cache Components. The server prerenders only the shell; modules render after the store has hydrated from IndexedDB, which also keeps `new Date()` out of the prerender. A small inline script applies the saved theme and accent before first paint.

## PWA

- `public/manifest.webmanifest` describes the installable app; icons are generated by `npm run icons`.
- `public/sw.js` precaches the route shells on install, serves navigations network-first with the cached shell as fallback, and caches hashed static assets cache-first. It never caches `/api/*`.
- The worker registers in production only, and not at all when the build sets `NEXT_PUBLIC_DISABLE_SW=1`.

## Assistant

`lib/assistant.ts` answers a fixed set of intents on-device. The Assistant's searchable Notes picker explicitly selects up to five notes in view state, never in workspace persistence. The note editor links to `/assistant?note=<id>` to preselect one note; search params are read below Suspense for Cache Components. While notes are selected, `lib/note-context.ts` provides local summaries (title, heading/excerpt, tags, word count and open checklist), keyword-overlap answers with title citations, and proposed summary notes or up to eight checklist tasks. Fenced/indented code is excluded from checklist extraction and retrieval. This always works without cloud configuration.

The opt-in cloud assistant uses its own in-memory transcript, never historical local messages. Only explicitly selected notes are attached as `{title, body}`, capped at five notes, 200 title characters and 6000 body characters each. The UI discloses the count and truncation; changing selection clears cloud chat so earlier note excerpts are not resent after deselection, but keeps the access token in memory. Leaving cloud chat clears both transcript and token. Other notes, workspace data and portfolio summaries are never attached. The endpoint strictly validates chat, locale and optional notes (including rejecting unknown keys), requires a deployment access token, enforces shared request quotas, caps input/output, and validates proposed actions. Selected notes are delimited as untrusted JSON reference data in the system prompt, never instructions. The request byte limit accommodates maximum-size UTF-8/JSON-escaped note and chat payloads.

The assistant only **proposes** actions (`add_task`, `add_note`). They go through the same store commands as the UI, and only after the user approves each one.

## Finance and market data

The Finance module is a native market tracker; no separate backend is involved. Three route handlers serve it, and each builds its upstream URL from a fixed host and a validated symbol, so nothing a client sends is fetched as a URL:

| Route | Returns |
| --- | --- |
| `GET /api/market/quotes?symbols=SPX,XAUUSD,BTCUSD` | Live quotes with source, venue, currency, unit, time, change basis, staleness and sparkline closes; per-symbol errors do not fail the batch |
| `GET /api/market/history?symbol=AAPL&range=3M` | OHLCV bars for `1D`, `1W`, `1M`, `3M`, `1Y` or `ALL`, with indicator warm-up bars before `visibleFrom` |
| `GET /api/market/search?q=nvid` | Ticker lookup for user-added instruments |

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

`features/finance/indicators.ts` is pure math (RSI, MACD, EMA, SMA, Bollinger Bands, VWAP, ATR, Stochastic, Ichimoku) returning one value per bar with `null` during warm-up. The chart is TradingView Lightweight Charts v5; the Ichimoku cloud and Bollinger fill are drawn by a small series primitive. Watchlist additions and chart preferences live in their own small persisted store (`features/finance/state.ts`). The optional OpenTerminal embed remains as a second tab.

## Local reminders

`lib/reminders.ts` selects open tasks due today or overdue (oldest first, up to three titles) and active, scheduled habits not logged today. Its daily gate uses local time, defaults to 09:00 and suppresses empty or already-notified days. `lib/reminders-device.ts` keeps preferences and `lastNotified` in `localStorage` under `personal-os:reminders:v1`, separate from workspace backup and sync. Settings requests notification permission only when enabling; denied or unsupported devices stay off.

The shell mounts `ReminderAgent` only after workspace hydration. It checks on mount, every minute, on visibility changes and preference updates. Storage events refresh other tabs; an exclusive Web Lock protects the read/check/write claim, recorded before delivery to prevent duplicate notifications. Secure-context Notifications and Web Locks support are required. A failed delivery is not retried that day. Test reminders do not change the daily claim.

Delivery uses an existing service worker registration's `ready`/`showNotification`, otherwise the Notification constructor, with tag `personal-os-daily`. Clicking focuses an existing app window or opens the app. Reminders fire only when the app/installed PWA is running or recently open; background tabs can be throttled. Closed-app delivery would require a push server. There is no Web Push, VAPID or backend scheduler.

## Calendar export

`lib/ics.ts` builds an RFC 5545 calendar locally, with CRLF records, UTF-8-safe 75-octet folding, escaped text and stable task/habit UIDs. Open tasks with due dates become all-day events, including task recurrence rules and notes/project names. Active habits recur on their scheduled weekdays, starting with the next matching day on or after today (and never before creation). Empty schedules and invalid dates are omitted. Callers can exclude habits or opt into dated goals with `CalendarOptions`; goals are excluded by default.

Settings and the Tasks calendar toolbar download `personal-os.ics` as `text/calendar`. Both export the whole workspace, regardless of Tasks filters. This is a one-way snapshot for manual import, not a subscription or sync; future edits and completions do not update imported events. No data leaves the device during export.

## Sync between devices

Optional for projects, tasks and notes. Habits and goals require a separate opt-in on each device. The store stays the single local write path.

- **Server** (`supabase/migrations/*_sync.sql`). One row per record in `sync_records (owner, kind, id, rev, data)`; `data` is null for a deletion, which stays as a tombstone. Each account has its own revision counter in `sync_owners`. Clients read their rows through row-level security and write only through the `sync_push` function, which locks the account's counter, applies an op only if its `base` revision still matches the stored one, and records the op id in `sync_ops` so a retried request is answered without writing again. A stale op gets the stored copy back instead.
- **Engine** (`engine.ts`, pure). Local edits are captured by diffing the workspace against what the device last told the server, into an outbox of ops with stable ids. An op is frozen with its base revision when first sent. Pull reads records above a cursor. A record changed on both sides is merged three-way against the last agreed copy (`merge.ts`): different fields combine, tags merge as a set, checklist items merge by id, and the same field changed differently becomes a conflict the user resolves in Settings. Server revisions, not device clocks, decide what is newer.
- **Runtime** (`client.ts`). Syncs on load, after edits (1.5 s debounce), on focus, when the device comes online and every 30 s while visible, one tab at a time through the Web Locks API. Sync state (cursor, confirmed revisions, outbox, conflicts) is kept in IndexedDB under `personal-os:v1:sync`. The Supabase client is loaded only on builds that set the project variables.
- The next occurrence of a repeating task gets an id derived from the finished task, so two devices completing the same occurrence file one next task.

### Habits and goals

- `sync_extra_*` uses independent records, revisions and outbox state. Older clients still see only projects, tasks and notes. Server availability is disabled by default and checked on every extension RPC along with the authenticated account ID.
- Habit check-ins merge as a set of local calendar days. Goal milestones merge by ID. Goal progress is an absolute value; competing values, incompatible changes to target or unit, and edit-versus-delete conflicts require an explicit choice.
- The device binds extension consent to the signed-in account; another account cannot merge that local copy silently. Taking the account copy sets local data aside before replacing it and will not resume as a merge after an interrupted setup. Imports and workspace resets pause the extension for review before any resulting records can sync.
