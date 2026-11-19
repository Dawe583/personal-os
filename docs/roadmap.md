# Roadmap

## Personal OS

| Stage | Scope | Status |
| --- | --- | --- |
| 1. Foundation | Glass design system, app shell, installable offline-first PWA, Today, Tasks & Projects, Notes, Habits & Goals, Assistant with on-device fallback, Finance slot, settings and backup | Done |
| 2. Finance | Port OpenTerminal into the Finance module: quotes, candlestick charts and indicators for stocks, gold, silver, DXY, BTC, ETH and more; watchlist on Today | Next |
| 3. Sync and accounts | Sign-in, background sync across devices, conflict handling, encrypted backup | Planned |
| 4. Deeper assistant | Model-backed planning, note summaries, natural-language capture, weekly review drafts | Planned |
| 5. Calendar and reminders | Calendar agenda on Today, push notifications for due tasks and habits | Planned |
| 6. Native iOS | Only after the PWA is complete; reuses the same data model and sync | Later |

## After Personal OS: Agency Client Portal

Once Personal OS is complete, the next project is a **client portal for agencies with AI status reports**.

- Each client gets a branded portal with project status, deliverables and files.
- AI drafts the weekly status report from the project's tasks and notes; the agency edits and sends it.
- Approvals: clients approve or request changes on deliverables, and the portal chases overdue approvals automatically.
- It is a separate, multi-tenant product with its own security and data boundaries. It reuses what fits from Personal OS: the design system, the task and note model, the approval-first assistant pattern and the sync layer.
