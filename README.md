# Personal OS

One calm place for the day: tasks and projects, a second brain of linked notes, habits and goals, an assistant that works on your own data, and a live market tracker. It is an installable, offline-first PWA built to deploy on Vercel.

## What is in it

| Module | What it does |
| --- | --- |
| **Today** | Greeting, day progress, top 3 priorities, what is due, today's habits, the last 7 days, goals and recent notes. |
| **Tasks & Projects** | Inbox, projects, list grouped by due date, drag-and-drop board, priorities, due dates. |
| **Notes** | Markdown notes, tags, `[[wiki links]]` with backlinks, web bookmarks, diacritics-insensitive full-text search. |
| **Habits & Goals** | Weekly check-ins, streaks, 30-day trend, 15-week history, measurable goals with milestones, weekly review numbers. |
| **Assistant** | Daily summary, inbox triage, project breakdown, weekly review. It proposes changes and applies them only after you approve. |
| **Finance** | Live market tracker inspired by [OpenTerminal](https://github.com/ErTasselli/OpenTerminal): quotes and charts for indices, stocks, spot gold and silver, DXY and crypto, ten technical indicators, your own tickers, and an optional embed of your OpenTerminal deployment. |
| **Settings** | Light, dark or system theme, accent colour, Czech and English, install, backup export and import. |

Everywhere: `⌘K` / `Ctrl+K` command palette, `N` for quick capture, a translucent sidebar on desktop and a glass dock on phones.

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

Import the repository in Vercel as a new project. The defaults work: framework Next.js, no build settings, no required environment variables.

The assistant runs on the device with no configuration. To let it answer free-form questions through a model, set these on the deployment (any OpenAI-compatible endpoint):

| Variable | Meaning |
| --- | --- |
| `AI_API_KEY` | API key. Stays on the server. |
| `AI_MODEL` | Model name to request. |
| `AI_BASE_URL` | Optional. Defaults to `https://api.openai.com/v1`. |

## Where the data lives

All data is stored in the browser (IndexedDB) on the device. Nothing is sent anywhere unless a model is configured, in which case the assistant sends a compact summary of open tasks, habits, goals and note titles with each question. Use **Settings → Backup** to export or move data. Sync across devices is on the roadmap.

## More

- [Design system](docs/design.md)
- [Architecture](docs/architecture.md)
- [Roadmap](docs/roadmap.md), including the Agency Client Portal that follows Personal OS
