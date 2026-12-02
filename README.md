# Personal OS

One calm place for the day: tasks and projects, a second brain of linked notes, habits and goals, an assistant that works on your own data, and a live market tracker. It is an installable, offline-first PWA built to deploy on Vercel.

## What is in it

| Module | What it does |
| --- | --- |
| **Today** | Top priorities, week agenda, "Roll unfinished to tomorrow" (and Undo), Focus timer, habits, weekly review and a markets glance with up to four pins, including custom Finance tickers. |
| **Tasks & Projects** | Inbox, projects, list grouped by due date, drag-and-drop board (mouse, touch, keyboard, or a move menu on each card), calendar, quick filters (high priority, recurring, has subtasks, overdue), priorities, due dates, subtask checklists, and tasks that repeat daily, on weekdays, weekly or monthly. |
| **Notes** | Markdown notes, tags, `[[wiki links]]` with autocomplete and backlinks, templates (daily note, meeting note, project brief, trade journal), web bookmarks, diacritics-insensitive full-text search, export of a note as a `.md` file. |
| **Habits & Goals** | Weekly check-ins, current and best streaks, 30-day completion and trend, a 12-week activity heatmap, 15-week history per habit, measurable goals with one-click milestones, weekly review numbers. |
| **Journal** | Daily entries, mood, streak, past entries and search. |
| **Health** | Sleep, weight and workout logs, goals and trends. [Apple Health ZIP/XML import](docs/apple-health-import.md) with a preview and duplicate protection. |
| **Learning** | Track books and articles and review flashcards on a spaced schedule. |
| **People** | Contacts with birthdays, reach-out reminders and an interaction timeline. |
| **Documents** | Track expiry and renewal dates, with local reminders before deadlines. |
| **Invoices** | Track issued invoices, due dates and payments, review income by currency, and export CSV. |
| **Clients / Klienti** | One page per client: quotes, jobs, invoices, tracked hours, documents and a timeline, with outstanding, overdue, active-work and effective-rate figures. |
| **Quotes / Poptávky a kalkulace** | Client inquiries, calculations with work, expenses, time buffer, discount and margin, a client-safe quote text, follow-up reminders and win rate, and one-click conversion of an approved quote into a fixed-price job. Local-only, included in workspace backups. |
| **Jobs / Zakázky** | Fixed-price agreements, work logs, mapped CSV import, completion forecasts and project margin, evidenced extra-work decisions, and a client-safe billing brief. Local-only, included in workspace backups. |
| **Cashflow / Cashflow a prognóza** | One plan per currency: opening balance, minimum reserve and a 3, 6 or 12 month outlook from invoices, jobs, weighted offers, subscriptions, the expense baseline, retainers, tax advances and asset instalments, with runway, the reserve breach day and scenarios. Nothing leaves the device. |
| **Taxes / Daně a odvody** | A Czech OSVČ tax year: income and expenses from Invoices, Budget, Expenses and the logbook, a line-by-line comparison of actual expenses, flat-rate expenses and flat-rate tax, the obligations calendar, the filing checklist, the tax reserve and the VAT threshold watch. Every rate comes from a dated, sourced rule file; nothing is filed for you. |
| **Official records / Úřední složka** | A profile filled in once, proof packets per purpose (mortgage, rental, grant, tender) with documents, income confirmations and manual ticks, a submission log with response deadlines, and the accountant packet: Pohoda XML, ISDOC, CSVs and receipts in one ZIP for a quarter or a year. A locked period makes its records read-only. |
| **Time / Výkazy práce** | One timer at a time, manual entries, a day log with gaps and overlaps, timesheets per client and month that lock their entries, and unbilled hours turned into invoice lines. |
| **Expenses / Výdaje a účtenky** | Receipts with an optional photo or PDF attachment, categories, per-currency totals, deductible and reimbursable flags, booking into Budget, and a quarter packet of CSV plus receipt files. |
| **Contracts / Smlouvy** | Signed contracts with the file, terms, notice and renewal deadlines, recurring obligations per client, retainer income that feeds Cashflow, and a hint for active jobs above a value threshold with no contract. |
| **Logbook / Kniha jízd** | Vehicles and trips with business, commuting and private purposes, the business-kilometre share, the CZK write-off from the year's rates, an annual summary and the audit-ready CSV. |
| **Meetings / Schůzky** | Upcoming and past meetings with agenda and minutes notes, plus availability rules that can publish an unlisted link for online booking requests. |
| **Assets / Majetek** | Equipment with price, supplier, serial, warranty, insurance and documents, lease or loan instalments and remaining balance, tax depreciation from the year's rules, and how much of the cost the linked jobs' margin has covered. |
| **Launch and handover / Spuštění a předání** | A launch run per handover with a snapshot checklist, each check's result, evidence link, waiver reason and linked task, plus a client summary allowlist. |
| **Snippets, Project status, GitHub** | Snippets keep commands, code and prompts one copy away; Project status checks each site's uptime, latency and incidents and lists its latest deploys; GitHub shows one account's pull requests, issues, reviews and contribution graph. |
| **Assistant** | Local daily summary, inbox triage, project breakdown and weekly review. Optional Cloud chat can draft a project plan or an editable weekly review; nothing is applied or saved without approval. Studio voice keeps one written style and drafts inquiry replies, quote follow-ups, invoice reminders, weekly reports and handovers from a template offline or from the model the AI policy allows. **Settings → AI** (My AI) chooses which provider each data area may use, records every draft outcome and compares two providers blind. |
| **Finance** | Live quotes and charts with 15 technical indicators, custom tickers, a portfolio and allocation, price alerts, CSV export, and an optional [OpenTerminal](https://github.com/ErTasselli/OpenTerminal) embed. The Overview compares global benchmarks, VIX and U.S. sectors, and shows official macroeconomic data. |
| **Market Calendar** | Upcoming earnings and dividends for covered watchlist tickers and holdings, plus the week's U.S. and euro-area economic releases. |
| **Budget** | Transactions, monthly category limits and bank CSV import. |
| **Subscriptions** | Recurring costs, upcoming charges and booking them into Budget. |
| **Oh My Pi** | Join an existing collaboration room to view the session or interact if the invite grants write access. |
| **Settings** | Appearance and language, install, local reminders, optional sync, backups with optional password encryption, AI providers and per-area privacy, and calendar (.ics) export of open dated tasks, active habits and meetings. |

Everywhere: `⌘K` / `Ctrl+K` for Spotlight (search plus instant actions: new task or note, note templates, start or pause a 25-minute focus session, light and dark theme, Czech and English, jump to a market), `N` for quick capture (it understands dates, times, repeats, priority and projects in Czech or English, e.g. `Pay rent every month 1.12. !!`, `Zavolat Anně v pátek v 14:30 #domov`; a task with a time sorts first in its day, exports as a timed calendar event and, with reminders on, notifies at that time), and `?` for the keyboard shortcuts guide. The guide is also in Settings and Spotlight.

### Agency Client Portal

Open `/portal/demo` to try a branded portal with sample project status, deliverables, weekly reports and approval requests. In a private portal, invited clients see their own project and files, plus reports the agency has reviewed and published. Designated reviewers can approve delivered work or request changes with feedback; the agency sees the decision in the portal. The demo does not save decisions or require sign-in.

Private portals are online-only and use a separate Supabase project from workspace sync. See [portal setup and permissions](docs/agency-portal.md).

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
```

| Command | Purpose |
| --- | --- |
| `npm run build` / `npm start` | Production build and server |
| `npm test` | Unit tests (Vitest) |
| `npm run test:e2e` | Chromium regression tests after a production build (`npx playwright install chromium` first) |
| `npm run lint` / `npm run typecheck` | ESLint and TypeScript |
| `npm run icons` | Regenerate the PWA icons in `public/icons` |

Requires Node.js 20.9 or newer.

## Deploy to Vercel

1. Push the repository to GitHub and open [vercel.com/new](https://vercel.com/new).
2. Import the repository. Keep the detected defaults: framework **Next.js**, build command `next build`, no output directory, Node.js 20 or newer.
3. Deploy. No environment variable is required for the local workspace or the portal demo.

From the command line the same thing is `npx vercel` for a preview and `npx vercel --prod` for production.

### Optional environment variables

Set this under **Project → Settings → Environment Variables** and redeploy if needed.

| Variable | Meaning |
| --- | --- |
| `NEXT_PUBLIC_DISABLE_SW` | Optional. `1` builds without the service worker, for hosts that cannot serve one. Leave unset on Vercel. |
| `NEXT_PUBLIC_SUPABASE_URL` | Optional. Supabase project URL; turns on sync between devices together with the key below. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Optional. The project's publishable (or legacy anon) key. Public by design; row-level security protects the data. |

Cloud chat is off by default. To enable it, set the server-only variables in `.env.example`: an OpenAI-compatible API key and JSON-capable model supporting `max_completion_tokens`, a random access token (`openssl rand -hex 32`), and an [Upstash Redis REST URL and token](https://upstash.com/docs/redis/features/restapi). Use a dedicated Redis database and model key, and set a hard spending cap with the provider if supported. The endpoint limits authenticated traffic to five requests per UTC minute and a configurable daily quota (default 30 per UTC day); if the quota store is unavailable, it does not call the model. Remove older deployments if they still expose the original unprotected route.

### What to expect in production

- **API routes run per request.** The market handlers use `connection()` to avoid prerendering with Cache Components. A market feed gets 8 seconds; the routes ask for `maxDuration = 30`.
- **Market data.** Quotes come from public CNBC, Kraken and Nasdaq endpoints, with no key. Successful answers are cached at Vercel's edge for a few seconds (`s-maxage`), errors never are. If a feed refuses Vercel's datacenter addresses, the route answers with JSON `{ "error": { "code": "blocked" } }` (HTTP 502), stocks fall back to Nasdaq, and the page shows the last good price marked as stale or "No quote" instead of failing. To check a deployment: `curl https://<your-app>.vercel.app/api/market/quotes?symbols=SPX,XAUUSD,DXY,BTCUSD`.
- **PWA.** `next.config.ts` serves `/sw.js` with `no-store` so a new release reaches installed apps, and `/manifest.webmanifest` as `application/manifest+json` that is revalidated on every check. Installing and offline use need HTTPS, which Vercel provides on every deployment.
- **Closed-app reminders.** The [Web Push pilot](docs/web-push.md) is configured for the enrolled production account; delivery on the opted-in device with the app closed still needs verification. It sends a generic daily check-in, not task details or market alerts.

See the [roadmap](docs/roadmap.md#remaining-release-work) for physical iPhone QA, live service verification and native iOS work.

## Where the data lives

Workspace data stays in the browser unless you enable optional sync, include specific sources in an AI request, or publish a client report. The workspace lives in IndexedDB; the Finance watchlist, holdings and price alerts live in `localStorage`. Financial summaries run on-device; live market requests still send ticker symbols, not positions or alerts. If configured, the separate **Cloud chat** mode sends messages entered in that mode, recent cloud replies, the app language and only notes you explicitly select (up to five, with bounded title/body lengths) to the model provider. It never attaches local chat or the rest of the workspace. Changing note selection clears its local transcript but keeps the access token in memory. Leaving the mode clears both, not any copies the provider retains. Selected-note summaries, checklist extraction and keyword-based answers also work entirely on-device. For client reports, only selected tasks and notes and report metadata go to the AI provider; only the final report goes to the portal when you publish it.

Use **Settings → Backup** to export or move the workspace, including the selected Tasks view, completed Focus history, Finance holdings, price alerts, custom watchlist tickers and Today market pins. Decision Lab stays on this device but is included in backups. The live Focus timer is not exported. Subtasks and repeating tasks travel with their tasks. **Export encrypted** writes the same backup protected by a password (AES-256-GCM, key from PBKDF2-SHA-256); importing it asks for the password and nothing is recoverable without it. Version 1 and 2 backups leave Focus history as-is; version 1 backups also leave Finance data alone. All earlier backup versions still restore. Backup files contain your financial data; keep them safe.

### Sync between devices (optional)

Signing in under **Settings → Sync between devices** syncs projects, tasks and notes between devices. Without an account, or offline, the workspace still works; when sync is enabled, eligible changes wait on the device until it is back online.

- Each record syncs on its own. Edits to different records, or to different fields of the same task or note, combine. When the same field changed on both devices (for example the text of a note), Settings shows both versions and you choose this device's, the other device's, or both. Nothing is overwritten silently, and device clocks never decide.
- Deletions are kept as tombstones, so a device that was offline cannot bring a deleted record back. Deleting more than ten records and at least half of them at once waits for your confirmation.
- Before the first sync on a device you see how many records are on the device and in the account, and a backup downloads.

**Sync habits and goals** is a separate, off-by-default option when the server supports it. Preview both copies and explicitly choose to merge or use the account's copy. This includes habit history, goal text and milestones; these copies are not end-to-end encrypted. Other domains stay local. Pause only affects this device, and restoring or clearing the workspace requires a preview before sync can resume for habits and goals.

Sync needs a Supabase project (the free plan is enough for one person):

1. Create a project at [supabase.com](https://supabase.com/dashboard) and apply the [workspace sync migration](supabase/migrations/20261121000000_sync.sql). Apply only the migrations for the intended project; the portal migrations belong to the separate portal project.
2. Under **Authentication → URL Configuration**, set the Site URL to your deployment and add `https://<your-app>/settings` to the redirect URLs.
3. Under **Authentication → Emails**, add `{{ .Token }}` to the Magic Link template (see `supabase/templates/magic_link.html`) so the email also carries a code for the installed phone app.
4. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (Project Settings → API) in Vercel and redeploy.

For local development, `npx supabase start` runs the same stack in Docker, with sign-in emails at http://127.0.0.1:54324; put its API URL and publishable key in `.env.local`.

To make the extension available on a test Supabase project, apply the separate [habits and goals migration](supabase/migrations/20261122000000_sync_extra.sql) and run `update public.sync_extra_config set enabled = true where singleton;` as the database owner. Availability does not opt any device in. Set it back to `false` to stop extension requests without affecting base sync or deleting copies.

Price alerts are checked each time quotes refresh (every 20 seconds while the app is open on Today or Finance). They do not run in the background.

The Finance Overview uses CNBC quotes for benchmarks and the 11 S&P 500 sector ETFs. The Federal Reserve, New York Fed, ECB and U.S. Bureau of Labor Statistics provide the macro series. Each macro reading shows its observation date and the change since the previous observation. ECB rates are reference rates, not live prices. No API keys are required.

## More

- [Design system](docs/design.md)
- [Architecture](docs/architecture.md)
- [PWA release checklist](docs/release-checklist.md)
- [Agency Client Portal setup](docs/agency-portal.md)
- [Roadmap](docs/roadmap.md)
