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

Type is Inter Variable, bundled with the app so it works offline. Icons are Lucide through `src/components/icons.tsx`, which also accepts the existing Phosphor-style `weight` prop. Charts use the same colour tokens.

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

## Daily hierarchy

Today starts with a compact day summary, then top priorities and the agenda, then the Focus timer. Habits and weekly activity follow; assistant insights, goals, recent notes and the markets glance remain available below. The DOM order matches the reading order on phones. Quick Capture is visible in both the desktop sidebar and Today's page header.

## Motion

Spring presets live in `src/lib/motion.ts` (`snappy`, `indicator`, `gentle`, `bouncy`). Active indicators share a `layoutId` (`sidebar-active`, `dock-active`, one per segmented control). `MotionConfig reducedMotion="user"` in `Providers` turns transforms and layout animation off when the system asks for reduced motion.

## Spotlight quick modes

A leading character scopes Cmd/Ctrl+K: `+` adds a task (`!p1` priority, `#project`, trailing `today`/`tomorrow`), `$` jumps to a market (`/finance?symbol=…`), `/` searches notes, `>` runs commands, `?` sends the question to the assistant. Parsing is in `src/lib/spotlight.ts`.

Without a prefix the list opens on instant actions: new task, new note, start, pause or resume a 25-minute focus session, light or dark theme, the other language, and "Roll unfinished to tomorrow" when something is left from today. Note templates appear once something is typed (or under `/` and `>`), and the watchlist, including the user's own tickers, is listed for a direct jump to `/finance?symbol=…`.
