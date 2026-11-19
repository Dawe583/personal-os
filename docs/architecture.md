# Personal OS: PWA architecture

**Decision:** Ship a browser-first, single-user workspace. The app reads and writes on-device; Postgres is the cross-device source of confirmed versions. Initial sign-in, sync, generated AI, and push require connectivity. A native wrapper is not a prerequisite.

## Stack and boundaries

| Layer | Pick | Motivation |
| --- | --- | --- |
| Client | React, TypeScript, Vite, React Router; Tailwind, shadcn/Radix, Lucide | Static SPA shell, offline navigation, and a familiar stack. No SSR or multi-app monorepo for the first release |
| Local storage | Dexie on IndexedDB with reactive queries | One read path for connected/offline views and transactions for durable optimistic writes |
| Web install | Vite PWA plugin with Workbox `injectManifest` | Precache the app shell while owning navigation, update, and push behavior explicitly |
| Remote | Supabase Auth, Postgres with RLS, authenticated SQL RPCs for sync, Edge Functions for AI and reminders | Reuse stack familiarity without copying team schemas. Backend owns auth, concurrency, scheduling, and provider secrets |
| App state | React state for ephemeral UI; validated TypeScript/Zod contracts at external boundaries | Do not introduce a second store for durable entities; lazy-load non-Today routes |
| Testing | Vitest for domain logic; Postgres integration tests for sync/RLS; Playwright for offline app paths | Include real-device Safari Home Screen and Android install/push checks before release |

```text
Pages + domain services  ── queries / durable writes ──> Dexie
Service worker          ── shell assets only          ──> Cache Storage
Sync runner             <── outbox / deltas ──> Authenticated RPC ──> Postgres + RLS
AI / scheduled jobs     ── scoped, server-side ──> Model provider / Web Push
```

Use `app/` for composition and routes; `ui/` for primitives; `features/{today,notes,tasks,habits,brief,assistant}/` for domain schemas, queries, commands and views; `data/{local,sync}/` for storage adapters and protocol; `pwa/` for worker/install; `supabase/{migrations,functions}/` for the backend. Feature code depends on data interfaces and writes through domain commands, not directly into another feature’s tables. Today composes read models. The assistant proposes the same typed commands the UI would use.

## Install and offline UX

- **Manifest:** Stable `id: "/"`, `name: "Personal OS"`, `short_name: "Personal OS"`, `start_url: "/"`, `scope: "/"`, `display: "standalone"`, dark fallback `theme_color` and `background_color` from the design tokens. Ship 192 px and 512 px PNGs plus a separate maskable icon and an Apple touch icon. Serve over HTTPS in production; use additive manifest features only after device verification.
- **Install entry:** Use `beforeinstallprompt` opportunistically on supporting browsers. For Safari show the Share → Add to Home Screen instructions when appropriate; the website works without installing. Preserve safe areas and keyboard focus in standalone mode.
- **Worker policy:** Precache versioned HTML, core route chunks, styles, self-hosted fonts and icons; serve the app shell for same-origin app navigations only, excluding auth callbacks, assets, and APIs. Never cache private API, auth, or AI responses. Deploy a new shell before activating it; surface “Update ready,” activate after a user accepts and pending writes are durable, then reload. Keep DB migrations compatible with a still-open older client or require a coordinated upgrade before changing the write protocol.
- **Offline scope:** After one online sign-in and first load, a trusted device can reopen Today, browse synced notes, capture/edit notes or tasks, and check off habits. Show cached brief freshness; produce the deterministic brief locally. AI responses, backup/sync, and new push subscriptions wait for a connection. No claim of a first-visit offline experience.
- **Device storage:** Request persistent storage where supported, but assume storage may still be evicted. Show last successful sync and unsynced count; provide note export (Markdown) and account export (JSON). Warn before signing out with pending edits; after confirmed logout clear scoped local data and unsubscribe that device. Offline use on a trusted browser is not a security lock; remote revocation is enforced once back online.

## Sync contract

Start with a first-party protocol for a small single-user model, not real-time collaboration. Reassess a managed sync layer if selective sync, collaborative edits, or volume materially expands. Do not make Background Sync a requirement.

1. **Commit locally:** In one Dexie transaction update the entity and enqueue a typed operation with client-generated `mutationId`, entity UUID, owner scope and expected `baseVersion`. Render immediately. Separate editable local state from the confirmed server shadow so a pull can't clobber a pending edit. Freeze the payload when sending; later edits stay queued and can rebase only on the earlier acknowledged result, not arbitrary remote changes.
2. **Push safely:** A runner drains the outbox in order for each entity on startup, focus, reconnect, or manual retry (single leader per account, with idempotency even if two tabs race). Back off transient failures and stop on auth errors without dropping pending changes. Server derives owner from session, validates the command, and in one transaction deduplicates `(owner_id, mutation_id)`, compares version, writes record or tombstone, and records the result. Persist ack and version locally before removing an outbox row.
3. **Pull without gaps:** Allocate a monotonically increasing, per-owner revision inside the same transaction as each change; serialize allocation and commit for that owner to avoid skipping late commits. Pull ordered pages after the stored cursor and update entities/shadows and cursor atomically. Retain tombstones/receipts through the supported offline window; before implementing retention, define a snapshot/rebase path that never silently drops pending changes.
4. **Resolve explicitly:** A stale update returns the current server version and stores a recoverable local conflict. Preserve Markdown as a dated conflict copy; show both task versions with a retry/discard choice; habit check-ins are unique per `habit_id + local_date` with idempotent set/unset, versioned if both devices disagree. Don't use wall-clock order to decide winners. A delete/edit race cannot silently resurrect data.

Pin notes/tasks to an owner, scope each local DB and outbox to the authenticated account, and validate owner server-side for every command. RLS policies cover every exposed table and child relation; sync functions enforce caller scope and external clients cannot bypass the mutation/version path with direct writes. Rate-limit AI and reminder endpoints; provider and VAPID private keys stay server-side. A demo or preview must use fiction, never a copy of live data.

## Domain model

| Domain | First useful slice | Later |
| --- | --- | --- |
| Notes / second brain | Markdown, tags, inbox capture, local title/body keyword search | Link graph, attachments, richer editor such as Tiptap only if needed |
| Tasks / projects | Inbox, next actions, project, status, due date, undo | Board views and recurrence if daily use warrants them |
| Habits / goals | Habit schedule + check-in log, simple goal target and progress. Store habit dates in the habit's timezone, not as UTC midnights | Trends and richer goal rollups |
| Daily brief | A deterministic dated summary of overdue tasks, today's priorities, recent notes and habit progress | Optional cited, server-generated brief with source IDs and freshness |
| AI assistant | Online, explicitly scoped queries against synced entities. Structured drafts link sources and show the exact change before approval | Semantic retrieval only after keyword search, permissions, and source quality are proven |

Assistant retrieval is owner-scoped before ranking. Treat retrieved notes as untrusted text, not instructions; allowlist tools and validate outputs against schemas. No direct model writes or silent background actions. A confirmed proposal dispatches normal domain commands; record proposal ID, source references and resulting changes without logging personal prompt text by default. Generated content is labeled and missing sources remain visible.

## Notifications

- Start with an in-app inbox with read/dismiss state and links. Ask for browser permission only after the user enables a specific reminder and takes a deliberate action in-app. On iOS/iPadOS, Web Push is available to Home Screen web apps from 16.4; tabs, unsupported browsers, and denied permission keep the inbox path.
- Store endpoint, keys, user/device and preferences server-side under owner scope. Supabase Cron invokes a job; process durable rows with an idempotency key for reminder occurrence + subscription. Use IANA timezone and document how absence/duplication of a local DST hour is handled (move nonexistent times forward; send only once on repeated times).
- Use a standards-compliant Web Push sender with VAPID and test it with Safari during implementation. Clear confirmed expired subscriptions (404/410), retry transient failures, keep payloads generic with no note text, and open only allowlisted same-origin routes. Push is best-effort and can be delayed: the in-app inbox remains authoritative.

## Roadmap and exit gates

| Phase | Scope | Exit gate |
| --- | --- | --- |
| 1. Today + capture | Tokens, app shell, install/update flow, notes and tasks on-device | Install on iOS Safari and Android Chrome; offline reload saves and reopens edits; keyboard and touch work in both themes |
| 2. Daily use + device sync | Projects, habits/goals and local brief; authorized sync, export, and conflict UI | Two-device convergence and conflict recovery; retries, reload after send-before-ack, interrupted upgrade, account isolation and export verified |
| 3. Assistant + reminders | Cited AI brief, explicit proposals, in-app inbox, opt-in Web Push | Assistant does not write without approval; revoked/denied/expired subscriptions fail safely; timezone and real-device push pass |
| 4. Next project: Agency Client Portal | AI status report drafts with source links and review; client sign-off queue with approval chasing | Prove tenant isolation and client/auditor roles before external use; reminders stop on approval, rejection, or manual pause |

Share UI tokens, shell/command patterns, source/evidence components, proposal/approval mechanics, and idempotent notification jobs with the portal. Start with separate deployments, schemas, auth policies, and data; extract shared packages after both apps prove the same contract. Do not reuse the single-user security model for a multi-tenant portal. Reconsider native iOS only if PWA use exposes a material capability gap.

## Implementation references

- [Web app manifest](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest) and [PWA installation](https://web.dev/learn/pwa/installation)
- [Vite PWA injectManifest](https://vite-pwa-org.netlify.app/guide/inject-manifest.html), [storage persistence](https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/persist), and [Background Sync browser support](https://developer.mozilla.org/en-US/docs/Web/API/Background_Synchronization_API)
- [Dexie transactions](https://dexie.org/docs/Dexie/Dexie.transaction()), [Supabase Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security), and [Supabase Cron](https://supabase.com/docs/guides/cron)
- [WebKit: Web Push for Home Screen web apps](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)
