# Design and animation library scan

Scan for Personal OS on React 19, Next.js 16, HeroUI v3, Tailwind CSS v4, React Aria and the existing Apple/Sklo visual direction. The goal is not to add every package: a premium product needs one coherent component grammar, so most entries are references or selective patterns rather than dependencies.

## Decision

Keep **HeroUI v3 + React Aria + Tailwind tokens** as the only component foundation. Keep **Motion** as the only runtime animation dependency. Use CSS for simple loading, reveal and shimmer effects. Selectively copy ideas — not whole design systems — from Motion Primitives, glasscn/Liquid Glass and React Bits only when they reinforce calm Apple-like materials.

Do not introduce MUI, Ant Design, Chakra, Mantine, Fluent or a second copy-in component system into the product shell. They would compete with HeroUI and make the interface less unified.

## Component foundations and UI kits

| Library | What it offers | Fit for Personal OS | Decision |
| --- | --- | --- | --- |
| [HeroUI v3](https://www.heroui.com/) | Styled Tailwind v4 components on React Aria | Already the product foundation; strong mobile/dialog primitives | **Keep** |
| [React Aria Components](https://react-spectrum.adobe.com/react-aria/) | Accessibility, keyboard and focus behavior | Already underneath HeroUI and custom primitives | **Keep** |
| [Radix UI](https://www.radix-ui.com/) | Headless accessible primitives | Already used selectively in the app | **Keep selectively** |
| [Base UI](https://base-ui.com/) | Modern unstyled primitives | Good future primitive source, but overlaps React Aria/Radix | Reference only |
| [Ark UI](https://ark-ui.com/) | Headless state-machine components | Strong APIs, but another overlapping primitive layer | Do not add |
| [shadcn/ui](https://ui.shadcn.com/) | Copy-in Tailwind component system | Excellent ecosystem, but David chose HeroUI; mixing both would fragment the shell | Reference only |
| [Kobra](https://kobra-ui.vercel.app/) | Polished Base UI/shadcn-style registry | Useful motion and density ideas | Visual reference |
| [coss UI / Origin UI](https://originui.com/) | Copy-in Base UI + Tailwind components | Good form/control patterns | Visual reference |
| [Kibo UI](https://www.kibo-ui.com/) | Composable shadcn-compatible product components | Some dashboard patterns are useful | Visual reference |
| [Mantine](https://mantine.dev/) | Complete React component library | High quality, but its own theme/runtime would fight HeroUI | Do not add |
| [MUI](https://mui.com/) | Large Material Design system | Strong enterprise coverage, wrong visual language | Do not add |
| [Ant Design](https://ant.design/) | Data-dense enterprise system | Powerful tables/forms, wrong visual language | Do not add |
| [Chakra UI](https://chakra-ui.com/) | Styled accessible component system | Good ergonomics, wrong default aesthetic | Do not add |
| [Fluent UI](https://react.fluentui.dev/) | Microsoft-style enterprise components | Wrong platform language for Apple-like product | Do not add |

## Animated components and visual references

| Library | What it offers | Fit for Personal OS | Decision |
| --- | --- | --- | --- |
| [Motion Primitives](https://motion-primitives.com/) | Restrained animated text, dialogs, blur and numbers | Closest fit to calm product microinteractions | **Selective patterns** |
| [Magic UI](https://magicui.design/) | Animated Tailwind/Motion components and effects | Useful for isolated delightful moments; many pieces are too marketing-like | Selective patterns |
| [Aceternity UI](https://ui.aceternity.com/) | Showy animated heroes/backgrounds | Too loud for the workspace; useful for timing/choreography ideas | Reference only |
| [React Bits](https://reactbits.dev/) | 200+ animated components, text and backgrounds | Great idea catalog; use sparingly so the app stays calm | Selective patterns |
| [glasscn](https://glasscn.app/) | Liquid Glass treatment for shadcn-style controls | Direct reference for frost/rim/blur tokens | **Visual reference** |
| [apple-liquid-glass-ui](https://github.com/numbing/apple-liquid-glass-ui) | Apple-inspired glass components and tokens | Useful material ideas, but no need for another component package | Visual reference |
| Liquid Glass copy-paste components | iOS 26-style glass primitives and sheens | Useful for specular highlights and material tiers | Visual reference |
| [MiniDev UI](https://ui.minidev.pro/) | Base UI/Tailwind components | General comparison reference | Reference only |

## Animation runtimes and loading techniques

| Library or API | Best use | Fit | Decision |
| --- | --- | --- | --- |
| CSS transitions/keyframes | Simple opacity, transform, shimmer, splash choreography | Cheapest and often compositor-friendly; no main-thread cost | **Use first** |
| [Motion](https://motion.dev/) | React springs, gestures, layout animation, presence | Already installed and aligned with component state | **Keep** |
| React `ViewTransition` | State-to-state visual transitions where supported | Promising later for route/detail transitions | Evaluate later |
| [React Spring](https://www.react-spring.dev/) | Physics-based cross-render-target animation | Overlaps Motion; no independent need | Do not add |
| [GSAP](https://gsap.com/) | Complex timelines, scroll choreography | Powerful but unnecessary for calm app UI; adds dependency weight | Do not add now |
| [Lottie](https://airbnb.io/lottie/) | Designer-authored vector loading illustrations | Useful only when a real After Effects asset exists | Defer |
| [Rive](https://rive.app/) | Interactive state-machine motion graphics | Powerful for branded moments, but requires authored assets/runtime | Defer |
| Skeleton screens | Preserve layout and reduce perceived waiting | Better than a spinner once the layout is known | **Use** |
| Minimum display time + short delay | Prevents loading flicker | Important polish detail | **Use carefully** |

## Product rules from the scan

1. One material system: Apple-like neutral glass, not colorful gradient marketing surfaces.
2. One motion vocabulary: short, physical, purposeful; no long looping decoration beside content.
3. Motion must respect `prefers-reduced-motion`; persistent decorative motion needs a pause/off path.
4. Mobile polish is primarily hierarchy, touch targets, safe areas, readable wrapping and fast perceived startup — not more visual noise.
5. Dependencies must earn their place. Copying one restrained pattern is better than importing a second design system.
