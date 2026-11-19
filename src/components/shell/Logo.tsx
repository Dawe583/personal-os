import { cn } from "@/lib/utils";

/** App mark: a soft glass tile with a rising arc and a dot, echoing the home-screen icon. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("rounded-[28%]", className)} aria-hidden>
      <defs>
        <linearGradient id="logo-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="oklch(0.66 0.1 252)" />
          <stop offset="1" stopColor="oklch(0.42 0.09 268)" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" fill="url(#logo-bg)" />
      <path d="M18 40a14 14 0 0 1 28 0" fill="none" stroke="#fff" strokeOpacity="0.95" strokeWidth="5" strokeLinecap="round" />
      <circle cx="32" cy="40" r="4.5" fill="#fff" />
      <rect x="0.5" y="0.5" width="63" height="63" rx="17.5" fill="none" stroke="#fff" strokeOpacity="0.18" />
    </svg>
  );
}
