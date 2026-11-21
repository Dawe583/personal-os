# Personal OS

One calm place for the day: tasks and projects, a second brain of linked notes, habits and goals, an assistant that works on your own data, and a live market tracker. It is an installable, offline-first PWA built to deploy on Vercel.

## What is in it

| Module | What it does |
| --- | --- |
| **Today** | Greeting, day progress, top 3 priorities, what is due with a one-click "Roll unfinished to tomorrow" (and Undo), a markets glance (S&P 500, gold, DXY, bitcoin), today's habits, the last 7 days, goals and recent notes. |
| **Tasks & Projects** | Inbox, projects, list grouped by due date, drag-and-drop board (mouse, touch, keyboard, or a move menu on each card), calendar, quick filters (high priority, recurring, has subtasks, overdue), priorities, due dates, subtask checklists, and tasks that repeat daily, on weekdays, weekly or monthly. |
| **Notes** | Markdown notes, tags, `[[wiki links]]` with autocomplete and backlinks, templates (daily note, meeting note, project brief, trade journal), web bookmarks, diacritics-insensitive full-text search, export of a note as a `.md` file. |
| **Habits & Goals** | Weekly check-ins, current and best streaks, 30-day completion and trend, a 12-week activity heatmap, 15-week history per habit, measurable goals with one-click milestones, weekly review numbers. |
| **Assistant** | Daily summary, inbox triage, project breakdown, weekly review. It proposes changes and applies them only after you approve. |
| **Finance** | Live quotes and charts with 15 technical indicators, custom tickers, a portfolio and allocation, price alerts, CSV export, and an optional [OpenTerminal](https://github.com/ErTasselli/OpenTerminal) embed. The Overview compares global benchmarks, VIX and U.S. sectors, and shows official macroeconomic data. |
| **Settings** | Light, dark or system theme, accent colour, Czech and English, install, backup export and import. |

Everywhere: `⌘K` / `Ctrl+K` for Spotlight (search plus instant actions: new task or note, note templates, start or pause a 25-minute focus session, light and dark theme, Czech and English, jump to a market), `N` for quick capture, and `?` for the keyboard shortcuts guide. The guide is also in Settings and Spotlight.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
```

| Command | Purpose |
| --- | --- |
| `npm run build` / `npm start` | Production build and server |
| `npm test` | Unit tests (Vitest) |
| `npm run lint` / `npm run typecheck` | ESLint and TypeScript |
| `npm run icons` | Regenerate the PWA icons in `public/icons` |

Requires Node.js 20.9 or newer.

## Deploy to Vercel

1. Push the repository to GitHub and open [vercel.com/new](https://vercel.com/new).
2. Import the repository. Keep the detected defaults: framework **Next.js**, build command `next build`, no output directory, Node.js 20 or newer.
3. Deploy. No environment variable is required.

From the command line the same thing is `npx vercel` for a preview and `npx vercel --prod` for production.

### Optional environment variables

Set these under **Project → Settings → Environment Variables** and redeploy. Without them the assistant answers on the device and everything else works unchanged.

| Variable | Meaning |
| --- | --- |
| `AI_API_KEY` | API key for an OpenAI-compatible chat completions endpoint. Stays on the server. |
| `AI_MODEL` | Model name to request. The model-backed assistant turns on when both this and `AI_API_KEY` are set. |
| `AI_BASE_URL` | Optional. Defaults to `https://api.openai.com/v1`. |
| `NEXT_PUBLIC_DISABLE_SW` | Optional. `1` builds without the service worker, for hosts that cannot serve one. Leave unset on Vercel. |

### What to expect in production

- **API routes run per request.** `/api/market/quotes`, `/api/market/history`, `/api/market/search` and `/api/assistant` are never prerendered. The app uses [Cache Components](https://nextjs.org/docs/app/api-reference/config/next-config-js/cacheComponents), where the old `export const dynamic = "force-dynamic"` is a build error, so each handler waits for `connection()` instead, which has the same effect.
- **Timeouts.** A market feed gets 8 seconds and the routes ask for `maxDuration = 30`; the model call gets 45 seconds inside `maxDuration = 60`. Both fit the Hobby plan.
- **Market data.** Quotes come from public CNBC, Kraken and Nasdaq endpoints, with no key. Successful answers are cached at Vercel's edge for a few seconds (`s-maxage`), errors never are. If a feed refuses Vercel's datacenter addresses, the route answers with JSON `{ "error": { "code": "blocked" } }` (HTTP 502), stocks fall back to Nasdaq, and the page shows the last good price marked as stale or "No quote" instead of failing. To check a deployment: `curl https://<your-app>.vercel.app/api/market/quotes?symbols=SPX,XAUUSD,DXY,BTCUSD`.
- **PWA.** `next.config.ts` serves `/sw.js` with `no-store` so a new release reaches installed apps, and `/manifest.webmanifest` as `application/manifest+json` that is revalidated on every check. Installing and offline use need HTTPS, which Vercel provides on every deployment.

## Where the data lives

All data is stored in the browser on the device. The workspace (tasks, notes, habits, goals, settings) lives in IndexedDB; the Finance watchlist, holdings and price alerts live in `localStorage`. Nothing is sent anywhere unless a model is configured, in which case the assistant sends a compact summary of open tasks, habits, goals and note titles with each question. Holdings and alerts never leave the browser: the server only sees which symbols are being quoted.

Use **Settings → Backup** to export or move the workspace, including the selected Tasks view, completed Focus history, Finance holdings, price alerts and custom watchlist tickers. The live Focus timer is not exported. Subtasks and repeating tasks travel with their tasks. Version 1, 2 and 3 backups still restore; version 1 and 2 backups leave Focus history as-is; version 1 backups also leave Finance data alone. Backup files contain your financial data; keep them safe. Sync across devices is on the roadmap.

Price alerts are checked each time quotes refresh (every 20 seconds while the app is open on Today or Finance). They do not run in the background.

The Finance Overview uses CNBC quotes for benchmarks and the 11 S&P 500 sector ETFs. The Federal Reserve, New York Fed, ECB and U.S. Bureau of Labor Statistics provide the macro series. Each macro reading shows its observation date and the change since the previous observation. ECB rates are reference rates, not live prices. No API keys are required.

## More

- [Design system](docs/design.md)
- [Architecture](docs/architecture.md)
- [Roadmap](docs/roadmap.md), including the Agency Client Portal that follows Personal OS
