// Writes the app icons to public/icons. No dependencies: node scripts/make-icons.mjs
import fs from "node:fs";
import zlib from "node:zlib";

const INK = [20, 23, 28];
const TAG = [139, 167, 212];
// Barcode bar widths, alternating ink and yellow starting with ink.
const BARS = [3, 1, 2, 1, 1, 3, 1, 2, 2, 1, 3, 1, 1, 2, 1];
const BAR_TOTAL = BARS.reduce((a, b) => a + b, 0);

function color(u, v) {
  const inTag = u >= 0.16 && u <= 0.84 && v >= 0.26 && v <= 0.74;
  if (!inTag) return INK;
  if ((u - 0.25) ** 2 + (v - 0.35) ** 2 <= 0.035 ** 2) return INK; // string hole
  if (v >= 0.42 && v <= 0.66 && u >= 0.24 && u <= 0.76) {
    let t = ((u - 0.24) / 0.52) * BAR_TOTAL;
    for (let i = 0; i < BARS.length; i++) {
      if (t < BARS[i]) return i % 2 === 0 ? INK : TAG;
      t -= BARS[i];
    }
  }
  return TAG;
}

function crc32(buf) {
  let crc = ~0;
  for (const byte of buf) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  return ~crc >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(size) {
  const SS = 3; // supersampling for smooth edges on the hole
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < SS; sy++)
        for (let sx = 0; sx < SS; sx++) {
          const c = color((x + (sx + 0.5) / SS) / size, (y + (sy + 0.5) / SS) / size);
          r += c[0]; g += c[1]; b += c[2];
        }
      const o = y * (size * 3 + 1) + 1 + x * 3;
      raw[o] = Math.round(r / (SS * SS));
      raw[o + 1] = Math.round(g / (SS * SS));
      raw[o + 2] = Math.round(b / (SS * SS));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

fs.mkdirSync("public/icons", { recursive: true });
for (const size of [180, 192, 512]) {
  fs.writeFileSync(`public/icons/icon-${size}.png`, png(size));
  console.log(`wrote public/icons/icon-${size}.png`);
}
