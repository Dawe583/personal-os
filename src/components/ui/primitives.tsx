"use client";

import { Check } from "@/components/icons";
import { Button as HeroButton } from "@heroui/react/button";
import { Input as HeroInput } from "@heroui/react/input";
import { TextArea as HeroTextarea } from "@heroui/react/textarea";
import { Tooltip as HeroTooltip } from "@heroui/react/tooltip";
import { animate, motion, useMotionValue, useReducedMotion, useTransform, type HTMLMotionProps } from "motion/react";
import { Children, cloneElement, isValidElement, useEffect, useId, useLayoutEffect, useRef, type ComponentProps, type ReactNode } from "react";
import { rise, spring, stagger } from "@/lib/motion";
import { cn } from "@/lib/utils";

type ButtonVariant = "primary" | "glass" | "ghost" | "danger";
type ButtonSize = "sm" | "md" | "icon" | "icon-sm";

const buttonVariants: Record<ButtonVariant, string> = {
  primary:
    "border border-transparent bg-accent text-accent-fg shadow-sm hover:brightness-110",
  glass: "bg-glass text-fg hover:bg-fill-strong border border-hairline hover:border-hairline-strong shadow-[inset_0_1px_0_var(--specular),0_1px_2px_rgb(0_0_0/0.04)]",
  ghost: "text-fg-muted hover:text-fg hover:bg-fill",
  danger: "text-danger hover:bg-danger/10",
};
const buttonSizes: Record<ButtonSize, string> = {
  sm: "h-9 px-2.5 text-[12px] sm:px-3 sm:text-[13px] rounded-lg gap-1.5",
  md: "h-10 px-3 sm:px-4 text-sm rounded-[10px] gap-1.5 sm:gap-2",
  icon: "size-10 rounded-[10px]",
  "icon-sm": "size-9 rounded-lg",
};

export function buttonClass({ variant = "glass", size = "md", className }: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}) {
  return cn(
    "workspace-button inline-flex shrink-0 items-center justify-center font-medium transition-[background,filter,color,box-shadow,border-color] duration-200 disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-[1.15em] [&_svg]:shrink-0",
    buttonVariants[variant],
    buttonSizes[size],
    className,
  );
}

export function Button({
  variant = "glass",
  size = "md",
  className,
  type = "button",
  disabled,
  isDisabled,
  title,
  ...props
}: Omit<ComponentProps<typeof HeroButton>, "variant" | "size" | "className" | "children"> & { disabled?: boolean; title?: string; variant?: ButtonVariant; size?: ButtonSize; className?: string; children?: ReactNode }) {
  const button = (
    <HeroButton
      type={type}
      variant="ghost"
      data-variant={variant}
      data-size={size}
      isDisabled={disabled || isDisabled}
      className={buttonClass({ variant, size, className })}
      {...props}
    />
  );
  // React Aria deliberately filters native `title`; use its accessible tooltip
  // trigger context without adding a wrapper or another keyboard stop.
  return title ? <HeroTooltip delay={350}>{button}<HeroTooltip.Content className="z-[100] max-w-64 rounded-lg border border-hairline text-fg">{title}</HeroTooltip.Content></HeroTooltip> : button;
}

export function Card({ className, strong, interactive, ...props }: HTMLMotionProps<"section"> & { strong?: boolean; interactive?: boolean }) {
  const cls = cn("workspace-card glass min-w-0 rounded-(--radius-card) p-(--card-padding)", strong && "border-hairline-strong", interactive && "lift", className);
  // A card given its own role (e.g. a tile acting as a button) can't stay a <section>.
  if (props.role) return <motion.div variants={rise} className={cls} {...(props as HTMLMotionProps<"div">)} />;
  return <motion.section variants={rise} className={cls} {...props} />;
}

/** Grid whose cards rise in one after another the first time it mounts.
    Bare usage stacks cards vertically with the standard rhythm. */
export function Stagger({ className, ...props }: HTMLMotionProps<"div">) {
  return <motion.div variants={stagger} initial="hidden" animate="show" className={className ?? "flex flex-col gap-6"} {...props} />;
}

export function CardHeader({ title, icon, action, className }: { title: ReactNode; icon?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <header className={cn("card-heading mb-3 flex min-h-8 flex-wrap items-center justify-between gap-x-3 gap-y-2 sm:mb-5", className)}>
      <h2 className="flex min-w-0 items-center gap-2.5 text-sm font-semibold tracking-[-0.02em] text-fg">
        {icon && <span aria-hidden className="icon-tile size-8 shrink-0 rounded-[10px] [&_svg]:size-[18px]">{icon}</span>}
        <span className="min-w-0 wrap-anywhere">{title}</span>
      </h2>
      {action && <div className="ml-auto flex max-w-full min-w-0 flex-wrap items-center gap-2 text-xs">{action}</div>}
    </header>
  );
}

export function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <HeroInput
      className={cn(
        "workspace-field h-10 w-full min-w-0 rounded-xl border border-hairline bg-bg-elevated px-3 text-sm text-fg outline-none placeholder:text-fg-subtle transition-[border-color,background,box-shadow] duration-200 hover:border-hairline-strong focus:border-accent focus:shadow-[0_0_0_3px_var(--accent-soft)]",
        className,
      )}
      {...props}
    />
  );
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <HeroTextarea
      className={cn(
        "workspace-field w-full min-w-0 resize-none rounded-xl border border-hairline bg-bg-elevated px-3 py-2.5 text-sm text-fg outline-none placeholder:text-fg-subtle transition-[border-color,background,box-shadow] duration-200 hover:border-hairline-strong focus:border-accent focus:shadow-[0_0_0_3px_var(--accent-soft)]",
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
        "workspace-select h-10 w-full min-w-0 appearance-none rounded-xl border border-hairline bg-fill bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2212%22 height=%2212%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%238e8e93%22 stroke-width=%222.5%22 stroke-linecap=%22round%22 stroke-linejoin=%22round%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-[position:right_12px_center] bg-no-repeat pr-8 pl-3.5 text-sm text-fg outline-none transition-[border-color,box-shadow] duration-200 hover:border-hairline-strong focus:border-accent focus:shadow-[0_0_0_4px_var(--accent-soft)] [&>option]:bg-bg-elevated [&>option]:text-fg",
        className,
      )}
      {...props}
    />
  );
}

export function Field({ label, children, className }: { label: ReactNode; children: ReactNode; className?: string }) {
  // A wrapping <label> only names native inputs; composite controls
  // (DateField groups, selects) get the same text as an aria-label instead.
  let injected = false;
  const named = typeof label === "string"
    ? Children.map(children, (child) => {
        if (injected || !isValidElement<{ "aria-label"?: string }>(child) || child.props["aria-label"] !== undefined) return child;
        injected = true;
        return cloneElement(child, { "aria-label": label });
      })
    : children;
  return (
    <label className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <span className="text-xs font-medium text-fg-muted">{label}</span>
      {named}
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
        "completion-mark grid shrink-0 place-items-center rounded-full border-[1.5px] transition-[background,border-color,transform] duration-200 group-active/check:scale-90",
        checked ? "border-transparent text-white" : "border-hairline-strong group-hover/check:border-fg-subtle",
      )}
      data-checked={checked}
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
    <div role="radiogroup" aria-label={label} className={cn("segmented-track inline-flex h-9 max-w-full items-center gap-0.5 overflow-x-auto rounded-xl border border-hairline bg-fill p-0.5", className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active || !options.some((option) => option.value === value) && o === options[0] ? 0 : -1}
            aria-label={o.title}
            title={o.title}
            onClick={() => onChange(o.value)}
            onKeyDown={(event) => {
              if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
              event.preventDefault();
              const index = options.indexOf(o);
              const next = event.key === "Home" ? 0 : event.key === "End" ? options.length - 1 : (index + (event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 1) + options.length) % options.length;
              if (options[next].value !== value) onChange(options[next].value);
              const buttons = event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="radio"]');
              buttons?.[next]?.focus();
            }}
            onFocus={(event) => event.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" })}
            className={cn(
              "relative inline-flex h-full min-w-max flex-1 items-center justify-center gap-1.5 rounded-[10px] px-2.5 text-[13px] font-medium whitespace-nowrap transition-colors focus-visible:-outline-offset-2 [&_svg]:size-4",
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
      className={cn("progress-ring relative grid shrink-0 place-items-center", className)}
      style={{ width: size, height: size }}
      {...(label ? { role: "progressbar", "aria-label": label, "aria-valuenow": Math.round(v * 100), "aria-valuemin": 0, "aria-valuemax": 100 } : {})}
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

export function ProgressBar({ value, label, color = "var(--accent)", className }: { value?: number; label: string; color?: string; className?: string }) {
  const v = value === undefined ? 0 : Math.min(1, Math.max(0, value));
  return (
    <div className={cn("progress-track h-1.5 w-full overflow-hidden rounded-full bg-fill-strong shadow-[inset_0_1px_1px_rgb(0_0_0/0.04)]", className)} role="progressbar" aria-label={label} aria-valuenow={value === undefined ? undefined : Math.round(v * 100)} aria-valuemin={0} aria-valuemax={100}>
      <motion.div className="h-full rounded-full bg-[linear-gradient(90deg,transparent,rgb(255_255_255/0.25))]" style={{ backgroundColor: color, boxShadow: `0 0 8px color-mix(in oklab, ${color} 40%, transparent)` }} initial={false} animate={{ width: `${v * 100}%` }} transition={{ type: "spring", stiffness: 120, damping: 22 }} />
    </div>
  );
}

export function EmptyState({ icon, title, hint, action, className }: { icon: ReactNode; title: ReactNode; hint?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("empty-state flex flex-col items-center justify-center gap-2 px-4 py-6 text-center sm:px-6 sm:py-10", className)}>
      <motion.div
        initial={{ scale: 0.8, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={spring.bouncy}
        aria-hidden="true"
        className="empty-state-icon relative mb-2 grid size-12 place-items-center rounded-[14px] sm:mb-3 sm:size-16 sm:rounded-[20px] [&_svg]:size-6 sm:[&_svg]:size-7"
      >
        {icon}
      </motion.div>
      <p className="text-sm font-medium text-fg">{title}</p>
      {hint && <p className="max-w-xs text-[13px] text-fg-muted">{hint}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-md border border-hairline border-b-hairline-strong bg-bg-elevated px-1.5 font-sans text-[11px] font-medium text-fg-muted shadow-[0_1px_0_var(--hairline)]">{children}</kbd>;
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
  const ref = useRef<HTMLSpanElement>(null);
  // A route kept in <Activity> can re-render while hidden (e.g. a language switch) and reveal a stale span.
  useLayoutEffect(() => {
    if (ref.current) ref.current.textContent = text.get();
  });
  return <motion.span ref={ref}>{text}</motion.span>;
}

/** `wrapSub` lets the line under the number run onto a second line instead of ending in an ellipsis. */
export function Stat({ label, value, sub, icon, wrapSub, wrapLabel, className }: { label: ReactNode; value: ReactNode; sub?: ReactNode; icon?: ReactNode; wrapSub?: boolean; wrapLabel?: boolean; className?: string }) {
  return (
    <div className={cn("flex min-w-0 items-start justify-between gap-3", className)}>
      <div className="min-w-0">
        <p className={cn("text-xs font-medium text-fg-muted", wrapLabel ? "line-clamp-2 leading-tight" : "truncate")}>{label}</p>
        <p className="tabular mt-1 text-2xl font-semibold tracking-tight">{value}</p>
        {sub && <p className={cn("mt-0.5 text-xs text-fg-subtle", wrapSub ? "line-clamp-2 leading-snug wrap-anywhere" : "truncate")}>{sub}</p>}
      </div>
      {icon && <span aria-hidden className="module-tile mt-0.5 grid size-8 shrink-0 place-items-center rounded-[10px] [&_svg]:size-4">{icon}</span>}
    </div>
  );
}
