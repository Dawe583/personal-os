import type { Transition } from "motion/react";

/** Shared spring presets, so every surface moves with the same physics. */
export const spring = {
  /** Presses, toggles and small pops. */
  snappy: { type: "spring", stiffness: 520, damping: 32, mass: 0.8 },
  /** Shared-layout indicators sliding between tabs. */
  indicator: { type: "spring", stiffness: 480, damping: 38 },
  /** Content entering the page. */
  gentle: { type: "spring", stiffness: 260, damping: 30 },
  /** Check marks and celebratory pops: a little overshoot. */
  bouncy: { type: "spring", stiffness: 560, damping: 20 },
} satisfies Record<string, Transition>;

/** Tactile press feedback for anything tappable. */
export const press = { whileTap: { scale: 0.96 }, transition: spring.snappy } as const;

/** Children rise in one after another. Use `stagger` on the parent and `rise` on each child. */
export const stagger = { hidden: {}, show: { transition: { staggerChildren: 0.045 } } } as const;
export const rise = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: spring.gentle },
} as const;
