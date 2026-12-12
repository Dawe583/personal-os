# Meetings and booking (Schůzky a rezervace)

Two gaps close together: the open question from #73 — a real calendar picker instead of native date inputs — and the freelancer's "send me your Calendly" moment. A booking page the client opens, picks a free slot, and the meeting lands in Personal OS; inside the app, one shared calendar picker replaces every native date input.

## Screens

- **Meetings (Schůzky).** Upcoming meetings with client, agenda notes and links to the job; past meetings with minutes filed as linked notes.
- **Booking page (Rezervace).** Each published rule gets an unlisted `/meet/<slug>--<id>` link. Guests select an available time and send their name and email without an account.
- **Availability (Dostupnost).** Weekly working hours, slot lengths, buffer between meetings, blackout days — the rules that produce free slots.

## Data

```ts
// src/lib/meetings.ts
interface Meeting {
  id: ID;
  title: string;
  clientId?: ID; jobId?: ID;
  startsAt: string;              // instant
  minutes: number;
  kind: "call" | "consultation" | "onsite" | "other";
  status: "booked" | "confirmed" | "done" | "cancelled";
  noteId?: ID;                   // minutes note
  source: "manual" | "booking";
  createdAt: string; updatedAt: string;
}

interface BookingRule {
  id: ID;
  slug: string;                  // public URL
  kind: Meeting["kind"];
  minutes: number;
  weekdays: { dow: 0 | 1 | 2 | 3 | 4 | 5 | 6; from: string; to: string }[]; // "09:00"–"17:00" local
  bufferMinutes: number;
  horizonDays: number;           // how far ahead clients can book
  active: boolean;
}
```

`AppData.meetings: Meeting[]` and `AppData.bookingRules: BookingRule[]` are side domains (`personal-os:meetings:v1`, `personal-os:bookingRules:v1`) with the next backup versions. `settings.timeZone` records the zone slots are interpreted in.

## Rules (pure, `src/lib/meetings.ts`)

- `freeSlots(rule, meetings, tasks, from, to)`: candidate start instants inside the rule's windows minus booked meetings and dated tasks with a time; a slot colliding with anything is out, buffers on both sides.
- `buildCalendar(data, options)` in `src/lib/ics.ts`: the one-way `.ics` export extended to meetings, same generator as tasks and habits.
- `bookingText(rule, meeting, locale)`: the confirmation text — "Your call on Tuesday 9 December at 14:00" — localized.

## Calendar picker (shared component)

`src/components/ui/calendar-picker.tsx`: a HeroUI-styled popover calendar — month grid, week starts Monday, Czech day names, min/max dates, a quick "today / tomorrow / next week" row — wrapping the existing React Aria DateField so the segment behaviour from the polish round stays. It replaces `input[type=date]` and bare `DateField` usages screen by screen; the migration is a slice of its own so the picker is tested once, deeply.

## Integrations

- **People**: adding a request to Meetings links a Contact if the email already matches, without creating duplicate clients.
- **Jobs and offers**: a meeting can be linked; booked consultations on an open offer show on the offer card.
- **Tasks**: timed, incomplete tasks block their full estimate (30 minutes without an estimate) plus the rule’s buffer on both sides, including overnight work. Republish after changing the estimate; previously published snapshots are not live calendars.
- **Reminders**: a `meeting` kind — "call with Acme in 1 hour" while the app runs, like other kinds.
- **Portal**: a client portal can embed its booking link later; v1 is the standalone public page only.
- **Studio overview**: today's meetings and "3 unconfirmed bookings".

## Public booking in 1.0.1

1. Sign in to Personal OS, then open **Meetings → Availability**. Create a rule and select **Publish link**. Copy or open the unlisted link; old local-only URLs are not guest links.
2. The browser publishes only available start instants, duration, type and timezone for up to 90 days. It does not upload the underlying tasks or meetings. Republish after changing those sources or your rule. A snapshot expires after seven days; **Pause link** takes it offline immediately and preserves requests.
3. Requests hold their time server-side, including conflicts across different links of the same account. Guests see the host's timezone. The host can refresh requests, add them to Meetings or decline and release the slot. Confirm the time directly with the guest; there are no automatic confirmation emails, guest cancellations or live calendar sync. Editing or removing a local meeting does not change the server request.

Each account can have up to 50 live links. At the 100-link history limit, publishing a new rule can retire the oldest inactive link without outstanding booking holds or buffers. Retirement drops that link's old requests and cannot be undone.

The deployment uses the workspace Supabase URL and publishable key (not the portal database). Apply the `20261201000000_public_booking.sql` migration before exposing the feature. Guest names and emails are stored in this project's booking database, separate from the encrypted Vault; the public RPCs never return those fields.

## Delivery slices

1. ~~`calendar-picker.tsx` with tests + its own E2E (keyboard, min/max, Czech), then the migration replacing date inputs.~~ Shipped: `src/components/ui/calendar-picker.tsx`, now used by the date fields it covers.
2. ~~`meetings` + `bookingRules` domains, `src/lib/meetings.ts` (freeSlots edge cases: buffers, DST, horizon), backup versions.~~ Shipped as backup versions 26.
3. ~~Meetings screens and public links; Czech and English, desktop and mobile.~~ Shipped with explicit server publication in 1.0.1.
4. ~~ICS feed extension, Contact linking, reminders kind, Studio overview signals.~~ Shipped: `buildCalendar` writes meetings, imported bookings can link contacts, and meetings join the daily reminder and the Today banners.

## Risks

- Public page is the first client-facing surface since the portal: it renders only the rule's public fields — slot windows, durations — never workspace data.
- The picker migration touches many screens; it lands as its own PR so regressions are easy to bisect.
