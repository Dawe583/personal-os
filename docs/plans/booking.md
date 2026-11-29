# Meetings and booking (Schůzky a rezervace)

Two gaps close together: the open question from #73 — a real calendar picker instead of native date inputs — and the freelancer's "send me your Calendly" moment. A booking page the client opens, picks a free slot, and the meeting lands in Personal OS; inside the app, one shared calendar picker replaces every native date input.

## Screens

- **Meetings (Schůzky).** Upcoming meetings with client, agenda notes and links to the job; past meetings with minutes filed as linked notes.
- **Booking page (Rezervace).** A public shareable URL (`/meet/<slug>`): pick a slot type (call 30 min, consultation 60 min), see free slots computed from the studio's rules and busy times, book with name and e-mail. No account needed for the client.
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

- **People**: a booking creates or links a Contact; no duplicate clients.
- **Jobs and offers**: a meeting can be linked; booked consultations on an open offer show on the offer card.
- **Tasks**: busy times come from dated tasks with a time; the picker is used by every date input it touches.
- **Reminders**: a `meeting` kind — "call with Acme in 1 hour" while the app runs, like other kinds.
- **Portal**: a client portal can embed its booking link later; v1 is the standalone public page only.
- **Studio overview**: today's meetings and "3 unconfirmed bookings".

## The one thing v1 does not do

No server-side state: a booking request is stored in the browser that opened the page and the page works because the PWA holds the owner's workspace. In practice the link resolves on a device that already holds that workspace — the owner's own device, where the request lands and the owner confirms it; a fresh browser has no published workspace and the page says the link resolves nothing there. Two people booking the same slot is possible until the owner confirms; the UI says the slot is a request, not a guarantee. A Supabase-backed booking store is a follow-up once portal infrastructure is reused.

## Delivery slices

1. ~~`calendar-picker.tsx` with tests + its own E2E (keyboard, min/max, Czech), then the migration replacing date inputs.~~ Shipped: `src/components/ui/calendar-picker.tsx`, now used by the date fields it covers.
2. ~~`meetings` + `bookingRules` domains, `src/lib/meetings.ts` (freeSlots edge cases: buffers, DST, horizon), backup versions.~~ Shipped as backup versions 26.
3. ~~`/meet` screens and the public `/meet/<slug>` page; Czech and English, desktop and mobile.~~ Shipped.
4. ~~ICS feed extension, Contact linking, reminders kind, Studio overview signals.~~ Shipped: `buildCalendar` writes meetings, a booking creates or links a Contact, meetings join the daily reminder and the Today banners.

## Risks

- Public page is the first client-facing surface since the portal: it renders only the rule's public fields — slot windows, durations — never workspace data.
- The picker migration touches many screens; it lands as its own PR so regressions are easy to bisect.
