// Renders the approved Axis logo, PWA icons and multi-resolution favicon.
// The inline app logo shares brand.json, including its exact geometry and palette.
// Run with: npm run icons
import { mkdir, readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";

const out = new URL("../public/icons/", import.meta.url);
const brand = JSON.parse(await readFile(new URL("../src/lib/brand.json", import.meta.url), "utf8"));

/** The 72% glyph scale matches the proposal and stays inside the maskable safe circle. */
const svg = ({ rounded = true, glyphScale = brand.glyphScale } = {}) => {
  const inset = 64 * (1 - glyphScale);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <rect width="128" height="128" rx="${rounded ? 30.72 : 0}" fill="${brand.background}"/>
  <g transform="translate(${inset} ${inset}) scale(${glyphScale})" fill="${brand.foreground}">
    ${[0, 90, 180, 270].map((rotation) => `<path transform="rotate(${rotation} 64 64)" d="${brand.petalPath}"/>`).join("\n    ")}
  </g>
</svg>`;
};

const targets = [
  { file: "icon-192.png", size: 192 },
  { file: "icon-512.png", size: 512 },
  // Platforms apply their own masks to these full-bleed, opaque tiles.
  { file: "maskable-512.png", size: 512, rounded: false },
  { file: "apple-touch-icon.png", size: 180, rounded: false },
  // Slightly larger glyphs preserve the four separated petals in browser tabs.
  ...[16, 32, 48].map((size) => ({ file: `favicon-${size}.png`, size, glyphScale: 0.9 })),
];

await mkdir(out, { recursive: true });
await writeFile(new URL("icon.svg", out), svg());
const faviconFrames = [];
for (const t of targets) {
  const png = await sharp(Buffer.from(svg(t)), { density: 300 }).resize(t.size, t.size).png({ compressionLevel: 9 }).toBuffer();
  await writeFile(new URL(t.file, out), png);
  if (t.file.startsWith("favicon-")) faviconFrames.push({ size: t.size, png });
}

// ICO directory followed by PNG frames: no extra image dependency required.
const directory = Buffer.alloc(6 + 16 * faviconFrames.length);
directory.writeUInt16LE(1, 2);
directory.writeUInt16LE(faviconFrames.length, 4);
let offset = directory.length;
for (const [index, { size, png }] of faviconFrames.entries()) {
  const entry = 6 + index * 16;
  directory[entry] = size;
  directory[entry + 1] = size;
  directory.writeUInt16LE(1, entry + 4);
  directory.writeUInt16LE(32, entry + 6);
  directory.writeUInt32LE(png.length, entry + 8);
  directory.writeUInt32LE(offset, entry + 12);
  offset += png.length;
}
await writeFile(new URL("../favicon.ico", out), Buffer.concat([directory, ...faviconFrames.map(({ png }) => png)]));
console.log(`Wrote ${targets.length + 1} icons and public/favicon.ico`);
