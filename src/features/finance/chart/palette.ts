/** Concrete colours for the canvas chart, resolved from the design tokens so the chart follows theme and accent. */
export interface ChartPalette {
  text: string;
  grid: string;
  border: string;
  crosshair: string;
  up: string;
  down: string;
  upSoft: string;
  downSoft: string;
  accent: string;
  accentTop: string;
  accentBottom: string;
  neutral: string;
}

type Rgb = [number, number, number];

let probe: CanvasRenderingContext2D | null = null;

/** Lets the browser parse any CSS colour (oklch, rgb with slashes, hex) and reads back plain RGB. */
function toRgb(color: string, fallback: Rgb): Rgb {
  try {
    probe ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    if (!probe || !color) return fallback;
    probe.clearRect(0, 0, 1, 1);
    probe.fillStyle = "#000";
    probe.fillStyle = color;
    probe.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data;
    return a === 0 ? fallback : [r, g, b];
  } catch {
    return fallback;
  }
}

const rgba = ([r, g, b]: Rgb, alpha = 1) => `rgba(${r}, ${g}, ${b}, ${alpha})`;

export function readPalette(): ChartPalette {
  const root = document.documentElement;
  const style = getComputedStyle(root);
  const dark = root.dataset.theme === "dark";
  const token = (name: string, fallback: Rgb) => toRgb(style.getPropertyValue(name).trim(), fallback);
  const fg = token("--fg", dark ? [240, 240, 242] : [28, 28, 30]);
  const muted = token("--fg-muted", dark ? [160, 160, 168] : [95, 96, 102]);
  const accent = token("--accent", [88, 101, 196]);
  // The semantic tokens are tuned for text; candles need a little more light on the dark canvas.
  const up: Rgb = dark ? [70, 190, 125] : token("--success", [47, 143, 91]);
  const down: Rgb = dark ? [235, 100, 92] : [200, 62, 56];
  return {
    text: rgba(muted),
    grid: rgba(fg, dark ? 0.06 : 0.055),
    border: rgba(fg, dark ? 0.12 : 0.1),
    crosshair: rgba(fg, 0.35),
    up: rgba(up),
    down: rgba(down),
    upSoft: rgba(up, 0.32),
    downSoft: rgba(down, 0.32),
    accent: rgba(accent),
    accentTop: rgba(accent, dark ? 0.34 : 0.26),
    accentBottom: rgba(accent, 0),
    neutral: rgba(muted, 0.55),
  };
}

/** Indicator line colours: fixed hues that stay distinct on both themes. */
export const LINE = {
  adx: "#8b5cf6",
  donchian: "#14b8a6",
  roc: "#0284c7",
  williams: "#a855f7",
  mfi: "#0d9488",
  ema12: "#fbbf24",
  ema20: "#e3a008",
  ema26: "#c084fc",
  ema50: "#8b5cf6",
  ema200: "#0ea5a4",
  sma20: "#f472b6",
  sma50: "#ec4899",
  sma200: "#9d174d",
  bb: "#5b8def",
  bbFill: "rgba(91, 141, 239, 0.08)",
  vwap: "#f97316",
  tenkan: "#38bdf8",
  kijun: "#e11d48",
  chikou: "#84a98c",
  cloudUp: "rgba(52, 168, 110, 0.16)",
  cloudDown: "rgba(225, 80, 75, 0.16)",
  spanA: "rgba(52, 168, 110, 0.7)",
  spanB: "rgba(225, 80, 75, 0.7)",
  rsi: "#8b5cf6",
  macd: "#3b82f6",
  signal: "#f97316",
  stochK: "#3b82f6",
  stochD: "#f97316",
  atr: "#0ea5a4",
} as const;
