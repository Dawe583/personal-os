import type { AccentId } from "./types";

/** Muted accents: hue and chroma feed the oklch accent tokens in globals.css. */
export const ACCENTS: Record<AccentId, { h: number; c: number; swatch: string }> = {
  blue: { h: 252, c: 0.1, swatch: "#5b7bb8" },
  sage: { h: 155, c: 0.07, swatch: "#5f9079" },
  lavender: { h: 295, c: 0.09, swatch: "#8a78b8" },
  amber: { h: 70, c: 0.1, swatch: "#b08a4a" },
  rose: { h: 12, c: 0.1, swatch: "#b8707a" },
  graphite: { h: 260, c: 0.015, swatch: "#6b6d75" },
};

/** Soft colours for projects, habits and goals. */
export const PALETTE = ["#6b8fc9", "#6fa68c", "#9a86c9", "#c9a05e", "#c9808a", "#5fa3b0", "#8b8d96"];
