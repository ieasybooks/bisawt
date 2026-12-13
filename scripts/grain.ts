// Writes apps/app/assets/grain.png: the paper grain the mocks lay over every
// page, as a tile of soft light and dark specks that repeats with no seam.
//   bun scripts/grain.ts
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const SIZE = 160;
/** How strongly a speck lightens or darkens the page. */
const STRENGTH = 0.09;

// A seeded generator, so the tile only changes when this script does.
let seed = 7;
const random = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;

/** Noise at `scale` pixels, smoothed between grid points and wrapping at the tile's edges. */
function layer(scale: number): Float32Array {
  const cells = SIZE / scale;
  const grid = Array.from({ length: cells * cells }, random);
  const at = (x: number, y: number) => grid[((y + cells) % cells) * cells + ((x + cells) % cells)]!;
  const out = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const [gx, gy] = [x / scale, y / scale];
      const [x0, y0] = [Math.floor(gx), Math.floor(gy)];
      const [fx, fy] = [gx - x0, gy - y0].map((f) => f * f * (3 - 2 * f)) as [number, number];
      const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx;
      const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx;
      out[y * SIZE + x] = top + (bottom - top) * fy;
    }
  return out;
}

const fine = layer(1);
const soft = layer(2);
const rows: Buffer[] = [];
for (let y = 0; y < SIZE; y++) {
  const row = Buffer.alloc(1 + SIZE * 4);
  for (let x = 0; x < SIZE; x++) {
    const n = 0.65 * fine[y * SIZE + x]! + 0.35 * soft[y * SIZE + x]! - 0.5;
    const shade = n > 0 ? 255 : 0;
    row.set([shade, shade, shade, Math.round(Math.min(1, Math.abs(n) * 2) * STRENGTH * 255)], 1 + x * 4);
  }
  rows.push(row);
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (data: Buffer) => {
  let c = 0xffffffff;
  for (const byte of data) c = crcTable[(c ^ byte) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: Buffer) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc(body));
  return Buffer.concat([length, body, sum]);
};
const header = Buffer.alloc(13);
header.writeUInt32BE(SIZE, 0);
header.writeUInt32BE(SIZE, 4);
header.set([8, 6, 0, 0, 0], 8);

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk("IHDR", header),
  chunk("IDAT", deflateSync(Buffer.concat(rows), { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);
writeFileSync(new URL("../apps/app/assets/grain.png", import.meta.url), png);
console.log(`grain.png: ${png.length} bytes`);
