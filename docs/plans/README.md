# Studio modules plan (YC W27)

Architecture plans for the six studio modules proposed for Czech and Slovak freelancers and small studios, each inspired by a theme from the [YC Requests for Startups, Winter 2027](https://www.ycombinator.com/rfs). These are plans, not shipped features; [roadmap](../roadmap.md) lists what is on main.

| # | Module | Route | Plan | State |
| --- | --- | --- | --- | --- |
| 1 | Cashflow and forecast (Cashflow a prognóza) | `/cashflow` | [cashflow.md](cashflow.md) | In review ([#65](https://github.com/Dawe583/personal-os/pull/65)) |
| 2 | Taxes and contributions (Daně a odvody OSVČ) | `/taxes` | [taxes.md](taxes.md) | Planned |
| 3 | Official records (Úřední složka) | `/records` | [records.md](records.md) | Planned |
| 4 | Studio voice (Hlas studia) | Assistant, Settings | [studio-voice.md](studio-voice.md) | Planned |
| 5 | My AI (Moje AI) | Settings → AI | [my-ai.md](my-ai.md) | Planned |
| 6 | Assets and equipment (Majetek a vybavení) | `/assets` | [assets.md](assets.md) | Planned |

Launch and handover (Spuštění a předání, [#64](https://github.com/Dawe583/personal-os/pull/64)) is not one of the six, but Studio voice drafts its handover e-mail.

Hardware, space, robotics and data-centre RFS themes do not fit a personal or studio OS and are left out.

## Order and parallel work

At most three sessions work on Personal OS at once.

1. **Wave 1, money.** Cashflow (#65) and Taxes run in parallel; Studio voice can be the third because it touches only the Assistant and its call sites.
2. **Wave 2, paperwork and writing.** Official records after Taxes (it exports the tax return as proof of income). Studio voice finishes here if it did not start in wave 1.
3. **Wave 3, own AI and assets.** My AI after Studio voice (it implements the drafting interface Studio voice introduces). Assets last; it feeds Taxes and Cashflow but nothing depends on it.

Dependencies between plans are contracts, not prerequisites: each module ships on its own and lights up the integration when the other side lands.

```
Invoices ─┬─> Cashflow ──────────────┐
Budget ───┼─> Taxes ──> Records      ├─> Studio overview (Today)
Jobs ─────┤      ^                   │
Offers ───┘      └── Assets ─────────┘
Assistant ──> Studio voice ──> My AI
```

## Rules every module follows

These repeat what the existing Jobs, Offers and Cashflow domains already do, so a new module looks like them.

- **Pure domain first.** Rules live in `src/lib/<module>.ts` (or `src/lib/<module>/` when they need several files) as pure functions with Vitest coverage. Views in `src/features/<module>/` call them; nothing in the UI recomputes money.
- **Money and time.** Integer minor units (hundredths) with an ISO 4217 currency, never floats; currencies are never summed together without an explicit, stored rate. Days are local `DayKey` strings. Unknown stays `undefined`, never zero.
- **Storage.** Each new `AppData` field is a side domain in `SIDE_DOMAINS` (`src/lib/store.ts`) with its own IndexedDB key `personal-os:<field>:v1` and a `valid<Thing>` validator, written in the same transaction as the workspace, so an older cached client cannot drop it. A module that needs one object rather than a list stores a one-element list.
- **Backups.** Each new field adds one backup version, validated in `parseBackup`; every older version still restores with the field empty. #64 and #65 both claim version 15, so versions are assigned in merge order: whichever lands later takes the next number. Plans therefore say "next backup version", never a number.
- **Field names.** Check `AppData`, `FinanceBackup` and `FocusBackup` before naming a field. `quotes` is market prices, `offers` is inquiries, `cashflow` is cashflow plans. Reserved by these plans: `taxYears`, `paperwork`, `voice`, `aiExamples`, `assets`. Reserved by the [next round](next-round.md): `timeEntries`, `timesheets`, `expenses`, `trips`, `vehicles`, `contracts`, `meetings`, `bookingRules`.
- **Sync.** New domains stay local; they are not added to account sync or the client portal. Anything sent to the portal or the cloud goes through an explicit allowlist function (like `offerClientText`).
- **AI.** AI only proposes. Every draft or explanation is editable, labelled as a draft, and saved or applied only on a user action. Cloud requests carry only the fields the feature lists, through `/api/assistant` with its token, quota and caps.
- **Offline.** Each new route is added to `ROUTES` in `public/sw.js` and works cold-offline; only cloud AI and optional rate fetches need the network.
- **UI.** HeroUI v3 with the custom Apple theme, Phosphor identities through `src/components/icons.tsx`, sentence-case card headings, responsive down to phones (dialogs become sheets). Import each newly used HeroUI component's CSS in `src/app/globals.css`.
- **Language.** Czech and English strings in `src/lib/locales/`; Czech is the primary audience, so Czech terms come first in the design.
- **Reminders.** Deadlines feed `lib/reminders.ts` with their own kind, so they arrive with the existing daily digest rather than as a second notifier.
- **Tests.** Unit tests for every rule; Playwright desktop and mobile for each screen, including an offline reload and a backup round trip. Recorded browser tests and Devin Review before merge.

## Studio overview on Today

One card on Today instead of six modules competing for attention. `src/lib/studio.ts` exports `studioSignals(data, today): StudioSignal[]`; each module contributes a pure selector and the card shows the most urgent few.

```ts
type StudioSignal = {
  module: "cashflow" | "taxes" | "records" | "voice" | "assets" | "offers";
  severity: "info" | "soon" | "now";
  due?: DayKey;
  title: MessageKey;     // localized, with params
  params?: Record<string, string | number>;
  href: string;          // deep link, e.g. /taxes?deadline=<id>
};
```

Examples: "Below your reserve in 3 weeks" (Cashflow), "Income tax return due in 12 days" (Taxes), "Proof of address expires before your mortgage packet is complete" (Records), "2 quotes waiting for a reply" (Offers), "Laptop warranty ends next month" (Assets). Cashflow's existing `ReserveWarning` on Today moves into this card when Taxes adds the second signal source. The card ships with the first module after #65 that adds a signal.

## Tickets and delivery

Each module's plan ends with delivery slices. A slice is one reviewable unit (domain and tests, then UI, then integrations); a module can ship as one PR whose commits follow the slices, or as several PRs when a slice grows past what one review can cover.
