# Personal OS design system

## Direction: a quiet daily desk

Today should answer “What matters next?” before showing activity or analytics. Let the daily brief and next actions lead, with a small habits strip and recent notes below or alongside them. Keep capture one action away. Use matte graphite or mineral paper, a single leaf-green accent, thin borders, and clear type. Reserve elevation for overlays. Use neither glass, gradients, nor perpetual motion.

## Semantic colors

Set semantic CSS variables on the app shell, then map them to shadcn's Tailwind theme aliases. Respect the OS preference by default; offer a system/light/dark setting that is applied before first paint and reflected in the browser chrome. Do not inherit the registry's default palette.

| Token | Dark | Light | Use |
| --- | --- | --- | --- |
| `--background` | `#101110` | `#F5F6F0` | Canvas |
| `--card` | `#181A18` | `#FFFFFF` | Cards, navigation, dense lists |
| `--popover` | `#20231F` | `#EEF1E8` | Raised/menu surfaces |
| `--muted` | `#262A25` | `#E4E9DD` | Hover and quiet fills |
| `--foreground` | `#F1F3EE` | `#192018` | Primary text |
| `--muted-foreground` | `#A9B2A4` | `#4F5B4D` | Secondary text |
| `--border` | `#343A32` | `#D7DED0` | Decorative dividers; not control boundaries |
| `--input` | `#697567` | `#738071` | Control boundaries on canvas/cards/popovers |
| `--primary` | `#C7F279` | `#36591A` | Primary action and selected icon |
| `--primary-foreground` | `#17220D` | `#FFFFFF` | Primary action label |
| `--accent` | `#27351B` | `#E0EED2` | Selected surface; use primary ink |
| `--ring` | `#C7F279` | `#446C24` | 2 px focus ring plus 2 px offset |
| `--success` | `#82D9A7` | `#216342` | Success/synced text and icon |
| `--warning` | `#FFD185` | `#785115` | Offline/pending text and icon |
| `--destructive` | `#FFABA6` | `#A53531` | Error/destructive text and icon; not a fill |
| `--info` | `#A7CCFF` | `#235895` | Info/provenance text and icon |

Map card and popover foregrounds to `--foreground`, and accent foreground to `--primary`. Check normal text at 4.5:1 and non-decorative boundaries/focus at 3:1 against actual adjacent surfaces. Status always has text or an icon as well as color; an active tab has a label and selected state.

## Typography, spacing, and behavior

| Role | Specification |
| --- | --- |
| Interface and prose | [Inter Variable](https://fontsource.org/fonts/inter), self-hosted; weights 400/500/600/700. System sans fallback |
| Dates, times, keyboard hints | [IBM Plex Mono](https://fontsource.org/fonts/ibm-plex-mono), self-hosted; weight 500. System mono fallback |
| Scale | Page title 32/38 px on phone, 40/46 px on desktop; section 20/26; body 16/24; dense label 14/20; metadata 12/16 |
| Spacing and shape | 4 px base; 8/12/16/24/32/48 px gaps; 8 px control, 12 px row/group, 16 px card, 24 px sheet radius; 1 px borders |
| Interaction | Minimum 44×44 px touch target; visible focus; reduced-motion removes translation and reveal effects; allow wrapping and text zoom |

| Width | Navigation | Today layout |
| --- | --- | --- |
| 320–639 px | Fixed labeled dock: Today, Notes, Capture, Tasks, More. More opens a sheet for Habits, Goals, Projects, and Settings | One column: brief, next actions, habits, recent notes. 16 px gutters |
| 640–1023 px | Same dock; 24 px gutters | Two columns when content fits, otherwise stack |
| 1024–1279 px | 232 px sidebar, top search and sync state. Assistant opens as a sheet | Two columns: brief and actions in the main column, habits and notes alongside |
| 1280 px+ | Same sidebar; assistant can dock as an optional 320 px inspector | Collapse cards back to one column if the inspector leaves less than 720 px of content width |

Keep Today, Notes, and Tasks in fixed positions. Capture opens a bottom sheet or desktop dialog; it is an action, not a route. Use `⌘/Ctrl+K` for command search and offer a visible touch equivalent. Use one route/nav model; Back dismisses panels first where represented in history. Account for `env(safe-area-inset-bottom)`, `100dvh`, the software keyboard, and dock clearance. Trap and return focus for modals; focus target headings on route changes. Surface Saved on device, Syncing, Action needed, and Offline calmly rather than gating the interface on a network spinner.

## Library survey

| Candidate | Concrete reference | Decision |
| --- | --- | --- |
| shadcn/ui | [Sidebar-07 block](https://ui.shadcn.com/blocks/sidebar#sidebar-07); Radix-flavored [Command](https://ui.shadcn.com/docs/components/radix/command), [Dialog](https://ui.shadcn.com/docs/components/radix/dialog), [Sheet](https://ui.shadcn.com/docs/components/radix/sheet), and Checkbox | Adopt selectively. Sidebar-07's inset frame is a starting point, not a template to ship wholesale. Use [shadcn Chart](https://ui.shadcn.com/docs/components/radix/chart) / Recharts only when Trends needs it |
| Radix UI | [Primitives accessibility](https://www.radix-ui.com/primitives/docs/overview/accessibility) | Use via shadcn for overlay, menu, and control behavior. Check focus and semantics after composition; don't add a second primitive stack |
| Origin UI / coss ui | [Origin inputs now redirect to coss ui](https://originui.com/inputs); [Input](https://coss.com/ui/docs/components/input) | Borrow field grouping, adornments, and clear error states for capture. Recreate with the chosen primitives |
| Kokonut UI | [AI Prompt](https://kokonutui.com/docs/ai/ai-prompt) and [AI Citations](https://kokonutui.com/docs/ai/ai-citations) | Reference for composer and source chips; keep a plain accessible composer under our own styles |
| Tremor | [Area Chart](https://www.tremor.so/docs/visualizations/area-chart) | Reference for future habit trends; no second charting layer |
| Magic UI | [Bento Grid](https://magicui.design/docs/components/bento-grid) | Grid hierarchy inspiration only. Use CSS Grid, avoid decorative motion |
| Aceternity UI | [Bento Grid](https://ui.aceternity.com/components/bento-grid) | Don't adopt for the daily workspace; visual effects compete with dense lists |
| React Bits | [Animated Content](https://reactbits.dev/animations/animated-content) | Skip for the workspace; CSS suffices for small state changes |

Also use [Lucide React](https://lucide.dev/guide/react) for one coherent icon set. Keep `ui/` limited to owned registry primitives and promote product patterns only after reuse: AppShell, StatusIndicator, CaptureDialog, EntityRow, BriefCard, and SourceChip. Test both themes and keyboard flow on composed components.

## Patterns from David's repos

- **AstroPhysics:** [DockBar](https://github.com/Dawe583/AstroPhysics/blob/6c54cfbd44c59d2c9bebfb79ed4fc0d6e0507d91/webapp/src/components/layout/DockBar.tsx) and [MenuSheet](https://github.com/Dawe583/AstroPhysics/blob/6c54cfbd44c59d2c9bebfb79ed4fc0d6e0507d91/webapp/src/components/layout/MenuSheet.tsx) demonstrate an inset-aware dock, large touch targets, active routes, and a dismissible sheet. Keep those behaviors; replace smart reordering and glass/neumorphic styling with a fixed, labeled dock.
- **TakeBoardFromHere:** [QuickAddTask](https://github.com/Dawe583/TakeBoardFromHere/blob/b13900dec533be330be8fd631e3833d2b529f533/src/components/board/QuickAddTask.tsx) and its [AI trust migration](https://github.com/Dawe583/TakeBoardFromHere/blob/b13900dec533be330be8fd631e3833d2b529f533/supabase/migrations/20260603090000_ai_task_trust_layer.sql) show parsed drafts, warnings, and review metadata. Keep the capture-to-review shape and source labels; do not copy raw-prompt logging or team board complexity into the personal MVP.
