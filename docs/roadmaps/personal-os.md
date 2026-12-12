# Personal OS · product and delivery roadmap

**Baseline:** [a32d932](https://github.com/Dawe583/personal-os/commit/a32d932f8880c91448da1c6155e11c057f5836de), 12 December 2026. **Goal:** open a phone, see what matters, act once and recover the result without an account.

At this snapshot main and the production alias pointed to [#285](https://github.com/Dawe583/personal-os/pull/285). That identifies deployed code, not physical-device or live-service certification. See [current capabilities](../roadmap.md), [architecture](../architecture.md), [design](../design.md) and [release checklist](../release-checklist.md).

**Already on main:** illustrated Today brief, eight-day agenda, priority time search, Focus, Notes library and editor, a weekly Habits grid, progress history and project snapshots. **Not shipped by this plan:** the daily check-in, dashboard refinements or any unchecked item. A previous Cadence experiment is not the baseline. Verify every behavior anew.

Today at `/` is the daily dashboard, `/projects` explains larger work and `/reviews` is the retrospective. No competing home route or duplicate store. Start with one complete interaction, not a shell rewrite: changing a plus icon alone would not resolve adjacent checkboxes selecting the wrong day.

| Order | Outcome | Requires | Exit evidence |
| --- | --- | --- | --- |
| 0 | Reliable baseline | Pinned main | Route map, isolated fixtures, before state |
| 1 | Unambiguous Habits check-in | 0 | Identical date and count on phone, week, Today and reload |
| 2 | Connected daily workflow | 0; habit summary after 1 | Cross-route journey including interruption |
| 3 | Consistent shell | Apply during 1–2 | Layout, focus, motion, icon and language matrix |
| 4 | Remaining workflows | 3 and dependencies below | Per-row scenario, empty and failure path |
| 5 | Local-first recovery | Enforce from 0; repeat after changes | Recovery, cache and data-boundary evidence |
| 6 | Release candidate | 1–5 for promised scope | Exact SHA, review and rollback proof |

## 0 · Establish a safe baseline

- [ ] Start from verified main in a clean checkout. Compare PRs by files and behavior. Reconcile overlapping meeting-time proposals (#273/#276), backup assertions (#274/#278), capture, recurrence, Today and attachment fixes before reimplementing. Never copy staged work or merge a queue as a batch.
- [ ] Compare `src/app/**/page.tsx` and `src/app/api/**/route.ts` with `src/components/shell/nav.ts`, `src/lib/nav-prefs.ts` and `public/sw.js`. Baseline: 48 workspace pages, four standalone pages and 16 HTTP handlers. Require a navigation path or documented direct entry for each screen.
- [ ] Use a fresh browser context, empty or built-in synthetic workspace, fixed local dates and mocks. Before navigation deny browser egress except the local test origin, including WebSockets and service-worker requests. Prevent local routes forwarding to providers. Use a transport guard for worker-enabled runs; page routing alone misses worker fetches. No accounts, cloud sync, real backups, provider calls, live bookings, billing, messages, credentials, migrations or production mutations.

## 1 · Habits at `/habits`: check in before historical charts

**Files:** `src/features/habits/HabitsView.tsx`, `HabitIcon.tsx`, `ActivityHeatmap.tsx`; reuse `src/components/ui/primitives.tsx`, `src/lib/dates.ts` and `src/lib/locales/{cs,en}.ts`. No new store fields.

- [ ] **1A: phone entry.** Keep `e2e/habits.spec.ts` unchanged. The current mobile action is an icon while that test expects visible text. Show translated New habit next to search; keep both usable at 320 px. Test empty and populated workspaces, Enter to submit and Escape without adding.
- [ ] **1B: today first.** Extract `HabitCheckins.tsx`. One large named checkbox per due habit and a distinct edit menu. Toggle through the existing store, keep completed rows stable and let a second tap reverse exactly one change. Show rest days with next scheduled date. Distinguish no habits, none due and all done. Preserve linked goals, streaks and review metrics.
- [ ] **1C: week without mis-taps.** Use the shared keyboard-operable segmented control, `weekDays(today, weekStartsOn)` and bounded buttons with `CheckCircleMark`, not overlapping pseudo-elements. At 320 px allow 280 px for seven 40 px targets. Name each date, indicate today without color alone and prevent edits before creation, on rest days or in the future.
- [ ] **1D: prove the schedule.** Add `src/features/habits/checkins.test.ts` covering creation at local midnight, Sunday/Monday starts, DST, sparse schedules, archived and empty records and unchanged logs. Use `isScheduled` and log membership. Label the trailing seven-day rate separately from the calendar week.
- [ ] **1E: verify in `e2e/habit-checkins.spec.ts`.** Create → check → week → uncheck → return → reload. Test focus, target edges, disabled days, locale, offline recovery and wide-to-narrow chart resize. Compare Today and the linked goal. Run existing Habits, goal-links, design-system and mobile-navigation cases. No change to global checkbox hit areas.

**Done:** one interaction changes exactly one scheduled record, Today and Habits agree after reload, past eligible days remain correctable and custom icons survive.

## 2 · Daily dashboard and note desk

- [ ] **Today:** `src/features/today/{TodayView,DailyBrief,WeeklyAgenda,AttentionPanel,SmartRadar}.tsx` puts next priority and Focus ahead of analytics. Every alert needs a source, date and working destination. Deduplicate by identity, not translated title. An unavailable feed is not an empty calendar. Recheck a proposed opening in `priority-slots.ts` at confirmation. Verify conflicts, stale feeds, keyboard date changes, midnight rollover and Undo with `e2e/{today-edition,today-priorities,day-timeline,smart-radar}.spec.ts`.
- [ ] **Focus and reflection:** `src/features/focus/{FocusCard,FocusPill}.tsx`, `state.ts`, `src/lib/focus.ts`, `src/features/today/reflection.ts`. Pause across navigation, reopen offline, finish across two tabs. Count one finish once and never save a running timer as completed history.
- [ ] **Notes at `/notes`:** in `src/features/notes/{NoteLibrary,NoteDesk,NotesView}.tsx` preserve shelf, search, scroll and selection on mobile back. Keep bookmark validation and title drafts distinct in `drafts.ts`. Test Czech sorting, duplicate titles, deleted wikilinks, invalid URLs, composition, interrupted edits and Markdown export in `e2e/notes-folio.spec.ts` and adjacent unit tests. No lost draft or duplicate daily note.
- [ ] **Projects:** `src/features/projects/MissionControlView.tsx` and `src/lib/mission-control.ts` should link attention items to real records. Distinguish stale evidence from zero, avoid combining currencies and handle archived or empty projects in `e2e/mission-control.spec.ts`.

**Done:** capture a priority, select an opening, start Focus, edit a note, check a habit, finish the priority and review it. Repeat without network after local shell preparation. Back preserves work, Undo does not create another recurring task and reopening does not duplicate a reflection.

## 3 · Shared interaction contract

- [ ] **Navigation:** `src/components/shell/{Page,Sidebar,Dock,CommandPalette,QuickCapture}.tsx` respects saved visibility, order and four dock slots. More, search, back, nested routes and dialog focus return work with keyboard and touch.
- [ ] **Visual hierarchy:** use Inter, semantic tones and `src/app/globals.css`. Keep information ahead of decoration. Define loading, empty, failed, completed and offline states. Import Phosphor through `src/components/icons.tsx`; use consistent action symbols, visible primary labels and accessible icon-button names. Hide decoration, preserve stored custom symbols. Aim for 44 px primary actions; minimum 40 px check-ins.
- [ ] **Motion:** reuse `src/lib/motion.ts` for presses, segments and completion. No layout jump. Reduced motion removes travel, rotation and delay; keyboard behavior cannot depend on animation ending. Reduced transparency keeps sheets legible.
- [ ] **Acceptance:** 320, 390, 768, 1024 and 1440 px, Czech/English, light/dark, Ink/Glass/Skeuo, normal/reduced motion and enlarged text. Check long content, keyboard, chart alternatives and no overflow or obscured save buttons. Use `e2e/{design-system,locale,mobile-navigation,mobile-menu,mobile-date-fields,workspace-polish,skeuo-responsive}.spec.ts`. Compare median of five warm runs and route script size on identical fixtures; investigate >10% regressions.

## 4 · Route completion ledger

For each row test the outcome on empty and populated fixtures and one interrupted or refused action. UI directories are relative to `src/features/`; matching domain logic lives under `src/lib/`. Follow dependencies, not a bulk rewrite.

| Routes | UI and dependencies | Required demonstration |
| --- | --- | --- |
| W1 · `/capture`, `/inbox`, `/tasks` | `capture/`, `inbox/`, `tasks/` | Offline capture, recover cancel, triage once, complete/undo across list, board and calendar. Include Jan 31, leap day and filtered board. |
| W2 · `/calendar`, `/meet` | `calendar/`, `meet/` after W1 | Reject nonexistent times, distinguish repeated times, detect conflicts and verify the exported instant. Never publish implicitly. |
| L1 · `/goals`, `/journal`, `/reviews`, `/decision-lab` | `goals/`, `journal/`, `review/`, `wellbeing/`, `decision-lab/` after 1–2 | Progress and period boundaries agree with source. Edit reflections once, keep decisions private. |
| L2 · `/health`, `/health/import`, `/health/correlations` | `health/import.worker.ts`, `health/health-import-merge.ts`, `insights/` | Preview synthetic XML/ZIP, CSV and supported Huawei workouts. Cancel writes nothing, repeat imports deduplicate. Reject malformed files; do not imply causation. |
| L3 · `/learning`, `/people`, `/documents` | Matching directories; `src/lib/reminders.ts` | Review a card once, reschedule a reach-out and renew a document; remove superseded reminders. |
| C1 · `/clients`, `/expert`, `/packages`, `/offers`, `/jobs` | Matching directories; `src/lib/service-packages.ts` | Trace an estimate to one approved quote and one job. Distinguish incomplete evidence, actual work and client-safe text; prevent duplicate conversion. |
| C2 · `/time`, `/contracts`, `/trips`, `/assets` | Matching directories after C1 | One timer, no duplicate timesheet billing. Check renewal notice, mileage gaps, lease schedule and rounded final depreciation against hand calculations. |
| M1 · `/money`, `/budget`, `/subscriptions`, `/expenses` | Matching directories; `src/lib/attachments.ts` | Import duplicate CSV, book one subscription, review local OCR and replace a receipt. Preserve original file on failure. Separate currencies. |
| M2 · `/invoices`, `/monthly-close`, `/cashflow` | Matching directories after C2 + M1 | Suggest exact, unambiguous matches; confirm and undo without changing bank rows. Forecast scenarios never change actuals. |
| M3 · `/taxes`, `/records` | Matching directories after M2 | Verify rule year/source, rounding, closed periods and export exclusions. Estimates are not filings; no automated submission. |
| K1 · `/finance`, `/market-calendar` | `finance/`, `marketCalendar/` | Missing quotes, stale FX and alert deduplication using mocks. Unknown values never appear as zero. Keep simulations out of holdings. |
| B1 · `/github`, `/status`, `/snippets`, `/launches`, `/omp` | Matching directories | Stale status differs from outage. Copy as text, never execute. Keep waiver history. Offline collaboration must not imply delivery. |
| A1 · `/assistant`, `/assistant/client-reports` | `assistant/`, `ai/`, `voice/`, `portal/ReportComposer.tsx` after 2 + C1 | Test explicit scope and draft preview. A private sentinel outside selected sources never appears in a mock request or report. No send, publish or apply on generation. |
| S1 · `/settings`, `/pricing` | `settings/`, `billing/` | Backup cancel and invalid-password recovery, preference persistence, unconfigured subscription states. No real sign-in, purchase or entitlement change. |
| X1 · `/meet/[slug]` | `meet/BookMeet.tsx` after W2 | Disposable fixtures only: two simultaneous requests for one slot have one winner. Paused pages offer no slots; no host notes leak. |
| X2 · `/portal`, `/portal/[client]`, `/portal/demo` | `portal/` after A1 | Sample demo only. Isolated tenant fixtures: revoked users lose access, only published content is visible. No offline private page or attachment cache. |

### HTTP boundaries

Handlers under `src/app/api/`, each ending in `route.ts`. Synthetic requests and stubbed dependencies only.

| Handlers | Contract |
| --- | --- |
| `/api/assistant`, `/api/calendar/feed`, `/api/fio`, `/api/github/contributions`, `/api/status/check` | Scope, timeout and invalid-input cases. No secrets or private record contents in errors. |
| `/api/market/calendar`, `/api/market/history`, `/api/market/macro`, `/api/market/quotes`, `/api/market/search` | Missing, stale, malformed and rate-limited data are distinguishable. |
| `/api/billing/checkout`, `/api/billing/portal`, `/api/billing/webhook` | Unconfigured and unauthorized requests cannot change entitlement. Duplicate fixture notifications are harmless. |
| `/api/web-push`, `/api/web-push/dispatch`, `/api/web-push/test` | Verify opt-out, stale registration and replay with local doubles. No real push or schedule. No names, titles or amounts in payloads. |

## 5 · Local-first integrity and safety

- [ ] **Recovery:** use `src/lib/{store,backup,backup-crypto,backup-device}.ts` and `e2e/{reliability,backups}.spec.ts`. Interrupt a pending edit, restore an older fixture, cancel preview and simulate unavailable storage. Never silently replace good data. A stale second tab must not overwrite a newer stamp. Verify workspace, separate Finance and Focus stores and separate attachment backup requirements.
- [ ] **Offline scope:** compare `public/sw.js` with `src/lib/pwa.ts`. Test warm start, offline reload, worker activation and failed update. Cache safe shells/assets only. Verify private portal routes, API payloads and files are absent from caches in `e2e/service-worker.spec.ts` under the transport guard.
- [ ] **Minimization:** no new persisted fields for view-only toggles, telemetry, remote fonts or personal records in logs or screenshots. Require a reviewed migration, older-backup read test and recovery path before storage changes. Keep optional sync, account, provider and billing changes out of visual PRs.

## 6 · Release and rollback gates

1. **Source:** one reversible PR per independent outcome. Record base/head, impact, failure before change and evidence after. Run `git diff --check`. Review staged paths, public text and synthetic fixtures. No environment files, private screenshots, generated builds or unrelated edits.
2. **Local:** use the lockfile and CI runtime from `.github/workflows/ci.yml`. On a clean runner use `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, then `npm run test:e2e` with the network guard above. Report focused and full results separately, including skips. Reproduce unrelated failures on base rather than weakening checks. SQL tests belong on isolated disposable databases only.
3. **Review:** check phone and desktop in both languages, including failure paths. Re-test prospective integration if main advanced. A red or unverified required check remains open; preview does not equal production.
4. **Release:** merge, promotion, tagging and live-service tests are distinct decisions requiring authorization. Verify production alias → READY deployment → exact merged SHA, then follow [physical-device QA](../release-checklist.md). Mobile Chromium cannot certify iPhone Safari, Home Screen installation, push delivery or live providers.
5. **Rollback:** stop rollout on data loss, conflicting updates, privacy leakage or blocked primary actions. Identify last good SHA and failing fixture. Prepare a revert, verify previous-client read compatibility and worker updates, then obtain release approval. Never clear user storage to make a rollback pass.

**Closeout record per slice:** milestone · PR · base/head · red case → passing evidence · checks and skips · visual matrix · privacy/offline result · unresolved gates · merged SHA · verified deployment or explicitly not released.
