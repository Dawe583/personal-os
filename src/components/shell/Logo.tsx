import { cn } from "@/lib/utils";
import brand from "@/lib/brand.json";

/** The approved Axis mark, shared with the generated home-screen icon. */
export function Logo({ className }: { className?: string }) {
  const inset = 64 * (1 - brand.glyphScale);
  return (
    <svg viewBox="0 0 128 128" className={cn("rounded-[24%]", className)} aria-hidden>
      <rect width="128" height="128" rx="30.72" fill={brand.background} />
      <g transform={`translate(${inset} ${inset}) scale(${brand.glyphScale})`} fill={brand.foreground}>
        {[0, 90, 180, 270].map((rotation) => (
          <path key={rotation} transform={`rotate(${rotation} 64 64)`} d={brand.petalPath} />
        ))}
      </g>
    </svg>
  );
}
