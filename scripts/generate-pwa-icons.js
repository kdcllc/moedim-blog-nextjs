#!/usr/bin/env node

/**
 * Icon generator: renders the shofar mark (public/images/logo-mark.svg) onto the
 * brand canvas and writes the PWA icons, apple-touch-icon and a multi-size favicon.ico.
 * Output is deterministic and always regenerated.
 *
 * Usage: npm run generate-icons
 */

const fs = require('fs');
const path = require('path');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const IMAGES_DIR = path.join(PUBLIC_DIR, 'images');
const SOURCE_SVG = path.join(IMAGES_DIR, 'logo-mark.svg');

const BACKGROUND = '#faf7f0'; // light --canvas
const ACCENT = '#b45309'; // light --accent-solid

// Mark width as a fraction of icon width.
const MASKABLE_FRACTION = 0.6; // maskable safe zone
const FAVICON_FRACTION = 0.8; // small sizes need more legibility

const PNG_TARGETS = [
  { file: path.join(IMAGES_DIR, 'icon-192.png'), size: 192, fraction: MASKABLE_FRACTION },
  { file: path.join(IMAGES_DIR, 'icon-512.png'), size: 512, fraction: MASKABLE_FRACTION },
  { file: path.join(IMAGES_DIR, 'apple-touch-icon.png'), size: 180, fraction: MASKABLE_FRACTION },
];
const ICO_FILE = path.join(PUBLIC_DIR, 'favicon.ico');
const ICO_SIZES = [16, 32, 48];

let sharp;
try {
  sharp = require('sharp');
} catch (err) {
  if (err.code === 'MODULE_NOT_FOUND') {
    console.error('sharp is not installed. Install it with:\n  npm install --save-dev sharp');
    process.exit(1);
  }
  throw err;
}

function loadMarkSvg() {
  let svg = fs.readFileSync(SOURCE_SVG, 'utf8');
  // Drop the dark-mode style block; icons always use the light palette.
  svg = svg.replace(/<style[\s\S]*?<\/style>/gi, '');
  // Force the brand accent on the path fill.
  svg = svg.replace(/(<path\b[^>]*?\bfill=")#[0-9a-fA-F]{3,8}(")/g, `$1${ACCENT}$2`);
  if (!svg.includes(`fill="${ACCENT}"`)) {
    throw new Error(`Could not set path fill to ${ACCENT} in ${SOURCE_SVG}`);
  }
  return Buffer.from(svg);
}

async function renderIcon(svg, size, fraction) {
  const markWidth = Math.round(size * fraction);
  const mark = await sharp(svg, { density: 384 })
    .resize({ width: markWidth })
    .png()
    .toBuffer();
  const meta = await sharp(mark).metadata();
  const left = Math.round((size - meta.width) / 2);
  const top = Math.round((size - meta.height) / 2);
  const pct = ((meta.width / size) * 100).toFixed(1);
  const buf = await sharp({
    create: { width: size, height: size, channels: 4, background: BACKGROUND },
  })
    .composite([{ input: mark, left, top }])
    .png({ compressionLevel: 9 })
    .toBuffer();
  return { buf, pct };
}

function buildIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(images.length, 4);
  const entries = [];
  let offset = 6 + 16 * images.length;
  for (const { size, buf } of images) {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0);
    e.writeUInt8(size >= 256 ? 0 : size, 1);
    e.writeUInt8(0, 2); // colors
    e.writeUInt8(0, 3); // reserved
    e.writeUInt16LE(1, 4); // planes
    e.writeUInt16LE(32, 6); // bpp
    e.writeUInt32LE(buf.length, 8);
    e.writeUInt32LE(offset, 12);
    entries.push(e);
    offset += buf.length;
  }
  return Buffer.concat([header, ...entries, ...images.map((i) => i.buf)]);
}

async function main() {
  const svg = loadMarkSvg();

  for (const { file, size, fraction } of PNG_TARGETS) {
    const { buf, pct } = await renderIcon(svg, size, fraction);
    fs.writeFileSync(file, buf);
    console.log(`Generated ${path.relative(process.cwd(), file)} (${size}x${size}, mark ${pct}% wide)`);
  }

  const icoImages = [];
  for (const size of ICO_SIZES) {
    const { buf } = await renderIcon(svg, size, FAVICON_FRACTION);
    icoImages.push({ size, buf });
  }
  fs.writeFileSync(ICO_FILE, buildIco(icoImages));
  console.log(`Generated ${path.relative(process.cwd(), ICO_FILE)} (${ICO_SIZES.join(', ')} px)`);
}

main().catch((err) => {
  console.error(`Icon generation failed: ${err && err.message ? err.message : err}`);
  process.exit(1);
});
