// Draw the Cutest Puppy — make.fun entry
// A program that draws ONE cute puppy image with code and writes it to
// /output/entry.png. Pure TypeScript, zero dependencies, no network.
// Fully deterministic: fixed seed, no Date, no Math.random, no env input.

import { createWriteStream, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { deflateSync } from "node:zlib";

const W = 1024;
const H = 1024;
const OUT_DIR = "/output";
const OUT_FILE = "/output/entry.png";

// ---------------------------------------------------------------- palette
// Warm cream, honey caramel, dusty pink, soft red bow, chocolate darks.
// No harsh black anywhere; outlines are warm brown.

const CREAM = [250, 226, 178, 255] as const;
const CREAM_LIGHT = [253, 238, 205, 255] as const;
const HONEY = [222, 164, 94, 255] as const;
const HONEY_DARK = [196, 138, 70, 255] as const;
const EAR_BROWN = [176, 122, 62, 255] as const;
const EAR_INNER = [232, 160, 150, 255] as const;
const DARK = [58, 42, 30, 255] as const;
const EYE_DARK = [46, 33, 24, 255] as const;
const NOSE = [74, 44, 42, 255] as const;
const BLUSH = [245, 168, 168, 255] as const;
const TONGUE = [242, 139, 155, 255] as const;
const TONGUE_DARK = [224, 110, 130, 255] as const;
const BOW_RED = [228, 87, 78, 255] as const;
const BOW_DARK = [198, 62, 56, 255] as const;
const OUTLINE = [150, 104, 58, 255] as const;
const WHITE = [255, 255, 255, 255] as const;
const BG_TOP = [253, 235, 215, 255] as const;
const BG_BOT = [250, 223, 192, 255] as const;
const PAW_FAINT = [238, 196, 158, 255] as const;
const HEART_FAINT = [248, 190, 185, 255] as const;

type RGBA = readonly [number, number, number, number];

// ------------------------------------------------------- deterministic rng
// mulberry32 with a fixed seed, used only for the faint fur speckle.
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------------- canvas
const pixels = new Uint8Array(W * H * 4);

function blend(px: number, c: RGBA): void {
  const a = c[3] / 255;
  if (a >= 1) {
    pixels[px] = c[0];
    pixels[px + 1] = c[1];
    pixels[px + 2] = c[2];
    pixels[px + 3] = 255;
    return;
  }
  if (a <= 0) return;
  const inv = 1 - a;
  pixels[px] = Math.round(c[0] * a + pixels[px] * inv);
  pixels[px + 1] = Math.round(c[1] * a + pixels[px + 1] * inv);
  pixels[px + 2] = Math.round(c[2] * a + pixels[px + 2] * inv);
  pixels[px + 3] = 255;
}

function setPixel(x: number, y: number, c: RGBA): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  blend((y * W + x) * 4, c);
}

function fillEllipse(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rot: number,
  c: RGBA,
): void {
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const x0 = Math.max(0, Math.floor(cx - rx - ry));
  const x1 = Math.min(W - 1, Math.ceil(cx + rx + ry));
  const y0 = Math.max(0, Math.floor(cy - rx - ry));
  const y1 = Math.min(H - 1, Math.ceil(cy + rx + ry));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const u = (dx * cos + dy * sin) / rx;
      const v = (-dx * sin + dy * cos) / ry;
      if (u * u + v * v <= 1) setPixel(x, y, c);
    }
  }
}

function fillCircle(cx: number, cy: number, r: number, c: RGBA): void {
  fillEllipse(cx, cy, r, r, 0, c);
}

function fillPolygon(pts: Array<[number, number]>, c: RGBA): void {
  let minX = W;
  let maxX = 0;
  let minY = H;
  let maxY = 0;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  minX = Math.max(0, Math.floor(minX));
  maxX = Math.min(W - 1, Math.ceil(maxX));
  minY = Math.max(0, Math.floor(minY));
  maxY = Math.min(H - 1, Math.ceil(maxY));
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i];
        const [xj, yj] = pts[j];
        if (yi > y + 0.5 !== yj > y + 0.5) {
          const cross = ((xj - xi) * (y + 0.5 - yi)) / (yj - yi) + xi;
          if (x + 0.5 < cross) inside = !inside;
        }
      }
      if (inside) setPixel(x, y, c);
    }
  }
}

function roundRect(
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  c: RGBA,
): void {
  fillPolygon(
    [
      [x + r, y],
      [x + w - r, y],
      [x + w, y + r],
      [x + w, y + h - r],
      [x + w - r, y + h],
      [x + r, y + h],
      [x, y + h - r],
      [x, y + r],
    ],
    c,
  );
  fillCircle(x + r, y + r, r, c);
  fillCircle(x + w - r, y + r, r, c);
  fillCircle(x + r, y + h - r, r, c);
  fillCircle(x + w - r, y + h - r, r, c);
}

function thickLine(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  width: number,
  c: RGBA,
): void {
  const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
  for (let i = 0; i <= steps; i++) {
    const t = steps === 0 ? 0 : i / steps;
    fillCircle(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, width / 2, c);
  }
}

function arc(
  cx: number,
  cy: number,
  r: number,
  a0: number,
  a1: number,
  width: number,
  c: RGBA,
): void {
  const steps = Math.max(8, Math.ceil(Math.abs(a1 - a0) * r));
  let px = cx + r * Math.cos(a0);
  let py = cy + r * Math.sin(a0);
  for (let i = 1; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    const x = cx + r * Math.cos(a);
    const y = cy + r * Math.sin(a);
    thickLine(px, py, x, y, width, c);
    px = x;
    py = y;
  }
}

// -------------------------------------------------------------- png encoder
const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePNG(): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const raw = Buffer.alloc(H * (1 + W * 4));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 4)] = 0; // filter: none
    raw.set(pixels.subarray(y * W * 4, (y + 1) * W * 4), y * (1 + W * 4) + 1);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// --------------------------------------------------------------- background
function drawBackground(): void {
  // Warm vertical gradient with a soft vignette.
  for (let y = 0; y < H; y++) {
    const t = y / (H - 1);
    const r = Math.round(BG_TOP[0] + (BG_BOT[0] - BG_TOP[0]) * t);
    const g = Math.round(BG_TOP[1] + (BG_BOT[1] - BG_TOP[1]) * t);
    const b = Math.round(BG_TOP[2] + (BG_BOT[2] - BG_TOP[2]) * t);
    for (let x = 0; x < W; x++) {
      const dx = (x - W / 2) / (W / 2);
      const dy = (y - H / 2) / (H / 2);
      const d = Math.sqrt(dx * dx + dy * dy);
      const vig = d > 0.85 ? Math.max(0, 1 - (d - 0.85) * 0.9) : 1;
      const px = (y * W + x) * 4;
      pixels[px] = Math.round(r * vig + 253 * (1 - vig));
      pixels[px + 1] = Math.round(g * vig + 235 * (1 - vig));
      pixels[px + 2] = Math.round(b * vig + 215 * (1 - vig));
      pixels[px + 3] = 255;
    }
  }
}

function drawPawPrint(cx: number, cy: number, s: number, c: RGBA): void {
  fillEllipse(cx, cy, 16 * s, 13 * s, 0, c);
  fillCircle(cx - 16 * s, cy - 18 * s, 6.5 * s, c);
  fillCircle(cx - 5 * s, cy - 22 * s, 6.5 * s, c);
  fillCircle(cx + 6 * s, cy - 22 * s, 6.5 * s, c);
  fillCircle(cx + 17 * s, cy - 18 * s, 6.5 * s, c);
}

function drawHeart(cx: number, cy: number, s: number, c: RGBA): void {
  fillCircle(cx - 9 * s, cy - 4 * s, 10 * s, c);
  fillCircle(cx + 9 * s, cy - 4 * s, 10 * s, c);
  fillPolygon(
    [
      [cx - 18 * s, cy - 1 * s],
      [cx + 18 * s, cy - 1 * s],
      [cx, cy + 20 * s],
    ],
    c,
  );
}

function drawBackgroundDecor(): void {
  drawPawPrint(105, 120, 1.0, PAW_FAINT);
  drawPawPrint(920, 150, 0.85, PAW_FAINT);
  drawPawPrint(90, 880, 0.9, PAW_FAINT);
  drawPawPrint(935, 870, 1.0, PAW_FAINT);
  drawHeart(160, 300, 0.9, HEART_FAINT);
  drawHeart(880, 330, 0.75, HEART_FAINT);
  drawHeart(845, 130, 0.6, HEART_FAINT);
  drawHeart(140, 700, 0.6, HEART_FAINT);
}

// -------------------------------------------------------------------- puppy
function drawTail(): void {
  // Small curled tail peeking out at the right side.
  fillEllipse(742, 762, 62, 40, -0.7, HONEY);
  fillEllipse(742, 762, 48, 28, -0.7, CREAM_LIGHT);
}

function drawBody(): void {
  // Small fluffy chest and belly.
  fillEllipse(512, 838, 215, 138, 0, CREAM);
  fillEllipse(512, 872, 140, 96, 0, CREAM_LIGHT);
  // Soft shade under the chin.
  fillEllipse(512, 742, 150, 42, 0, [226, 178, 120, 110]);
}

function drawPaws(): void {
  // Two tiny front paws, side by side, with toe lines.
  for (const cx of [428, 596]) {
    fillEllipse(cx, 922, 66, 48, 0, CREAM);
    fillEllipse(cx, 912, 52, 34, 0, CREAM_LIGHT);
    // Toe lines.
    thickLine(cx - 20, 906, cx - 20, 934, 4, OUTLINE);
    thickLine(cx + 2, 904, cx + 2, 936, 4, OUTLINE);
    thickLine(cx + 24, 906, cx + 24, 934, 4, OUTLINE);
  }
}

function drawEars(): void {
  // Long floppy ears drooping down both sides of the head.
  fillEllipse(238, 500, 92, 168, 0.42, EAR_BROWN);
  fillEllipse(786, 500, 92, 168, -0.42, EAR_BROWN);
  // Soft inner ear in dusty pink.
  fillEllipse(258, 500, 52, 118, 0.42, EAR_INNER);
  fillEllipse(766, 500, 52, 118, -0.42, EAR_INNER);
  // Ear tips curl slightly inward.
  fillEllipse(196, 636, 46, 52, 0.5, EAR_BROWN);
  fillEllipse(828, 636, 46, 52, -0.5, EAR_BROWN);
}

function drawHead(): void {
  // Big round head.
  fillEllipse(512, 470, 302, 272, 0, CREAM);
  // Honey patch over the left eye, a natural marking.
  fillEllipse(392, 420, 108, 96, -0.15, HONEY);
  // Soft light glow on top of the head.
  fillEllipse(512, 268, 190, 72, 0, [255, 244, 220, 90]);
  // Faint fur speckle on the cheeks, deterministic.
  const rng = mulberry32(20261206);
  for (let i = 0; i < 90; i++) {
    const side = rng() < 0.5 ? -1 : 1;
    const x = 512 + side * (120 + rng() * 130);
    const y = 520 + rng() * 130;
    const dx = (x - 512) / 302;
    const dy = (y - 470) / 272;
    if (dx * dx + dy * dy < 0.85) {
      fillCircle(x, y, 2.2, [214, 158, 96, 60]);
    }
  }
}

function drawEye(cx: number, cy: number): void {
  // Huge round glossy eye with sparkle highlights.
  fillCircle(cx, cy, 66, EYE_DARK);
  fillCircle(cx, cy, 30, [70, 52, 38, 255]);
  fillCircle(cx - 20, cy - 24, 20, WHITE);
  fillCircle(cx + 18, cy + 16, 9, WHITE);
  // Tiny hopeful eyebrow above.
  arc(cx, cy - 88, 34, Math.PI * 1.15, Math.PI * 1.85, 7, OUTLINE);
}

function drawFace(): void {
  drawEye(392, 432);
  drawEye(632, 432);
  // Small round nose with a pink shine.
  fillEllipse(512, 566, 48, 36, 0, NOSE);
  fillEllipse(496, 554, 14, 9, -0.4, [255, 180, 180, 200]);
  // Little w-shaped mouth.
  arc(478, 596, 30, Math.PI * 0.15, Math.PI * 0.85, 7, DARK);
  arc(546, 596, 30, Math.PI * 0.15, Math.PI * 0.85, 7, DARK);
  // Pink tongue peeking out playfully.
  roundRect(486, 622, 52, 66, 24, TONGUE);
  thickLine(512, 640, 512, 678, 4, TONGUE_DARK);
  // Soft round blush on both cheeks.
  fillEllipse(322, 556, 44, 27, 0, [245, 168, 168, 170]);
  fillEllipse(702, 556, 44, 27, 0, [245, 168, 168, 170]);
}

function drawBow(): void {
  // Small red bow, tilted, on top of the head between the ears.
  // The single bright accent colour; everything else stays soft pastel.
  const bx = 512;
  const by = 196;
  fillPolygon(
    [
      [bx - 12, by - 8],
      [bx - 78, by - 42],
      [bx - 78, by + 34],
    ],
    BOW_RED,
  );
  fillPolygon(
    [
      [bx + 12, by - 8],
      [bx + 78, by - 42],
      [bx + 78, by + 34],
    ],
    BOW_RED,
  );
  fillCircle(bx, by, 22, BOW_DARK);
  fillCircle(bx - 4, by - 5, 8, [255, 150, 140, 220]);
}

// --------------------------------------------------------------------- main
function clearOutputDir(): void {
  // Create /output if missing, then clear its contents one entry at a time.
  // Never remove the /output directory itself: the grader mounts it.
  if (!existsSync(OUT_DIR)) {
    mkdirSync(OUT_DIR, { recursive: true });
  }
  for (const name of readdirSync(OUT_DIR)) {
    rmSync(`${OUT_DIR}/${name}`, { recursive: true, force: true });
  }
}

function main(): void {
  drawBackground();
  drawBackgroundDecor();
  drawTail();
  drawBody();
  drawEars();
  drawHead();
  drawFace();
  drawBow();
  drawPaws();
  clearOutputDir();
  const png = encodePNG();
  const stream = createWriteStream(OUT_FILE);
  stream.write(png);
  stream.end();
  console.log(`wrote ${OUT_FILE} (${png.length} bytes)`);
}

main();
