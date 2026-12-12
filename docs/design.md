# Design

Calm, neutral surfaces that follow the system between light and dark.

## Principles

1. **Calm first.** Neutral surfaces, one muted accent, colour only where it carries meaning (priority, overdue, a habit's own colour).
2. **Depth has a job.** Content cards are solid with one hairline border and a minimal shadow. Blur is reserved for floating chrome: dialogs, menus and the mobile dock. There are no ambient colour blobs behind content.
3. **Same app on every screen.** Desktop gets a full-height, solid left sidebar; phones get a compact bottom dock with four daily modules and a clearly labelled "More" button. Dialogs become bottom sheets on phones.
4. **Everything answers.** Checks spring, the active nav pill slides, completing a task offers Undo, and destructive actions confirm or can be undone.

## Tokens

All tokens are CSS variables in `src/app/globals.css` and are exposed to Tailwind through `@theme`.

| Token | Light | Dark |
| --- | --- | --- |
| `--bg` | `#f6f7f9` neutral off-white | `#101114` deep graphite |
| `--fg` / `--fg-muted` / `--fg-subtle` | `#1d1d1f` / `#55565c` / `#63646b` | `#f5f5f7` / `#b0b1ba` / `#a3a4ae` |
| `--glass` | `#ffffff` | `#191b20` |
| `--glass-strong` | white at 94 % | graphite at 95 % |
| `--accent` | `oklch(0.56 c h)` | `oklch(0.72 c h)` |
| `--success` / `--warning` / `--danger` | `#2f8f5b` / `#b7791f` / `#c2453f` | `#6fcf97` / `#e5b567` / `#f08a84` |

The accent is defined by hue and chroma (`--accent-h`, `--accent-c`), so one setting recolours buttons, focus rings, active navigation and charts in both themes. Presets: blue (default), sage, lavender, amber, rose, graphite.

Utilities retain their existing names: `glass` (solid cards), `glass-strong` (dock, dialogs, menus, toasts), `glass-soft` (quiet nested tiles). Card radius is 16 px, controls 8 to 12 px. Shared card headings use sentence case with unboxed, muted icons.

Body type is Inter Variable, bundled with the app so it works offline. Today pairs it with a local system serif for the greeting and priority numbers. Icons are Phosphor through `src/components/icons.tsx`. Charts use the same colour tokens.

## Accessibility

- Visible focus ring on every control; all actions reachable by keyboard, including the board: Space picks a card up and the arrows move it (dnd-kit keyboard sensor), `Shift+←` / `Shift+→` or the move menu on a card send it to the next column without dragging. Moves are announced through a live region in the app's language.
- Dialogs, menus, tooltips and switches are Radix primitives with correct roles and focus handling.
- `prefers-reduced-motion` turns animation off; `prefers-reduced-transparency` swaps glass for solid surfaces.
- Touch targets are at least 40 px; small checks extend their hit area.

## Components

`src/components/ui/primitives.tsx`: Button, Card, Input, Textarea, Select, Field, Badge, CheckCircle, Segmented, ProgressRing, ProgressBar, EmptyState, Stat, Kbd.
`src/components/ui/overlays.tsx`: Dialog (sheet on phones), Menu, Tip, Switch.
`src/components/shell/`: Sidebar, Dock, Page, CommandPalette, QuickCapture.

`src/features/focus/`: FocusCard (Today), FocusPill (floating timer on other routes; sits above the dock on phones).
`src/features/tasks/CalendarView.tsx`: month grid with task chips on wide screens and dots on phones; overdue days are tinted with `--danger`, today is the filled accent disc, the selected day uses `accent-soft`.

## Glass tiers

`glass` is the solid card tier, with no backdrop filter. `glass-strong` is the floating chrome tier for the dock, dialogs, Spotlight and toasts, with a 20 px blur and a stronger shadow. `glass-soft` is a solid nested surface. `glass-pill` is the raised selection in segmented controls; navigation instead uses a flat accent tint. Reduced transparency makes floating surfaces solid.

## Skeuo material system

Skeuo is a paper-and-graphite workspace, not a sepia filter. Light mode uses an ivory
paper face on a warm gray desk; dark mode uses charcoal faces on graphite. The
sidebar and day summary share a complete, high-contrast graphite palette in both.
The user's chosen accent still identifies actions and selections.

- Panels have fine grain, one lit top edge and a soft contact shadow.
- Rows and separators stay flat. Nested content never inherits a panel bevel.
- Fields and segmented tracks are shallow wells; selected segments are raised keys.
- Switch colour still indicates checked state. Circular gauges stay transparent.
- Floating dialogs, menus, calendars and the mobile dock are opaque material panels.

Style component shells, not accessibility roles: rings and bars both use
`progressbar`, and radio wrappers can contain descriptions. Shared primitives expose
`progress-ring`, `progress-track`, `workspace-switch` and `workspace-select` for this.
Native select arrows, field errors, focus outlines and reduced-motion behavior must
survive theme overrides. Avoid global shadows on borders or nested field inputs.

### Tactile parts and interaction states

The material reference is [Pudge UI](https://github.com/pudge-studio/pudge-ui), a
stack-independent specification, not a dependency. We use its three-plane depth
model without importing its branding, retro typefaces or hardware-only controls.
Axis and the existing HeroUI/Radix keyboard behavior stay unchanged.

| Part | Resting state | Interaction |
| --- | --- | --- |
| Raised key | Face highlight, 2px edge, contact shadow (`--key-shadow`) | Press replaces the edge with `--key-pressed`; focus keeps the accent outline |
| Field or unchecked circle | Shallow `--well-bg` recess | Focus is an outline, checked uses the selected accent or habit colour |
| Selected segment or dock item | Raised face inside a recessed track | Selection never depends on shadow alone |
| Timer readout | Recessed, tabular monospace number | Gauge stays transparent; timer semantics and controls are unchanged |
| Content panel | Paper face, grain, lit rim, contact shadow | Rows stay flat; only actionable panels lift |

Disabled and loading buttons retain HeroUI's interaction blocking and dimming.
Ghost and destructive buttons stay quiet rather than acquiring a false raised
primary affordance. Dark mode has its own edge/contact tokens, not a light-mode
shadow pasted onto black. Reduced transparency removes grain. Forced colours
provide explicit outlines for selections, switches and completion marks.

### Phone foundations and acceptance criteria

- Keep Tailwind's 4px spacing unit; never scale the root font, page or viewport.
- Use 16px minimum side gutters plus landscape safe-area insets, 16px panel
  padding and 16px body text in fields (avoids iOS focus zoom).
- Body text is 14px, supporting copy 12px. Page tools wrap below the title;
  an explicitly compact icon action can share its row with search.
- Fields, buttons, navigation cells, menu rows and segmented choices have at
  least 44px height. A scrolling tool rail reserves space for its scrollbar.
  Do not restore density by shrinking all touch targets.
- Short appearance choices remain fully visible; long tool rails scroll locally
  and focused options reveal themselves. They must not scroll the document.
- At 320, 390, 768 and 1024px, both themes must retain every page action without
  document overflow. Check populated pages and long translated labels.
- Bottom sheets scroll their body with a reachable close action and preserve
  bottom safe areas. The dock and floating timer share `--dock-h`.

## Daily hierarchy

Today opens with the first unfinished priority, its Focus action, and a compact
day summary. The illustrated print is decorative, local and hidden in forced
colors. Its sky changes with the greeting, not with the selected light/dark theme.
Empty or completed lists offer task capture or selection instead.

**Find a time** previews openings for an untimed priority due today. It checks
the existing day plan and local feed cache without making new requests. A
calendar that cannot be verified blocks suggestions; an empty feed list works
offline. Only explicit confirmation changes the task's time, never its date.
The selected slot is checked again on confirmation, and Undo is offered.

The load meter, Smart Radar and **Find a time** use the same busy intervals.
They reserve overnight work, busy all-day events and the full final minute of
a call. Events marked free remain visible without using capacity. A task that
started yesterday opens from its continuation on the next day; only the
original block can be dragged.

When the device cannot verify a subscription, **Check again** retries the
stale or failed feeds and returns to a preview, never a booking. Smart Radar
can still add a follow-up offline if the user chooses **Add without a time**.
The timeline continues to show saved events offline.

The date strip and native date selector show the same eight days. Dots indicate
load (three or more is capped at three dots); the full accessible label and
selector retain the actual count. The arrow keys, Home and End work in the strip.

One native disclosure shows the count
and highest-risk notice, rather than stacking full-width banners above planning.
Enter/Space expands every notice; all original destinations remain available.
Empty workspaces omit it. Czech counts use `plural()` (1 položka, 2–4 položky,
5+ položek), English uses item/items.

Focus, top priorities and the weekly agenda precede rituals and Smart Radar on
phones; desktop pairs Focus with the day summary and priorities with the agenda.
DOM order follows that reading order, including keyboard traversal to Focus
before the attention disclosure, without positive tab indices or grid reordering.
The day timeline follows the weekly agenda. Monthly close remains on Today,
below the daily planning and Radar, rather than ahead of the day summary.
Habits and weekly activity follow; assistant insights, goals, recent notes and
markets remain below. Quick Capture stays in the sidebar and page header.

### Review checklist

- Check light/dark Skeuo plus Ink and Glass for shared-layout regressions.
- Use the notice disclosure and long tool rails with the keyboard.
- Confirm fields, selects, checked/unchecked states and disabled actions remain distinct.
- Inspect Today, Tasks, Finance, Settings and a bottom sheet at 320/390px.
- Check safe-area clearance, reduced motion/transparency and no horizontal page scroll.
- Do not add decorative screws, fake controls, glowing gauges or bevels to data rows.

### Phone navigation

More is a module drawer, not a compressed desktop sidebar. Its search and
Settings/customization footer stay reachable while the module list scrolls.
Space filters scroll locally and expose their selected state to assistive
technology. Search matches Czech accents without requiring diacritics; hidden
modules remain an explicit disclosure rather than leaking into normal results.

Use two columns of tactile module keys. At 320px, put the icon above the label
so words such as “Poznámky” stay intact; wider phones can use horizontal keys.
Do not shrink the type or break short module names to preserve an icon layout.
Customization rows put the name above the space selector and 44px actions on
phones. Dock removal has its own touch target rather than a tiny overlapping X.
Escape/Close returns focus to the entry point: More for the drawer/editor
handoff, or the original Settings/sidebar control when opened there. The drawer
tracks the visual viewport so software keyboards cannot cover its footer.

## Motion

Spring presets live in `src/lib/motion.ts` (`snappy`, `indicator`, `gentle`, `bouncy`). Active indicators share a `layoutId` (`sidebar-active`, `dock-active`, one per segmented control). `MotionConfig reducedMotion="user"` in `Providers` turns transforms and layout animation off when the system asks for reduced motion.

The first app open uses a short branded overlay that waits for workspace hydration rather than a fixed timer. It has a minimum display time to avoid loading flicker, uses compositor-friendly opacity/transform animation, and collapses to a near-instant fade under reduced motion. Dense overview cards may use a very small stagger; content never depends on animation for visibility.

External component and animation-library choices are evaluated in `docs/design-libraries.md`. The product rule is one foundation (HeroUI/React Aria/Tailwind), one animation runtime (Motion), CSS first for simple effects, and selective copying of restrained ideas rather than importing competing design systems.

## Spotlight quick modes

A leading character scopes Cmd/Ctrl+K: `+` adds a task (`!p1` priority, `#project`, trailing `today`/`tomorrow`), `$` jumps to a market (`/finance?symbol=…`), `/` searches notes, `>` runs commands, `?` sends the question to the assistant. Parsing is in `src/lib/spotlight.ts`.

Without a prefix the list opens on instant actions: new task, new note, start, pause or resume a 25-minute focus session, light or dark theme, the other language, and "Roll unfinished to tomorrow" when something is left from today. Note templates appear once something is typed (or under `/` and `>`), and the watchlist, including the user's own tickers, is listed for a direct jump to `/finance?symbol=…`.
