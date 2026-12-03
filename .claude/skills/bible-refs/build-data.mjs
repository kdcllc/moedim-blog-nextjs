#!/usr/bin/env node
// Refreshes this skill's bundled data from a Hebrew Bible Reader (bible-app) checkout.
//
//   node ~/.claude/skills/bible-refs/build-data.mjs <path-to-bible-app>
//
// Writes data/books.json (English catalog + Russian Synodal titles), data/versification.json,
// data/versification-ru.json (copied with their licence headers) and data/verse-counts.json
// (highest verse per chapter of the English and Russian texts — counts only, no Bible text).

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = resolve(process.argv[2] ?? '.');
const out = resolve(dirname(fileURLToPath(import.meta.url)), 'data');
const read = (p) => readFileSync(resolve(repo, p), 'utf8');
const write = (name, obj) => writeFileSync(resolve(out, name), JSON.stringify(obj, null, 1) + '\n');

let catalogSrc;
try {
  catalogSrc = read('src/utils/bookCatalog.ts');
} catch {
  console.error(`${repo} does not look like a bible-app checkout (no src/utils/bookCatalog.ts)`);
  process.exit(2);
}
const listOf = (name) => {
  const m = catalogSrc.match(new RegExp(`export const ${name}[^=]*=\\s*\\[([\\s\\S]*?)\\];`));
  return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
};
const ot = listOf('OT_BOOKS');
const nt = listOf('NT_BOOKS');
const russian = Object.fromEntries(
  [...catalogSrc.match(/RUSSIAN_BOOK_NAMES[^{]*\{([\s\S]*?)\};/)[1].matchAll(/'([^']+)':\s*'([^']+)'/g)].map((x) => [x[1], x[2]]),
);
const books = [...ot, ...nt];
const missing = books.filter((b) => !russian[b]);
if (missing.length) throw new Error(`No Russian title for: ${missing.join(', ')}`);

const generated = new Date().toISOString().slice(0, 10);
write('books.json', { source: 'bible-app src/utils/bookCatalog.ts', generated, ot, nt, russian });
for (const f of ['versification.json', 'versification-ru.json']) write(f, JSON.parse(read(`src/data/${f}`)));

// Verse counts: "<booktitle>…</booktitle>" then "<li>B-C-V</li>" markers
const key = (s) => s.toLowerCase().replace(/^the\s+/, '').replace(/\s+/g, '');
const ruToEn = new Map(Object.entries(russian).map(([en, ru]) => [ru.trim(), en]));
const counts = {};
for (const lang of ['en', 'ru']) {
  const inv = (counts[lang] = {});
  for (const part of ['ot', 'nt']) {
    let book = null;
    for (const line of read(`data/texts/${lang}-${part}-wl.txt`).split('\n')) {
      const t = line.match(/<booktitle>([^<]+)<\/booktitle>/);
      if (t) {
        const name = t[1].trim();
        book = lang === 'ru' ? ruToEn.get(name) : books.find((b) => key(b) === key(name));
        if (!book) throw new Error(`Unknown ${lang} book title "${name}"`);
        inv[book] ??= {};
        continue;
      }
      const m = book && line.match(/^<li>\d+-(\d+)-(\d+)<\/li>/);
      if (m) inv[book][m[1]] = Math.max(inv[book][m[1]] ?? 0, +m[2]);
    }
  }
  const absent = books.filter((b) => !inv[b]);
  if (absent.length) throw new Error(`${lang} text lacks: ${absent.join(', ')}`);
}
write('verse-counts.json', {
  source: 'bible-app data/texts/{en,ru}-{ot,nt}-wl.txt — highest verse number per chapter',
  generated,
  ...counts,
});
console.log(`Wrote books.json, versification.json, versification-ru.json, verse-counts.json to ${out}`);
