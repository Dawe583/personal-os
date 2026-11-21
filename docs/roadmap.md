# Roadmap

## Personal OS

| Stage | Scope | Status |
| --- | --- | --- |
| 1. Foundation | Glass design system, app shell, installable offline-first PWA, Today, Tasks & Projects, Notes, Habits & Goals, Assistant with on-device fallback, Finance slot, settings and backup | Done |
| 2. Finance | Native market tracker: live quotes, candlestick and area charts, ten indicators, watchlist with user tickers for stocks, indices, gold, silver, DXY and crypto; OpenTerminal embed kept as a second tab | Done; the watchlist on Today is still to come |
| 3. Sync and accounts | Sign-in, background sync across devices, conflict handling, encrypted backup | Sync of projects, tasks and notes done; password-encrypted backup done |
| 4. Deeper assistant | Model-backed planning, note summaries, natural-language capture, weekly review drafts | Natural-language capture (Czech and English dates, repeats, priority, projects) and selected-notes assistant done; model-backed planning planned |
| 5. Calendar and reminders | Calendar agenda on Today, push notifications for due tasks and habits | Week agenda on Today, task times, timed .ics events and reminders at a task's time done (while the app is open); push when closed needs a push service |
| 6. Native iOS | Only after the PWA is complete; reuses the same data model and sync | Later |

## After Personal OS: Agency Client Portal

Once Personal OS is complete, the next project is a **client portal for agencies with AI status reports**.

- Each client gets a branded portal with project status, deliverables and files.
- AI drafts the weekly status report from the project's tasks and notes; the agency edits and sends it.
- Approvals: clients approve or request changes on deliverables, and the portal chases overdue approvals automatically.
- It is a separate, multi-tenant product with its own security and data boundaries. It reuses what fits from Personal OS: the design system, the task and note model, the approval-first assistant pattern and the sync layer.
