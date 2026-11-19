// Renders the PWA icon set from one SVG definition. Run with: npm run icons
import { mkdir, writeFile } from "node:fs/promises";
import sharp from "sharp";

const out = new URL("../public/icons/", import.meta.url);

/** `pad` is the share of the canvas left around the glyph; maskable icons need a larger safe zone. */
const svg = ({ rounded, pad }) => {
  const s = 1 - pad * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#6d8fd6"/>
      <stop offset="1" stop-color="#3b4a8c"/>
    </linearGradient>
    <linearGradient id="sheen" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity="0.28"/>
      <stop offset="0.55" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="${rounded ? 116 : 0}" fill="url(#bg)"/>
  <rect width="512" height="512" rx="${rounded ? 116 : 0}" fill="url(#sheen)"/>
  <g transform="translate(${256 * (1 - s)} ${256 * (1 - s)}) scale(${s})">
    <path d="M132 318a124 124 0 0 1 248 0" fill="none" stroke="#fff" stroke-width="44" stroke-linecap="round"/>
    <circle cx="256" cy="318" r="40" fill="#fff"/>
  </g>
</svg>`;
};

const targets = [
  { file: "icon-192.png", size: 192, rounded: true, pad: 0.04 },
  { file: "icon-512.png", size: 512, rounded: true, pad: 0.04 },
  { file: "maskable-512.png", size: 512, rounded: false, pad: 0.14 },
  { file: "apple-touch-icon.png", size: 180, rounded: false, pad: 0.06 },
];

await mkdir(out, { recursive: true });
await writeFile(new URL("icon.svg", out), svg({ rounded: true, pad: 0.04 }));
for (const t of targets) {
  await sharp(Buffer.from(svg(t)), { density: 300 }).resize(t.size, t.size).png({ compressionLevel: 9 }).toFile(new URL(t.file, out).pathname);
}
console.log(`Wrote ${targets.length + 1} icons to public/icons`);
