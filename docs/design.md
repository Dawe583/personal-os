# Design

Clean, Apple-style glassmorphism that follows the system between light and dark.

## Principles

1. **Calm first.** Neutral surfaces, one muted accent, colour only where it carries meaning (priority, overdue, a habit's own colour).
2. **Glass has a job.** Translucent layers separate navigation and cards from a soft ambient backdrop. Dialogs and menus use the stronger glass so they read as above everything else. Only one blurred layer sits over another.
3. **Same app on every screen.** Desktop gets a translucent left sidebar; phones get a bottom glass dock with the four daily modules and a "More" sheet. Dialogs become bottom sheets on phones.
4. **Everything answers.** Checks spring, the active nav pill slides, completing a task offers Undo, and destructive actions confirm or can be undone.

## Tokens

All tokens are CSS variables in `src/app/globals.css` and are exposed to Tailwind through `@theme`.

| Token | Light | Dark |
| --- | --- | --- |
| `--bg` | `#f4f4f2` neutral off-white | `#111214` deep graphite |
| `--fg` / `--fg-muted` / `--fg-subtle` | `#1c1c1e` / `#5f6066` / `#8e8e93` | `#f2f2f4` / `#a9aab2` / `#74757d` |
| `--glass` | white at 62 % | graphite at 52 % |
| `--glass-strong` | white at 78 % | graphite at 78 % |
| `--accent` | `oklch(0.56 c h)` | `oklch(0.72 c h)` |
| `--success` / `--warning` / `--danger` | `#2f8f5b` / `#b7791f` / `#c2453f` | `#6fcf97` / `#e5b567` / `#f08a84` |

The accent is defined by hue and chroma (`--accent-h`, `--accent-c`), so one setting recolours buttons, focus rings, charts and the ambient backdrop in both themes. Presets: blue (default), sage, lavender, amber, rose, graphite.

Utilities: `glass` (cards, sidebar), `glass-strong` (dock, dialogs, menus, toasts), `glass-soft` (nested tiles). Card radius is 22 px, controls 10 to 12 px.

Type is Inter Variable, bundled with the app so it works offline. Icons are Lucide at 1.8 to 2.2 stroke. Charts are Recharts, coloured from the same tokens.

## Accessibility

- Visible focus ring on every control; all actions reachable by keyboard, including the board (dnd-kit keyboard sensor).
- Dialogs, menus, tooltips and switches are Radix primitives with correct roles and focus handling.
- `prefers-reduced-motion` turns animation off; `prefers-reduced-transparency` swaps glass for solid surfaces.
- Touch targets are at least 40 px; small checks extend their hit area.

## Components

`src/components/ui/primitives.tsx`: Button, Card, Input, Textarea, Select, Field, Badge, CheckCircle, Segmented, ProgressRing, ProgressBar, EmptyState, Stat, Kbd.
`src/components/ui/overlays.tsx`: Dialog (sheet on phones), Menu, Tip, Switch.
`src/components/shell/`: Sidebar, Dock, Page, CommandPalette, QuickCapture.
