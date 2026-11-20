"use client";

import { Check } from "@phosphor-icons/react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform, type HTMLMotionProps } from "motion/react";
import { useEffect, useId, type ComponentProps, type ReactNode } from "react";
import { rise, spring, stagger } from "@/lib/motion";
import { cn } from "@/lib/utils";

type ButtonVariant = "primary" | "glass" | "ghost" | "danger";
type ButtonSize = "sm" | "md" | "icon" | "icon-sm";

const buttonVariants: Record<ButtonVariant, string> = {
  primary: "bg-accent text-accent-fg shadow-[0_1px_0_rgb(255_255_255/0.28)_inset,0_6px_16px_-8px_var(--accent)] hover:brightness-105",
  glass: "bg-fill text-fg hover:bg-fill-strong border border-hairline shadow-[inset_0_1px_0_var(--specular)]",
  ghost: "text-fg-muted hover:text-fg hover:bg-fill",
  danger: "text-danger hover:bg-danger/10",
};
const buttonSizes: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-[13px] rounded-[10px] gap-1.5",
  md: "h-10 px-4 text-sm rounded-xl gap-2",
  icon: "size-10 rounded-xl",
  "icon-sm": "size-8 rounded-[10px]",
};

export function Button({
  variant = "glass",
  size = "md",
  className,
  type = "button",
  ...props
}: HTMLMotionProps<"button"> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return (
    <motion.button
      type={type}
      whileTap={{ scale: 0.96 }}
      transition={spring.snappy}
      className={cn(
        "inline-flex shrink-0 items-center justify-center font-medium whitespace-nowrap transition-[background,filter,color] duration-150 select-none disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-[1.15em] [&_svg]:shrink-0",
        buttonVariants[variant],
        buttonSizes[size],
        className,
      )}
      {...props}
    />
  );
}

export function Card({ className, strong, ...props }: HTMLMotionProps<"section"> & { strong?: boolean }) {
  return <motion.section variants={rise} className={cn(strong ? "glass-strong" : "glass", "min-w-0 rounded-(--radius-card) p-5", className)} {...props} />;
}

/** Grid whose cards rise in one after another the first time it mounts. */
export function Stagger({ className, ...props }: HTMLMotionProps<"div">) {
  return <motion.div variants={stagger} initial="hidden" animate="show" className={className} {...props} />;
}

export function CardHeader({ title, icon, action, className }: { title: ReactNode; icon?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <header className={cn("mb-3.5 flex min-h-8 items-center justify-between gap-3", className)}>
      <h2 className="flex min-w-0 items-center gap-2.5 text-[13px] font-semibold tracking-[0.04em] text-fg-muted uppercase">
        {icon && <span className="icon-tile size-7 shrink-0 [&_svg]:size-4">{icon}</span>}
        <span className="truncate">{title}</span>
      </h2>
      {action}
    </header>
  );
}

export function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      className={cn(
        "h-10 w-full rounded-xl border border-hairline bg-fill px-3.5 text-sm text-fg outline-none placeholder:text-fg-subtle transition-[border-color,background] focus:border-accent focus:bg-transparent",
        className,
      )}
      {...props}
    />
  );
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      className={cn(
        "w-full resize-none rounded-xl border border-hairline bg-fill px-3.5 py-2.5 text-sm text-fg outline-none placeholder:text-fg-subtle transition-[border-color,background] focus:border-accent focus:bg-transparent",
        className,
      )}
      {...props}
    />
  );
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "h-10 w-full appearance-none rounded-xl border border-hairline bg-fill bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2212%22 height=%2212%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%238e8e93%22 stroke-width=%222.5%22 stroke-linecap=%22round%22 stroke-linejoin=%22round%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-[position:right_12px_center] bg-no-repeat pr-8 pl-3.5 text-sm text-fg outline-none focus:border-accent [&>option]:bg-bg-elevated [&>option]:text-fg",
        className,
      )}
      {...props}
    />
  );
}

export function Field({ label, children, className }: { label: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cn("flex flex-col gap-1.5", className)}>
      <span className="text-xs font-medium text-fg-muted">{label}</span>
      {children}
    </label>
  );
}

export function Badge({ className, color, children, ...props }: ComponentProps<"span"> & { color?: string }) {
  return (
    <span
      className={cn("inline-flex h-[22px] max-w-full items-center gap-1.5 rounded-full bg-fill px-2 text-[11.5px] font-medium text-fg-muted [&_svg]:size-3", className)}
      {...props}
    >
      {color && <span className="size-1.5 shrink-0 rounded-full" style={{ background: color }} />}
      <span className="truncate [&_svg]:mr-1 [&_svg]:inline [&_svg]:align-[-1.5px]">{children}</span>
    </span>
  );
}

export function CheckCircle({
  checked,
  onChange,
  label,
  color,
  size = 22,
  className,
  disabled = false,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
  color?: string;
  size?: number;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onChange();
      }}
      className={cn("group/check relative grid shrink-0 place-items-center rounded-full before:absolute before:-inset-2.5", className)}
      style={{ width: size, height: size }}
    >
      <CheckCircleMark checked={checked} color={color} size={size} />
    </button>
  );
}

export function CheckCircleMark({ checked, color, size = 22 }: { checked: boolean; color?: string; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid shrink-0 place-items-center rounded-full border-[1.5px] transition-[background,border-color,transform] duration-200 group-active/check:scale-90",
        checked ? "border-transparent text-white" : "border-hairline-strong group-hover/check:border-fg-subtle",
      )}
      style={{
        width: size,
        height: size,
        background: checked ? color ?? "var(--accent)" : undefined,
        borderColor: !checked && color ? `color-mix(in oklab, ${color} 60%, transparent)` : undefined,
      }}
    >
      <motion.span className="grid place-items-center" initial={false} animate={{ scale: checked ? 1 : 0, opacity: checked ? 1 : 0, rotate: checked ? 0 : -30 }} transition={spring.bouncy}>
        <Check weight="bold" size={size * 0.58} className={color ? "text-white" : "text-accent-fg"} />
      </motion.span>
    </span>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: ReactNode; icon?: ReactNode; title?: string }[];
  label: string;
  className?: string;
}) {
  const id = useId();
  return (
    <div role="radiogroup" aria-label={label} className={cn("inline-flex h-9 items-center gap-0.5 rounded-xl border border-hairline bg-fill p-0.5", className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={o.title}
            title={o.title}
            onClick={() => onChange(o.value)}
            className={cn(
              "relative inline-flex h-full min-w-8 flex-1 items-center justify-center gap-1.5 rounded-[10px] px-2.5 text-[13px] font-medium whitespace-nowrap transition-colors [&_svg]:size-4",
              active ? "text-fg" : "text-fg-muted hover:text-fg",
            )}
          >
            {active && <motion.span layoutId={`segmented-${id}`} className="glass-pill absolute inset-0 rounded-[10px]" transition={spring.indicator} />}
            <span className="relative inline-flex items-center gap-1.5">
              {o.icon}
              {o.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function ProgressRing({
  value,
  size = 56,
  stroke = 6,
  color = "var(--accent)",
  children,
  className,
  label,
}: {
  value: number;
  size?: number;
  stroke?: number;
  color?: string;
  children?: ReactNode;
  className?: string;
  label?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.min(1, Math.max(0, value));
  return (
    <div
      className={cn("relative grid shrink-0 place-items-center", className)}
      style={{ width: size, height: size }}
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(v * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--fill-strong)" strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          initial={false}
          animate={{ strokeDashoffset: c * (1 - v) }}
          transition={{ type: "spring", stiffness: 90, damping: 20 }}
          style={{ filter: `drop-shadow(0 0 5px color-mix(in oklab, ${color} 45%, transparent))` }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}

export function ProgressBar({ value, color = "var(--accent)", className }: { value: number; color?: string; className?: string }) {
  const v = Math.min(1, Math.max(0, value));
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-fill-strong", className)} role="progressbar" aria-valuenow={Math.round(v * 100)} aria-valuemin={0} aria-valuemax={100}>
      <motion.div className="h-full rounded-full" style={{ background: color }} initial={false} animate={{ width: `${v * 100}%` }} transition={{ type: "spring", stiffness: 120, damping: 22 }} />
    </div>
  );
}

export function EmptyState({ icon, title, hint, action, className }: { icon: ReactNode; title: ReactNode; hint?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-2 px-6 py-10 text-center", className)}>
      <div className="glass-soft mb-1 grid size-14 place-items-center rounded-[18px] text-accent-text [&_svg]:size-7">{icon}</div>
      <p className="text-sm font-medium text-fg">{title}</p>
      {hint && <p className="max-w-xs text-[13px] text-fg-muted">{hint}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-md border border-hairline bg-fill px-1.5 font-sans text-[11px] font-medium text-fg-muted">{children}</kbd>;
}

/** Number that counts up to its value with a spring; jumps straight there under reduced motion. */
export function AnimatedNumber({ value, format = (n) => String(Math.round(n)) }: { value: number; format?: (n: number) => string }) {
  const reduce = useReducedMotion();
  const mv = useMotionValue(value);
  const text = useTransform(mv, (n) => format(n));
  useEffect(() => {
    if (reduce) {
      mv.set(value);
      return;
    }
    const controls = animate(mv, value, { type: "spring", stiffness: 140, damping: 24 });
    return () => controls.stop();
  }, [mv, value, reduce]);
  return <motion.span>{text}</motion.span>;
}

/** `wrapSub` lets the line under the number run onto a second line instead of ending in an ellipsis. */
export function Stat({ label, value, sub, wrapSub, className }: { label: ReactNode; value: ReactNode; sub?: ReactNode; wrapSub?: boolean; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <p className="truncate text-xs font-medium text-fg-muted">{label}</p>
      <p className="tabular mt-1 text-2xl font-semibold tracking-tight">{value}</p>
      {sub && <p className={cn("mt-0.5 text-xs text-fg-subtle", wrapSub ? "line-clamp-2 leading-snug wrap-anywhere" : "truncate")}>{sub}</p>}
    </div>
  );
}
