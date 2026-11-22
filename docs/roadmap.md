# Roadmap

## Available on main

| Area | What works today |
| --- | --- |
| Daily planning | Installable offline-first PWA with Today priorities and week agenda, Tasks list/board/calendar, subtasks and repeating tasks, linked Markdown notes, habits and goals, Focus timer, and daily and weekly reflection notes. |
| Markets | Finance supports custom watchlist tickers, live quotes, charts and indicators, portfolio tracking and price alerts. Today can pin up to four instruments, including custom tickers, and labels cached quotes as last known. Market Calendar shows upcoming earnings and dividends for covered tickers and this week's U.S. and euro-area economic releases. |
| Personal finance | Budget has monthly category limits and bank CSV import. Subscriptions show recurring costs and upcoming charges, which can be booked into Budget. |
| Personal records | Journal tracks daily entries and mood; Health tracks sleep, weight and workouts; Learning tracks books, articles and spaced flashcard review; People tracks contacts, birthdays and reach-outs. |
| Assistant and capture | Czech and English capture understands dates, times, repeats, priority and projects. The local assistant can break down projects and draft weekly reviews. Optional Cloud chat can draft editable weekly reviews from supplied reflections and included notes; saving still requires approval. |
| Calendar and reminders | One-way `.ics` export for dated tasks (including times) and scheduled habits. Local notifications cover tasks and habits, upcoming subscription charges, birthdays and reach-outs. They require notification permission and the app to be running. |
| Sync and backup | Optional Supabase sign-in syncs only projects, tasks and notes, with per-record conflict handling. Backups can be exported with password encryption. |
| Integrations | Optional OpenTerminal embed in Finance and an Oh My Pi collaboration client for an existing room. Both require a network connection. |

## In review

Not counted as shipped while the pull requests are open:

- [Document deadline tracking](https://github.com/Dawe583/personal-os/pull/40)
- [Invoice and income tracking](https://github.com/Dawe583/personal-os/pull/41)
- [Model-backed project planning in Cloud chat](https://github.com/Dawe583/personal-os/pull/42)

## Later

- Reminders with the app closed. This needs Web Push infrastructure; local notifications and price alerts do not run when the app is closed.
- Native iOS after the PWA is complete, reusing the data model and sync.

## Agency Client Portal

The portal runs separately from the Personal OS workspace and does not wait on Web Push.

- The [portal foundation](agency-portal.md) gives each client a branded view of project status, deliverables and private files.
- [Weekly reports](agency-portal.md#send-a-weekly-report) use selected project tasks and notes for an editable AI draft. Only the finished report appears in the client's portal.
- [Deliverable approvals](agency-portal.md#review-a-deliverable) let designated clients approve or request changes and agency members see the outcome. Automated overdue reminders are a separate follow-up.
- It is a separate, multi-tenant product with its own security and data boundaries. It reuses what fits from Personal OS: the design system, the task and note model, the approval-first assistant pattern and the sync layer.
