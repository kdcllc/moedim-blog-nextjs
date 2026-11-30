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
const SOURCE_SVG = process.env.ICON_SOURCE_SVG
  ? path.resolve(process.env.ICON_SOURCE_SVG)
  : path.join(IMAGES_DIR, 'logo-mark.svg');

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
const BOLD_SIZES = [16, 32]; // ICO frames rendered with an added stroke for legibility
const BOLD_STROKE_UNITS = 80; // fixed viewBox units: ~0.8px at 16px, ~1.65px at 32px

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
  // Force the brand accent on the path fill, counting replacements.
  let replaced = 0;
  svg = svg.replace(/(<path\b[^>]*?\bfill=")#[0-9a-fA-F]{3,8}(")/g, (m, a, b) => {
    replaced += 1;
    return `${a}${ACCENT}${b}`;
  });
  if (replaced === 0) {
    throw new Error(`Could not set path fill to ${ACCENT} in ${SOURCE_SVG}: no <path fill="#..."> found`);
  }
  return svg;
}

// Bolder variant: same-colour stroke on the path, viewBox padded so nothing clips.
function boldenSvg(svg) {
  const m = svg.match(/viewBox="\s*([-\d.]+)[\s,]+([-\d.]+)[\s,]+([-\d.]+)[\s,]+([-\d.]+)\s*"/);
  if (!m) {
    throw new Error(`Could not find a viewBox in ${SOURCE_SVG}`);
  }
  const [x, y, w, h] = m.slice(1).map(Number);
  const pad = BOLD_STROKE_UNITS;
  const viewBox = `${x - pad} ${y - pad} ${w + 2 * pad} ${h + 2 * pad}`;
  const out = svg
    .replace(m[0], `viewBox="${viewBox}"`)
    .replace(/<path\b([^>]*)>/g, (tag, attrs) => {
      let clean = attrs.replace(/\s(?:stroke|stroke-width|stroke-linejoin)="[^"]*"/g, '');
      // Also drop stroke declarations from inline styles so the added attributes take effect.
      clean = clean.replace(/(\sstyle=)(["'])([^"']*)\2/g, (sm, pre, q, css) => {
        const kept = css
          .split(';')
          .filter((d) => d.trim() && !/^\s*stroke(?:-width|-linejoin)?\s*:/i.test(d))
          .join(';');
        return kept ? `${pre}${q}${kept}${q}` : '';
      });
      const sep = clean.endsWith('/') ? clean.slice(0, -1) : clean;
      const tail = clean.endsWith('/') ? '/' : '';
      return `<path stroke="${ACCENT}" stroke-width="${BOLD_STROKE_UNITS}" stroke-linejoin="round"${sep}${tail}>`;
    });
  // Visible width = original + stroke (half outside each edge), within the padded viewBox.
  return { svg: out, factor: (w + 2 * pad) / (w + BOLD_STROKE_UNITS) };
}

async function renderIcon(svgSource, size, fraction, bold = false) {
  let factor = 1;
  let source = svgSource;
  if (bold) {
    ({ svg: source, factor } = boldenSvg(svgSource));
  }
  const svg = Buffer.from(source);
  // Bold frames: widen the padded render so the visible mark returns to the cap.
  const cap = Math.floor(size * fraction);
  const rasterize = (width) => sharp(svg, { density: 384 }).resize({ width }).png().toBuffer();
  const compose = async (mark) => {
    const meta = await sharp(mark).metadata();
    const left = Math.floor((size - meta.width) / 2);
    const top = Math.floor((size - meta.height) / 2);
    const buf = await sharp({
      create: { width: size, height: size, channels: 4, background: BACKGROUND },
    })
      .composite([{ input: mark, left, top }])
      .png({ compressionLevel: 9 })
      .toBuffer();
    return { buf, markWidth: meta.width };
  };
  const visibleWidth = async (buf) =>
    (
      await sharp(buf)
        .flatten({ background: BACKGROUND })
        .trim({ background: BACKGROUND, threshold: 10 })
        .toBuffer({ resolveWithObject: true })
    ).info.width;

  let startWidth = Math.floor(cap * factor);
  if (bold) startWidth = Math.min(startWidth, size);
  let width = startWidth;
  let result = await compose(await rasterize(width));
  if (bold) {
    let shrunk = false;
    // Shrink while the visible (trimmed) mark exceeds the cap; visible <= raster width, so cap is always safe.
    while (width > cap && (await visibleWidth(result.buf)) > cap) {
      width -= 1;
      result = await compose(await rasterize(width));
      shrunk = true;
    }
    // Grow while the visible (trimmed) mark still fits the cap.
    for (let next = width + 1; !shrunk && next <= size; next += 1) {
      const candidate = await compose(await rasterize(next));
      if ((await visibleWidth(candidate.buf)) > cap) break;
      result = candidate;
    }
  }
  const pct = ((result.markWidth / size) * 100).toFixed(1);
  const buf = result.buf;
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
    const { buf } = await renderIcon(svg, size, FAVICON_FRACTION, BOLD_SIZES.includes(size));
    icoImages.push({ size, buf });
  }
  fs.writeFileSync(ICO_FILE, buildIco(icoImages));
  console.log(`Generated ${path.relative(process.cwd(), ICO_FILE)} (${ICO_SIZES.join(', ')} px)`);
}

main().catch((err) => {
  console.error(`Icon generation failed: ${err && err.message ? err.message : err}`);
  process.exit(1);
});
